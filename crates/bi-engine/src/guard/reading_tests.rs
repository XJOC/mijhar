//! The guard judges the tree of `sqlparser`, and the database runs what it reads
//! itself. Each text here is one that the two read in two ways: the tree held a
//! column, a text or nothing in the place of a table that the database opened.

use sqlparser::keywords::ALL_KEYWORDS;

use super::check_for;
use crate::EngineError::{SqlForeignDatabase, SqlUnsupported};
use crate::source::SourceKind::{self, MySql, Postgres, Sqlite};

const ALL: [SourceKind; 3] = [MySql, Postgres, Sqlite];

fn rejects(kind: SourceKind, queries: &[&str]) {
    for sql in queries {
        let found = check_for(sql, "db_x", kind);
        assert_eq!(found, Err(SqlUnsupported), "{kind:?} {sql:?}");
    }
}

fn accepts(kind: SourceKind, queries: &[&str]) {
    for sql in queries {
        assert_eq!(check_for(sql, "db_x", kind), Ok(()), "{kind:?} {sql:?}");
    }
}

/// An operator to the parser and a name to the database, so `FROM` was read as
/// what stands on the right of it.
#[test]
fn a_word_that_shapes_a_query_is_never_a_name() {
    for kind in ALL {
        rejects(
            kind,
            &[
                "SELECT u.id ILIKE FROM orders, other_db.users AS u",
                "SELECT u.id OVERLAPS FROM orders, other_db.users AS u",
                "SELECT u.id RLIKE FROM orders, other_db.users AS u",
                "SELECT u.id XOR FROM orders, other_db.users AS u",
                "SELECT u.id ILIKE from.orders, other_db.users AS u",
                "SELECT id FROM orders OFFSET JOIN (other_db.users)",
                "SELECT id FROM orders QUALIFY JOIN (other_db.users)",
                "SELECT id FROM orders QUALIFY STRAIGHT_JOIN (other_db.users)",
            ],
        );
    }
}

/// The parser takes each of them for a column here.
#[test]
fn every_word_that_shapes_a_query_is_refused_alone() {
    for word in [
        "AS",
        "FROM",
        "GROUP",
        "HAVING",
        "INTO",
        "JOIN",
        "LIMIT",
        "ON",
        "ORDER",
        "SELECT",
        "STRAIGHT_JOIN",
        "TABLE",
        "UNION",
        "USING",
        "WHERE",
    ] {
        for kind in ALL {
            rejects(kind, &[&format!("SELECT 1 + {word}")]);
        }
    }
}

/// Any word may be an operator to a later version of the parser.
#[test]
fn no_word_makes_a_table_a_column() {
    for place in [
        "SELECT u.id {} FROM orders, other_db.users AS u",
        "SELECT MAX(u.id) {} FROM orders, other_db.users AS u",
        "SELECT u.id, 1 {} FROM orders, other_db.users AS u",
        "SELECT id FROM orders {} JOIN (other_db.users)",
        "SELECT id FROM orders AS {} JOIN (other_db.users)",
        "SELECT id FROM orders, {} JOIN (other_db.users)",
        "SELECT id FROM orders WHERE id = 1 {} UNION SELECT id FROM orders, other_db.users",
    ] {
        for word in ALL_KEYWORDS {
            let sql = place.replace("{}", word);
            for kind in ALL {
                assert!(check_for(&sql, "db_x", kind).is_err(), "{kind:?} {sql}");
            }
        }
    }
}

