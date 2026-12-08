//! Finds the name a query gives a table where it reads it: `FROM orders o`
//! and `JOIN orders AS o` read `orders` as `o`. MySQL then knows the table
//! by that alias alone, so a condition written for the query has to use it.

use super::{find, is_dash_comment, skip_line, skip_quoted};

#[derive(Clone, Copy)]
enum Token<'a> {
    /// A bare word: a keyword, a name or a number.
    Word(&'a str),
    /// The text between two backticks.
    Quoted(&'a str),
    /// A string literal, or one byte of anything else.
    Other(u8),
}

/// What may follow a table name in MySQL where an alias could stand.
const NOT_AN_ALIAS: &[&str] = &[
    "WHERE",
    "JOIN",
    "INNER",
    "LEFT",
    "RIGHT",
    "CROSS",
    "NATURAL",
    "OUTER",
    "STRAIGHT_JOIN",
    "ON",
    "USING",
    "GROUP",
    "HAVING",
    "ORDER",
    "LIMIT",
    "UNION",
    "EXCEPT",
    "INTERSECT",
    "WINDOW",
    "FOR",
    "LOCK",
    "INTO",
    "PARTITION",
    "USE",
    "IGNORE",
    "FORCE",
];

/// Functions that take `FROM` inside their parentheses, where it reads no
/// table: `EXTRACT(YEAR FROM created_at)`.
const TAKES_FROM: &[&str] = &["EXTRACT", "TRIM", "SUBSTRING", "SUBSTR"];

/// One entry for each place `sql` reads `table` in a `FROM` or a `JOIN`: the
/// alias it gets there, or `None` when it keeps its own name. A database
/// name before the table is passed over, and strings and comments are
/// skipped. The table's name is matched without regard to ASCII case, as
/// MySQL does on servers that fold table names.
pub(crate) fn table_aliases<'a>(sql: &'a str, table: &str) -> Vec<Option<&'a str>> {
    let tokens = tokens(sql);
    let mut found = Vec::new();
    // For each open parenthesis, whether it belongs to a `TAKES_FROM` call.
    let mut calls = Vec::new();
    let mut i = 0;
    while let Some(&token) = tokens.get(i) {
        i += 1;
        match token {
            Token::Other(b'(') => {
                let before = i.checked_sub(2).and_then(|at| tokens.get(at));
                calls.push(matches!(before, Some(Token::Word(w)) if is_any(w, TAKES_FROM)));
            }
            Token::Other(b')') => {
                calls.pop();
            }
            Token::Word(word) if is_any(word, &["JOIN", "STRAIGHT_JOIN"]) => {
                i = references(&tokens, i, table, &mut found);
            }
            Token::Word(word) if is_any(word, &["FROM"]) && calls.last() != Some(&true) => {
                i = references(&tokens, i, table, &mut found);
            }
            _ => {}
        }
    }
    found
}

/// Reads `name [AS] [alias]` and every further one after a comma, starting
/// at `i`. Returns the index of the first token that belongs to none.
fn references<'a>(
    tokens: &[Token<'a>],
    mut i: usize,
    table: &str,
    found: &mut Vec<Option<&'a str>>,
) -> usize {
    loop {
        // A subquery or anything else that is not a name ends the list; the
        // caller goes on from there and finds what a subquery reads.
        let Some(mut name) = tokens.get(i).and_then(name_of) else {
            return i;
        };
        i += 1;
        // `db.table`: the last part is the table.
        while let (Some(Token::Other(b'.')), Some(part)) =
            (tokens.get(i), tokens.get(i + 1).and_then(name_of))
        {
            name = part;
            i += 2;
        }
        if matches!(tokens.get(i), Some(Token::Word(w)) if is_any(w, &["AS"])) {
            i += 1;
        }
        let alias = tokens.get(i).and_then(name_of);
        if alias.is_some() {
            i += 1;
        }
        if name.eq_ignore_ascii_case(table) {
            found.push(alias);
        }
        if !matches!(tokens.get(i), Some(Token::Other(b','))) {
            return i;
        }
        i += 1;
    }
}

/// The name a token gives, unless it is a keyword that ends a table.
fn name_of<'a>(token: &Token<'a>) -> Option<&'a str> {
    match *token {
        Token::Word(word) if !is_any(word, NOT_AN_ALIAS) && !is_any(word, &["AS"]) => Some(word),
        Token::Quoted(quoted) => Some(quoted),
        _ => None,
    }
}

fn is_any(word: &str, keywords: &[&str]) -> bool {
    keywords.iter().any(|k| word.eq_ignore_ascii_case(k))
}

