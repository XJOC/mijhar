use std::time::{Duration, Instant};

use super::cut_end;
use crate::guard::{MAX_BYTES, check_for};
use crate::source::SourceKind::{MySql, Postgres, Sqlite};

/// `$` starts the name of a variable in SQLite, and may stand in any name.
#[test]
fn a_sign_inside_a_word_starts_nothing() {
    let sql = "SELECT a$b(id), $a FROM orders AS c$d";
    assert_eq!(check_for(sql, "db_x", Sqlite), Ok(()));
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
