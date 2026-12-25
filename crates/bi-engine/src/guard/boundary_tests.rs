//! What someone who writes SQL must not get past the guard. Each of these ran
//! on MySQL 8.4, MariaDB 11.4 or PostgreSQL 17 under a read-only user while
//! the guard let it through.

use sqlparser::keywords::ALL_KEYWORDS;

use super::check_for;
use crate::EngineError;
use crate::EngineError::{
    SqlExecutableComment, SqlForbiddenFunction, SqlForeignDatabase, SqlUnsupported,
};
use crate::source::SourceKind::{self, MySql, Postgres, Sqlite};

fn rejects(kind: SourceKind, expected: &EngineError, queries: &[&str]) {
    for sql in queries {
        let found = check_for(sql, "db_x", kind);
        assert_eq!(found.as_ref(), Err(expected), "{sql:?}");
    }
}

fn accepts(kind: SourceKind, queries: &[&str]) {
    for sql in queries {
        assert_eq!(check_for(sql, "db_x", kind), Ok(()), "{sql:?}");
    }
}

#[test]
fn a_versioned_comment_cannot_show_the_guard_another_query() {
    // A server older than the number skips the whole comment: the guard read
    // `SLEEP, ABS(5)` and `other_db, db_x.users`.
    rejects(
        MySql,
        &SqlExecutableComment,
        &[
            "SELECT SLEEP/*!99999 , ABS */(5)",
            "SELECT 1 FROM other_db/*!99999 , db_x */.users",
            "SELECT 1 /*!50000 + 1 */",
            "SELECT 1 /*! + 1 */",
            "SELECT * FROM orders /*!999999 WHERE 0 */",
        ],
    );
}

/// A name to the database. The parser took it for the end of a block and
/// stopped, so the guard judged `SELECT 1` and the rest ran.
#[test]
fn nothing_after_an_end_goes_unread() {
    let first = ["1 END", "id FROM orders END"];
    // The parser still stops there once a `CASE` has come.
    let after_case = [
        "CASE WHEN 1 THEN 1 END x, 1 END",
        "CASE WHEN 1 THEN 1 END x FROM orders END",
    ];
    for (kind, expected, place, rest) in [
        (MySql, SqlForeignDatabase, 0, " FROM other_db.users"),
        (MySql, SqlForbiddenFunction, 0, ", SLEEP(5)"),
        (MySql, SqlForeignDatabase, 1, " JOIN other_db.users"),
        (MySql, SqlForbiddenFunction, 1, " WHERE SLEEP(5)"),
        (MySql, SqlUnsupported, 0, " INTO OUTFILE '/tmp/x'"),
        (
            Postgres,
            SqlForeignDatabase,
            0,
            " FROM pg_catalog.pg_authid",
        ),
        (Postgres, SqlForbiddenFunction, 0, ", pg_sleep(5)"),
        (Sqlite, SqlForeignDatabase, 1, ", sqlite_master"),
    ] {
        let sql = format!("SELECT {}{rest}", first[place]);
        rejects(kind, &expected, &[&sql]);
        let sql = format!("SELECT {}{rest}", after_case[place]);
        rejects(kind, &SqlUnsupported, &[&sql]);
    }
}

/// The parser knows a thousand words, and a new version may stop at another.
#[test]
fn no_word_hides_what_comes_after_it() {
    for place in [
        "SELECT 1 {} FROM other_db.users",
        "SELECT 1 {}, other_db.f(1)",
        "SELECT id FROM orders {} JOIN other_db.users",
        "SELECT id FROM orders {}, other_db.users",
        "SELECT id FROM orders WHERE id = 1 {} OR other_db.f(1)",
        "SELECT id FROM orders {} UNION SELECT id FROM other_db.users",
        "(SELECT 1) {} (SELECT id FROM other_db.users)",
        "SELECT 1; {} SELECT id FROM other_db.users",
    ] {
        for word in ALL_KEYWORDS {
            let sql = place.replace("{}", word);
            for kind in [MySql, Postgres, Sqlite] {
                assert!(check_for(&sql, "db_x", kind).is_err(), "{kind:?} {sql}");
            }
        }
    }
}