fn tokens(sql: &str) -> Vec<Token<'_>> {
    let bytes = sql.as_bytes();
    let mut tokens = Vec::new();
    // As in `tag_uses`, every index sits on an ASCII byte, on the first byte
    // of a longer character or at the end.
    let mut i = 0;
    while let Some(&byte) = bytes.get(i) {
        i = match (byte, bytes.get(i + 1).copied()) {
            (b'\'' | b'"', _) => {
                tokens.push(Token::Other(byte));
                skip_quoted(bytes, i)
            }
            (b'`', _) => {
                let end = skip_quoted(bytes, i);
                // An unclosed name runs to the end; MySQL refuses the query.
                let inner = sql.get(i + 1..end.saturating_sub(1)).unwrap_or_default();
                tokens.push(Token::Quoted(inner));
                end
            }
            (b'#', _) => skip_line(bytes, i),
            (b'-', Some(b'-')) if is_dash_comment(bytes, i) => skip_line(bytes, i),
            (b'/', Some(b'*')) => find(bytes, i + 2, b"*/").map_or(bytes.len(), |end| end + 2),
            _ if is_word(byte) => {
                let length = bytes.get(i..).unwrap_or_default();
                let length = length.iter().take_while(|&&b| is_word(b)).count();
                tokens.push(Token::Word(sql.get(i..i + length).unwrap_or_default()));
                i + length
            }
            _ if byte.is_ascii_whitespace() => i + 1,
            _ => {
                tokens.push(Token::Other(byte));
                i + 1
            }
        };
    }
    tokens
}

/// MySQL allows letters, digits, `_`, `$` and any character above ASCII in
/// an unquoted name.
fn is_word(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'$' || !byte.is_ascii()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn orders(sql: &str) -> Vec<Option<&str>> {
        table_aliases(sql, "orders")
    }

    #[test]
    fn reads_each_shape_of_an_alias() {
        for from in [
            "orders o",
            "orders AS o",
            "orders as o",
            "`orders` `o`",
            "`orders` AS `o`",
            "shop.orders o",
            "`shop`.`orders` AS o",
            "orders\to",
            "Orders o",
        ] {
            let sql = format!("SELECT 1 FROM {from} WHERE x = 1");
            assert_eq!(orders(&sql), [Some("o")], "{from}");
        }
    }

    #[test]
    fn a_keyword_after_the_table_is_no_alias() {
        for after in [
            "WHERE x = 1",
            "where x = 1",
            "JOIN c ON c.id = orders.c_id",
            "INNER JOIN c USING (c_id)",
            "LEFT JOIN c ON 1 = 1",
            "RIGHT OUTER JOIN c ON 1 = 1",
            "CROSS JOIN c",
            "NATURAL JOIN c",
            "STRAIGHT_JOIN c",
            "GROUP BY x",
            "HAVING x > 1",
            "ORDER BY x",
            "LIMIT 5",
            "UNION SELECT 2",
            "WINDOW w AS (ORDER BY x)",
            "FOR UPDATE",
            "USE INDEX (i)",
            "PARTITION (p0)",
            ")",
            "[[WHERE x = 1]]",
            "",
        ] {
            let sql = format!("SELECT 1 FROM orders {after}");
            assert_eq!(orders(&sql), [None], "{after}");
        }
        let joined = "SELECT 1 FROM c JOIN orders ON 1 = 1 JOIN orders USING (id)";
        assert_eq!(orders(joined), [None, None]);
    }

    #[test]
    fn reads_joins_lists_and_subqueries() {
        let sql = "SELECT 1 FROM c x, orders a, orders LEFT JOIN orders b ON 1 = 1 \
                   WHERE id IN (SELECT id FROM orders AS d) AND y IN (SELECT 1 FROM (orders e))";
        assert_eq!(orders(sql), [Some("a"), None, Some("b"), Some("d")]);
        assert_eq!(table_aliases(sql, "c"), [Some("x")]);
    }

    #[test]
    fn another_table_or_database_part_is_not_the_table() {
        let sql = "SELECT orders.id FROM orders_archive o JOIN orders.items i ON 1 = 1";
        assert!(orders(sql).is_empty());
        assert_eq!(table_aliases(sql, "items"), [Some("i")]);
        assert_eq!(
            table_aliases("SELECT 1 FROM `order items` oi", "order items"),
            [Some("oi")]
        );
    }

    #[test]
    fn skips_strings_and_comments() {
        let sql = "SELECT 'FROM orders a', \"FROM orders b\" -- FROM orders c\n\
                   # JOIN orders d\n/* FROM orders e */ FROM orders 'f'";
        assert_eq!(orders(sql), [None]);
        assert!(orders("SELECT 1 /* FROM orders o").is_empty());
    }

    #[test]
    fn from_inside_a_function_reads_no_table() {
        let sql = "SELECT EXTRACT(YEAR FROM orders), TRIM(BOTH 'x' FROM orders), \
                   SUBSTRING(orders FROM 2), (SELECT 1 FROM orders i) FROM orders o";
        assert_eq!(orders(sql), [Some("i"), Some("o")]);
        // A subquery inside the call is read again.
        let nested = "SELECT TRIM((SELECT x FROM orders t)) FROM c";
        assert_eq!(orders(nested), [Some("t")]);
    }

    #[test]
    fn multibyte_names_are_read_whole() {
        let sql = "SELECT 1 FROM طلبات ط JOIN `طلبات` AS `س` ON 1 = 1";
        assert_eq!(table_aliases(sql, "طلبات"), [Some("ط"), Some("س")]);
    }
}