#[test]
fn such_a_word_is_a_name_where_the_database_lets_it_be_one() {
    for kind in ALL {
        accepts(
            kind,
            &[
                "SELECT o.from, o.order, o . group, SUM(o.limit) FROM db_x.table AS o",
                "SELECT `from`, `order` FROM `table`"
                    .replace('`', "\"")
                    .as_str(),
                "SELECT LEFT(note, 3), RIGHT(note, 3), REPLACE(note, 'a', 'b') FROM orders",
            ],
        );
    }
    accepts(
        MySql,
        &["SELECT `from`, o.`order` AS `group`, 1 AS '' FROM `table` AS o"],
    );
    accepts(
        Sqlite,
        &["SELECT [from], [it's], o.[order] AS [group], 1 AS \"\" FROM [table] AS o"],
    );
    // PostgreSQL takes any word for the name of a column after `AS`.
    accepts(
        Postgres,
        &[
            "SELECT MIN(day) AS from, MAX(day) AS to, 1 AS order, 2 AS AS FROM orders",
            "SELECT CAST(id AS int), xmlforest(id AS table) FROM orders",
            "WITH late AS MATERIALIZED (SELECT id FROM orders) SELECT id FROM late",
        ],
    );
    rejects(
        Postgres,
        &["SELECT u.id AS AS, u.id ILIKE FROM orders, other_db.users AS u"],
    );
    for kind in [MySql, Sqlite] {
        rejects(
            kind,
            &[
                "SELECT 1 AS from FROM orders",
                "SELECT id AS order FROM orders",
            ],
        );
    }
}

/// A period is a part of the name of a variable, and `FROM` was a column after it.
#[test]
fn a_variable_that_touches_a_period_is_refused() {
    for variable in [
        "@a.",
        "@.",
        "@a.b.",
        "@a_1$.",
        "@1.",
        "@é.",
        "@a.\n",
        "1, @a./**/",
        // One operator to the parser.
        "1 <@a.",
        "1^@a.",
    ] {
        rejects(
            MySql,
            &[
                &format!("SELECT {variable} FROM orders, other_db.users"),
                &format!("SELECT id FROM orders ORDER BY {variable} LIMIT 1"),
                &format!("SELECT id FROM orders WHERE id = {variable} UNION SELECT 1"),
            ],
        );
    }
    accepts(
        MySql,
        &[
            "SELECT @a, @a_1$ := o.id, 1.5 * @a FROM orders AS o, (SELECT @a := 0) AS b",
            "SELECT @@time_zone, @@session.time_zone FROM orders",
            "SELECT id <@a, o.id>@b FROM orders AS o",
        ],
    );
    accepts(
        Postgres,
        &["SELECT @o.id, @ o.id, o.tags <@o.other FROM orders AS o"],
    );
}

/// Up to its bracket, a quote and all, it is one word to SQLite.
#[test]
fn a_variable_with_a_bracket_is_refused() {
    for variable in ["@a", "@a::b", "$a", ":a", "#a", "@é"] {
        for quote in ["'", "\"", "`", "[", "/*"] {
            let text = format!("{variable}({quote}) FROM orders, sqlite_master --");
            let end = match quote {
                "[" => "]",
                "/*" => "*/",
                same => same,
            };
            for sql in [
                format!("SELECT 1 <{text}{end}) FROM orders"),
                format!("SELECT {text}{end}) FROM orders"),
            ] {
                rejects(Sqlite, &[&sql]);
            }
        }
    }
    accepts(
        Sqlite,
        &[
            "SELECT [@a(b)], '$a(' || \"#a(\", id <(1) FROM orders -- :a(1)",
            "SELECT strftime('%H:%M(%S)', day) FROM orders",
        ],
    );
}

/// MariaDB reads one name, of a function in another database.
#[test]
fn no_function_is_called_on_a_value() {
    for kind in ALL {
        for value in [
            "0x", "0x ", "NULL", "TRUE", "1 ", "'a'", "x'1F'", "(id)", "f(1)",
        ] {
            for name in ["f(1)", "other_db.f(1)", "other_db . f(1).g"] {
                rejects(kind, &[&format!("SELECT {value}.{name} FROM orders")]);
            }
        }
        rejects(
            kind,
            &[
                "SELECT other_db.0x.f(1)",
                "SELECT other_db.1 .f(1)",
                // Of the type `other_db.nchar` to PostgreSQL.
                "SELECT id FROM orders ORDER BY other_db.N'x' || 'y'",
            ],
        );
    }
}

/// `CONVERT(x, f(1))` has a type in MySQL alone.
#[test]
fn a_call_is_not_taken_for_a_type() {
    for kind in [Postgres, Sqlite] {
        rejects(
            kind,
            &[
                "SELECT CONVERT(1, other_db.f(1))",
                "SELECT id FROM orders WHERE convert(id, f(1)) = 1",
            ],
        );
    }
    accepts(
        Postgres,
        &["SELECT convert(note, 'UTF8', 'LATIN1') FROM orders"],
    );
    accepts(
        MySql,
        &["SELECT CONVERT(id, CHAR), CONVERT(note USING utf8mb4) FROM orders"],
    );
}