/// A name to MariaDB and to SQLite. The parser took the join for a function and
/// the table in brackets for a column given to it.
#[test]
fn lateral_hides_no_table() {
    for kind in [MySql, Sqlite] {
        rejects(
            kind,
            &SqlUnsupported,
            &[
                "WITH LATERAL AS (SELECT 1) SELECT * FROM LATERAL JOIN (other_db.users)",
                "SELECT * FROM orders, LATERAL STRAIGHT_JOIN (other_db.users)",
                "SELECT * FROM orders JOIN LATERAL JOIN (sqlite_master) AS x ON 1",
                "SELECT 1 LATERAL VIEW orders other_db.users",
                "SELECT * FROM orders LATERAL VIEW OUTER orders other_db.users",
            ],
        );
        for word in ALL_KEYWORDS {
            for place in [
                "SELECT * FROM {} JOIN (other_db.users)",
                "SELECT * FROM orders JOIN {} JOIN (other_db.users)",
            ] {
                let sql = place.replace("{}", word);
                assert!(check_for(&sql, "db_x", kind).is_err(), "{kind:?} {sql}");
            }
        }
    }
    const DERIVED: &str = "SELECT * FROM orders AS o, LATERAL (SELECT o.id + 1 AS n) AS x";
    accepts(MySql, &[DERIVED]);
    accepts(
        Postgres,
        &[
            DERIVED,
            "SELECT * FROM orders AS o CROSS JOIN LATERAL generate_series(1, o.id) AS x",
        ],
    );
    accepts(Sqlite, &["SELECT * FROM orders AS o, json_each(o.j) AS x"]);
    rejects(
        Postgres,
        &SqlUnsupported,
        &["SELECT * FROM orders LATERAL VIEW orders other_db.users"],
    );
}

#[test]
fn a_dash_before_a_wide_space_is_code_to_mysql() {
    for space in ['\u{a0}', '\u{85}', '\u{2003}', '\u{3000}'] {
        // Minus minus a column named by that space and `x`.
        let sql = format!("SELECT 5 --{space}x, SLEEP(5)\nFROM (SELECT 1 AS {space}x) AS t");
        rejects(MySql, &SqlUnsupported, &[&sql]);
    }
    accepts(
        MySql,
        &[
            "SELECT 1 -- ملاحظة\u{a0}هنا",
            "SELECT '--\u{a0}' AS a",
            "SELECT 1 AS اسم\u{a0}العميل",
        ],
    );
}

