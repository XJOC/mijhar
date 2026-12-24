//! How deep a statement may be. Parsing, walking and dropping one recurse once
//! a level, so a deep enough statement ends the thread's stack, and the whole
//! process with it. `sqlparser` counts most brackets inside brackets but not
//! all, and never the links of a chain: it reads `1 + 1 + 1` in a loop that
//! puts all it has read so far one level down for each `+`. So the tokens are
//! judged first, while there is no tree.

use sqlparser::keywords::Keyword;
use sqlparser::tokenizer::{Token, TokenWithSpan};

use super::unsupported;
use crate::EngineError;

/// A link takes up to 96 bytes of stack in a release build, so the longest
/// chain takes a quarter of a worker's 2 MiB.
const MAX_LINKS: usize = 5_000;

/// Twice what `sqlparser` allows where it does count.
const MAX_BRACKETS: usize = 100;

pub(super) fn check(tokens: &[TokenWithSpan]) -> Result<(), EngineError> {
    let (mut links, mut brackets) = (0, 0_usize);
    for token in tokens {
        match &token.token {
            Token::LParen => brackets += 1,
            Token::RParen => brackets = brackets.saturating_sub(1),
            token if may_link(token) => links += 1,
            _ => {}
        }
        if brackets > MAX_BRACKETS {
            return Err(unsupported("too many brackets inside brackets"));
        }
        if links > MAX_LINKS {
            return Err(EngineError::SqlTooLong);
        }
    }
    Ok(())
}

/// Every link takes an operator or a keyword. Names, values and commas do not
/// make one: a list of ten thousand numbers is as flat as a list of two.
fn may_link(token: &Token) -> bool {
    match token {
        Token::Word(word) => word.keyword != Keyword::NoKeyword,
        Token::Whitespace(_)
        | Token::Comma
        | Token::Period
        | Token::Number(..)
        | Token::SingleQuotedString(_)
        | Token::DoubleQuotedString(_)
        | Token::HexStringLiteral(_)
        | Token::Placeholder(_) => false,
        _ => true,
    }
}

#[cfg(test)]
mod tests {
    use super::{MAX_BRACKETS, MAX_LINKS};
    use crate::EngineError;
    use crate::guard::check_for;
    use crate::source::SourceKind::{self, MySql, Postgres};

    /// A worker's stack. A debug build takes nine times as much for a level.
    const STACK_MIB: usize = if cfg!(debug_assertions) { 16 } else { 2 };

    fn judge(sql: String, kind: SourceKind) -> Result<(), EngineError> {
        std::thread::Builder::new()
            .stack_size(STACK_MIB * 1024 * 1024)
            .spawn(move || check_for(&sql, "db_x", kind))
            .unwrap()
            .join()
            .unwrap()
    }

    #[test]
    fn a_chain_one_link_past_the_limit_is_refused() {
        // `SELECT`, `FROM` and `WHERE` count too.
        let chain = |links: usize| {
            let rest = " AND x1".repeat(links - 3);
            judge(format!("SELECT x1 FROM t1 WHERE x1{rest}"), MySql)
        };
        assert_eq!(chain(MAX_LINKS), Ok(()));
        assert_eq!(chain(MAX_LINKS + 1), Err(EngineError::SqlTooLong));
    }

    #[test]
    fn every_kind_of_chain_is_walked_up_to_the_limit() {
        // A link, the operators and keywords in it, and the engine that has it.
        for (link, counted, kind) in [
            ("+x1", 1, MySql),
            (" LIKE x1", 1, MySql),
            (" IN (1)", 1, MySql),
            (" IS NULL", 2, MySql),
            (" BETWEEN 1 AND 2", 2, MySql),
            ("->'$.x'", 1, MySql),
            ("||x1", 1, Postgres),
            ("::int", 2, Postgres),
            (" AT TIME ZONE 'UTC'", 3, Postgres),
        ] {
            let sql = |links: usize| format!("SELECT x1{}", link.repeat(links / counted));
            assert_eq!(judge(sql(MAX_LINKS - 1), kind), Ok(()), "{link}");
            let past = judge(sql(MAX_LINKS * 2), kind);
            assert_eq!(past, Err(EngineError::SqlTooLong), "{link}");
        }
        let unions = |n: usize| format!("SELECT 1{}", " UNION SELECT 1".repeat(n));
        assert_eq!(judge(unions(MAX_LINKS / 2 - 1), MySql), Ok(()));
        let past = judge(unions(MAX_LINKS), MySql);
        assert_eq!(past, Err(EngineError::SqlTooLong));
        let arrays = |n: usize| format!("SELECT CAST(x1 AS int{})", "[]".repeat(n));
        assert_eq!(judge(arrays(MAX_LINKS / 2 - 3), Postgres), Ok(()));
        let past = judge(arrays(MAX_LINKS), Postgres);
        assert_eq!(past, Err(EngineError::SqlTooLong));
    }

    #[test]
    fn a_long_flat_statement_is_not_a_deep_one() {
        for value in [
            ",12345678",
            ",'x'",
            ",\"x\"",
            ",0xAB",
            ",x1",
            ",t1.x1",
            ",(1)",
        ] {
            let sql = format!("SELECT x1 FROM t1 WHERE x1 IN (1{})", value.repeat(10_000));
            assert_eq!(judge(sql, MySql), Ok(()), "{value}");
        }
        let branches = " WHEN x1 = 'x' THEN 1".repeat(1_500);
        assert_eq!(judge(format!("SELECT CASE{branches} END"), MySql), Ok(()));
    }

    /// The two places where `sqlparser` reads brackets inside brackets without
    /// counting them. The second is not a query, and is parsed all the same.
    #[test]
    fn brackets_inside_brackets_are_refused_before_the_parser() {
        let columns = |n: usize| {
            let (open, close) = ("NESTED '$' COLUMNS(".repeat(n), ")".repeat(n));
            format!("SELECT * FROM JSON_TABLE('[]', '$' COLUMNS({open}x1 INT PATH '$'{close})) t1")
        };
        assert_eq!(judge(columns(MAX_BRACKETS - 2), MySql), Ok(()));
        for deep in [MAX_BRACKETS, 6_000] {
            let options = format!("CREATE USER u1 {}", "x1=(".repeat(deep + 1));
            for sql in [columns(deep), options] {
                assert_eq!(judge(sql, MySql), Err(EngineError::SqlUnsupported));
            }
        }
    }
}
