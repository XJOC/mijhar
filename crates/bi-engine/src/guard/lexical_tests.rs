use std::time::{Duration, Instant};

use sqlparser::tokenizer::Tokenizer;

use super::{check, check_cuts, cut_end};
use crate::EngineError::SqlUnsupported;
use crate::guard::{MAX_BYTES, check_for, dialect};
use crate::source::SourceKind::{MySql, Postgres, Sqlite};

/// `$` starts the name of a variable in SQLite, and may stand in any name.
#[test]
fn a_sign_inside_a_word_starts_nothing() {
    let sql = "SELECT a$b(id), $a FROM orders AS c$d";
    assert_eq!(check_for(sql, "db_x", Sqlite), Ok(()));
}

/// The number ends before the letter to PostgreSQL 14, and the marker before the
/// `$` to SQLite. Asked of the cuts alone: the parser refuses both by itself.
#[test]
fn a_word_that_a_server_ends_sooner_is_refused() {
    for (kind, sql) in [
        (Postgres, "SELECT 1U&\"a\""),
        (Sqlite, "SELECT ?1$a(') FROM sqlite_master --'"),
    ] {
        let tokens = Tokenizer::new(dialect(kind), sql).tokenize_with_location();
        let cuts = check_cuts(sql, &tokens.unwrap(), kind);
        assert_eq!(cuts, Err(SqlUnsupported), "{sql}");
    }
}

/// Asked of the check alone: the parser refuses two of the signs by itself.
#[test]
fn a_variable_takes_a_bracket_along() {
    for sign in ["@", "$", ":", "#"] {
        let sql = format!("SELECT {sign}a(')");
        assert_eq!(check(&sql, Sqlite), Err(SqlUnsupported), "{sql}");
    }
}

/// As in SQLite, which then refuses the text.
#[test]
fn an_open_bracket_runs_to_the_end() {
    assert_eq!(cut_end("a [b", 2, Sqlite), Some(4));
}

/// The check runs on a worker of the server. A text that it reads again from
/// each of its signs would hold that worker for a minute.
#[test]
fn a_long_text_is_read_once() {
    let start = Instant::now();
    for kind in [MySql, Postgres, Sqlite] {
        for piece in [
            "$", "a$", "$a ", "@", "@a", "@@a ", ":", "#", "[", "(", "'", "--",
        ] {
            let sql = format!("SELECT {}", piece.repeat(MAX_BYTES / piece.len() - 7));
            let _ = check_for(&sql, "db_x", kind);
            let time = start.elapsed();
            assert!(time < Duration::from_secs(30), "{kind:?} {piece} {time:?}");
        }
    }
}