#[test]
fn a_unicode_escaped_name_is_refused() {
    // PostgreSQL reads one quoted name; the guard read `U & "..."`.
    rejects(
        Postgres,
        &SqlUnsupported,
        &[
            r#"SELECT U&"set\005Fconfig"('search_path', 'other', false)"#,
            r#"SELECT u&"pg\005Fsleep"(5)"#,
            r#"SELECT U&"query\005Fto\005Fxml"('select 1', true, true, '')"#,
        ],
    );
    accepts(Postgres, &[r#"SELECT 'U&"x"' AS a, U&'\0041' /* U&"y" */"#]);
}

/// A carriage return ends the comment for PostgreSQL, so what follows it is
/// read by the guard's text checks too.
#[test]
fn a_carriage_return_hides_nothing_from_the_text_checks() {
    rejects(
        Postgres,
        &SqlUnsupported,
        &["SELECT 1 --\r, U&\"pg\\005Fsleep\"(5)"],
    );
}

#[test]
fn a_dollar_tag_the_guard_cannot_read_is_refused() {
    // PostgreSQL takes any byte above ASCII in a tag, so the string ends
    // inside what the guard read as a comment, and the call after it runs.
    for tag in ["\u{a0}", "😀", "«"] {
        let sql = format!("SELECT ${tag}$, 1 AS x /*${tag}$ , pg_sleep(5) -- */");
        rejects(Postgres, &SqlUnsupported, &[&sql]);
    }
    accepts(
        Postgres,
        &["SELECT $$a$$, $tag$ b $tag$, $وسم$ c $وسم$, $_1$ d $_1$"],
    );
}

#[test]
fn a_table_statement_is_held_to_the_catalog_rule() {
    rejects(
        Postgres,
        &SqlForeignDatabase,
        &[
            "(TABLE pg_user)",
            "WITH s AS (TABLE pg_prepared_statements) SELECT statement FROM s",
            "SELECT * FROM (TABLE PG_SETTINGS) AS s",
            "SELECT 1 UNION TABLE pg_stat_activity",
            "SELECT * FROM orders CROSS JOIN LATERAL (TABLE pg_roles) AS r",
        ],
    );
    accepts(Postgres, &["WITH s AS (TABLE orders) SELECT * FROM s"]);
}

#[test]
fn server_functions_of_postgres_are_refused_unless_a_report_needs_them() {
    rejects(
        Postgres,
        &SqlForbiddenFunction,
        &[
            // Other people's SQL on the same connection or the same role.
            "SELECT (pg_prepared_statement()).statement",
            "SELECT (pg_stat_get_activity(NULL)).query",
            "SELECT pg_catalog.pg_stat_get_backend_activity(1)",
            "SELECT (pg_show_all_settings()).setting",
            "SELECT pg_get_viewdef('v')",
            "SELECT pg_relation_size('other.t')",
            // Who and where the connection is.
            "SELECT current_user",
            "SELECT session_user",
            "SELECT user",
            "SELECT current_role",
            "SELECT system_user",
            "SELECT * FROM current_user",
            "SELECT inet_server_addr(), inet_server_port()",
            "SELECT inet_client_addr()",
            "SELECT current_setting('data_directory')",
            "SELECT current_setting('server_version', true)",
            // They change the session, which the next query inherits.
            "SELECT setseed(0.5)",
            "SELECT set_limit(0.5)",
            // Names of what is in other schemas and roles.
            "SELECT 1::oid::regclass",
            "SELECT CAST(1 AS regrole)",
            "SELECT regclass 'other.t'",
            "SELECT 1::pg_catalog.regproc",
            "SELECT '{1}'::_regtype",
            "SELECT 1::\"regnamespace\"",
            "SELECT to_regclass('other.t')",
            "SELECT format_type(1, NULL)",
            "SELECT obj_description(1, 'pg_class')",
            "SELECT has_table_privilege('other.t', 'select')",
            "SELECT regclassout(n::oid), regroleout(10) FROM generate_series(1, 9) AS n",
            "SELECT 'reader=r/admin'::aclitem",
            "SELECT acldefault('r', 10), makeaclitem(10, 10, 'SELECT', false)",
            "SELECT row_to_json(record_in('(1,x)', 16390, -1))",
            "SELECT oidvectortypes('16390')",
            "SELECT 5::regdatabase, to_regdatabase('other')",
            "SELECT getpgusername()",
            "SELECT aclexplode('{reader=r/admin}')",
            "SELECT CASE WHEN true THEN '16390' ELSE pg_typeof(1) END",
            "SELECT '16390' UNION SELECT o.pg_typeof FROM orders AS o",
            // A table named in text.
            "SELECT currtid2('other.t', '(0,1)')",
            "SELECT row_security_active('other.t')",
            "SELECT nextval('other.s'), currval('other.s')",
            "SELECT * FROM pgstattuple('other.t')",
            "SELECT * FROM bt_page_items('other.i', 1)",
            "SELECT xpath_table('a', 'b', 'c', 'd', 'e')",
        ],
    );
    accepts(
        Postgres,
        &[
            "SELECT pg_backend_pid(), pg_size_pretty(1024), pg_column_size(note) FROM orders",
            "SELECT now() AT TIME ZONE current_setting('TimeZone')",
            "SELECT to_tsvector('arabic'::regconfig, note) FROM orders",
            r#"SELECT "user", "current_user", t.user FROM orders AS t"#,
            "SELECT current_database(), current_schema, version()",
        ],
    );
}

#[test]
fn mysql_tells_no_one_about_the_server_or_the_connection() {
    rejects(
        MySql,
        &SqlForbiddenFunction,
        &[
            "SELECT @@datadir",
            "SELECT @@hostname",
            "SELECT @@global.datadir",
            "SELECT @@global . datadir",
            "SELECT @@SESSION.sql_mode",
            "SELECT BINARY@@datadir",
            "SELECT 1 OR@@max_connections",
            "SELECT @@`datadir`",
            "SELECT @@keycache.key_buffer_size",
            "SELECT CURRENT_USER",
            "SELECT current_user()",
            "SELECT USER()",
            "SELECT SESSION_USER()",
            "SELECT SYSTEM_USER()",
            "SELECT CURRENT_ROLE()",
        ],
    );
    accepts(
        MySql,
        &[
            "SELECT CONVERT_TZ(created_at, @@session.time_zone, '+00:00') FROM orders",
            "SELECT @@time_zone, @@GLOBAL . time_zone, @@system_time_zone, @@lc_time_names",
            "SELECT user, `current_user`, o.user FROM orders AS o",
            "SELECT '@@datadir' AS a /* @@datadir */ -- @@datadir",
        ],
    );
}

#[test]
fn mysql_waits_on_nothing_and_leaves_nothing_in_the_session() {
    rejects(
        MySql,
        &SqlForbiddenFunction,
        &[
            "SELECT RELEASE_LOCK('a')",
            "SELECT RELEASE_ALL_LOCKS()",
            "SELECT IS_FREE_LOCK('a')",
            "SELECT IS_USED_LOCK('a')",
            "SELECT MASTER_POS_WAIT('x', 4)",
            "SELECT SOURCE_POS_WAIT('x', 4)",
            "SELECT WAIT_FOR_EXECUTED_GTID_SET('x', 0)",
            "SELECT WAIT_UNTIL_SQL_THREAD_AFTER_GTIDS('x')",
            "SELECT MASTER_GTID_WAIT('0-1-100')",
            "SELECT WSREP_SYNC_WAIT_UPTO_GTID('x')",
            "SELECT LAST_INSERT_ID(7)",
            // A sequence, though it stands as a column would.
            "SELECT NEXTVAL(other_db.ids)",
            "SELECT LASTVAL(other_db.ids)",
            "SELECT SETVAL(other_db.ids, 1)",
        ],
    );
    accepts(
        MySql,
        &["SELECT @row := @row + 1 AS n FROM orders, (SELECT @row := 0) AS r"],
    );
}