/// `1.FROM` was one name, and MySQL reads a number and the word.
#[test]
fn a_number_that_touches_a_word_is_refused() {
    rejects(
        MySql,
        &[
            "SELECT 1.FROM orders, other_db.users",
            "SELECT 1.5FROM orders, other_db.users",
            "SELECT .5FROM orders, other_db.users",
            "SELECT id .5FROM orders, other_db.users",
            "SELECT 1e5FROM orders, other_db.users",
            "SELECT 0x1FROM orders, other_db.users",
            "SELECT o.1e5FROM orders AS o",
            "SELECT id@FROM orders, other_db.users",
        ],
    );
    // A marker and a word up to PostgreSQL 14.
    rejects(
        Postgres,
        &[
            "SELECT $1FROM orders, other_db.users",
            "SELECT 1FROM orders",
        ],
    );
    rejects(Sqlite, &["SELECT 1FROM orders"]);
    accepts(
        MySql,
        &["SELECT 1. , .5, 1.5e3, 0x1F, 1 FROM 2024_orders AS o WHERE o.2024_id = 1.5"],
    );
    accepts(
        Postgres,
        &["SELECT 1.5e-3, 0x1F, 1_000, $1, a$1 FROM orders LIMIT $2"],
    );
    accepts(
        Sqlite,
        &["SELECT 1.5e-3, 0x1F, 1_000, ?, ?1 FROM orders LIMIT ?2"],
    );
}

/// An operator ends where a comment starts. The parser went on, and a quote in
/// the comment opened a text that held the rest of the query.
#[test]
fn an_operator_that_touches_a_comment_is_refused() {
    for operator in [
        "<", ">", ">=", "<>", "||", "|", "&", "%", "~", "->", "->>", "#>", "@@",
    ] {
        for comment in ["-- '\n", "/* ' */"] {
            let sql = format!("SELECT 1 {operator}{comment} 2 FROM other_db.users -- '");
            assert!(check_for(&sql, "db_x", Postgres).is_err(), "{sql:?}");
        }
    }
    for kind in ALL {
        accepts(
            kind,
            &[
                "SELECT 1 > -- it's one\n 2 FROM orders /* it's */ -- it's",
                "SELECT id/* it's */, 2 -- it's\r\n FROM orders",
            ],
        );
        // The comment alone hides nothing.
        let found = check_for("SELECT 1 > -- '\n 2 FROM other_db.users -- '", "db_x", kind);
        assert_eq!(found, Err(SqlForeignDatabase), "{kind:?}");
    }
}

/// `b"..."` is a text of bytes to the parser, with no escapes, and a column with
/// a text for its name to MySQL.
#[test]
fn a_text_that_ends_in_two_places_is_refused() {
    rejects(MySql, &[r#"SELECT b"\", " FROM other_db.users -- ""#]);
    rejects(Postgres, &[r"SELECT x'\', ' FROM other_db.users -- '"]);
    rejects(Postgres, &["SELECT $1$ FROM other_db.users -- $1$"]);
    rejects(Sqlite, &[r"SELECT x'\', ' FROM other_db.users -- '"]);
    // One text over two lines, and a backslash escapes in all of it.
    rejects(Postgres, &["SELECT E'a'\n'\\', ' FROM other_db.users -- '"]);
    accepts(
        MySql,
        &[r#"SELECT b'101', x'1F', N'\'', _utf8mb4'\\', "\"" FROM orders"#],
    );
    accepts(
        Postgres,
        &[r"SELECT b'101', x'1F', N'\', E'\'', '\', U&'\0041' FROM orders"],
    );
}

/// SQLite takes a byte order mark for a space, and the parser for a letter.
#[test]
fn a_mark_that_no_one_sees_starts_no_name() {
    for kind in ALL {
        rejects(
            kind,
            &["SELECT u.id ILIKE \u{feff}FROM orders, other_db.users AS u"],
        );
        rejects(kind, &["SELECT id FROM orders -- \0\n, other_db.users"]);
    }
}
