//! What the guard does for a SQLite project. The connection is read-only and
//! `query_only`, and still `ATTACH` reads another file through it and
//! `VACUUM INTO` creates one (tried on the SQLite inside the server), so
//! every refusal here is the first wall, and SQLite's own authorizer
//! (`sqlite/authorizer`) the second behind it.

use super::check_for;
use crate::EngineError::{
    self, SqlForbiddenFunction, SqlForeignDatabase, SqlMultipleStatements, SqlNotSelect,
    SqlUnsupported,
};
use crate::source::SourceKind::Sqlite;

const DB: &str = "main";

fn accepts(queries: &[&str]) {
    for sql in queries {
        assert_eq!(check_for(sql, DB, Sqlite), Ok(()), "{sql:?}");
    }
}

fn rejects(expected: &EngineError, queries: &[&str]) {
    for sql in queries {
        let found = check_for(sql, DB, Sqlite);
        assert_eq!(found.as_ref(), Err(expected), "{sql:?}");
    }
}

/// Refused, whichever of the two ways: `sqlparser` may not read the
/// statement at all, which is as good as a refusal.
fn refused(queries: &[&str]) {
    for sql in queries {
        let found = check_for(sql, DB, Sqlite);
        assert!(
            matches!(
                found,
                Err(SqlNotSelect | SqlUnsupported | SqlMultipleStatements)
            ),
            "{sql:?}: {found:?}"
        );
    }
}

#[test]
fn accepts_ordinary_reads() {
    accepts(&[
        "SELECT id, name FROM customers WHERE id > ? ORDER BY name LIMIT ? OFFSET ?",
        "SELECT 1",
        "SELECT 1;",
        "SELECT 1 -- a comment",
        "SELECT /* a comment */ 1",
        "SELECT 1 /* never closed",
        "WITH RECURSIVE n(v) AS (SELECT 1 UNION ALL SELECT v + 1 FROM n WHERE v < 5) SELECT v FROM n",
        "SELECT id FROM a UNION ALL SELECT id FROM b EXCEPT SELECT id FROM c",
        "SELECT * FROM (SELECT id, total FROM orders) AS o WHERE o.total > 5",
        "SELECT c.name, o.total FROM customers c JOIN orders o ON o.customer_id = c.id",
        "SELECT status, COUNT(*), SUM(total) FROM orders GROUP BY status HAVING COUNT(*) > 1",
        "SELECT id, ROW_NUMBER() OVER (PARTITION BY status ORDER BY created_at) FROM orders",
        "SELECT strftime('%Y-%m', created_at), datetime(created_at, '+1 day') FROM orders",
        "SELECT printf('%05d', id), length(name), substr(name, 1, 3), json_extract(j, '$.a') FROM t",
        "SELECT * FROM json_each('[1, 2, 3]')",
        "SELECT value FROM t, json_each(t.j) WHERE json_each.key = 'a'",
        "SELECT name FROM t WHERE name LIKE '%x%' ESCAPE '!' OR name GLOB 'a*'",
        "SELECT random(), abs(-1), coalesce(a, b), iif(a > 1, 'x', 'y') FROM t",
        "SELECT CAST(a AS INTEGER), a || b, a IS NOT NULL, a NOTNULL FROM t",
        "SELECT * FROM t LIMIT 5, 10",
        "SELECT CURRENT_TIMESTAMP, CURRENT_DATE, CURRENT_TIME",
        "SELECT * FROM main.orders",
        "SELECT * FROM MAIN.orders",
        "SELECT main.orders.id FROM main.orders JOIN main.customers c ON 1 = 1",
        "SELECT \"order id\", [select], `from` FROM \"order items\" AS \"t\" WHERE \"t\".\"x\" = 1",
        "SELECT * FROM \"main\".\"orders\"",
        "SELECT * FROM [main].[orders]",
        "SELECT 'sqlite_master', \"it's\" FROM t",
        // `sqlite_` is the prefix SQLite keeps for its own tables, so no table of
        // a file starts with it, and near misses are tables.
        "SELECT * FROM pragmas, dbstats, my_sqlite_table, sqlite",
        "SELECT x'00ff', 1_000, 0.5e3, 1 << 2, a & b | c FROM t",
        "SELECT $name, :name, @name, ?1, ?",
        "VALUES (1), (2)",
    ]);
}

#[test]
fn rejects_anything_but_one_select() {
    rejects(
        &SqlMultipleStatements,
        &[
            "SELECT 1; SELECT 2",
            "SELECT 1; ATTACH 'other.db' AS o",
            "SELECT 1;;ATTACH 'other.db' AS o",
            "SELECT 1 -- x\n; DROP TABLE t",
        ],
    );
    refused(&[
        "ATTACH 'other.db' AS o",
        "ATTACH DATABASE 'other.db' AS o",
        "attach database '/etc/mijhar.db' as o",
        "DETACH o",
        "DETACH DATABASE o",
        "SELECT 1;\nPRAGMA query_only = OFF",
        "PRAGMA query_only = OFF",
        "PRAGMA table_info(t)",
        "pragma journal_mode = delete",
        "PRAGMA main.query_only",
        "VACUUM",
        "VACUUM INTO 'copy.db'",
        "VACUUM main INTO '/tmp/copy.db'",
        "vacuum into 'x'",
        "REINDEX",
        "REINDEX t",
        "ANALYZE",
        "ANALYZE t",
        "EXPLAIN SELECT 1",
        "EXPLAIN QUERY PLAN SELECT 1",
        "INSERT INTO t VALUES (1)",
        "REPLACE INTO t VALUES (1)",
        "UPDATE t SET a = 1",
        "DELETE FROM t",
        "CREATE TABLE t (a)",
        "CREATE VIRTUAL TABLE t USING fts5(a)",
        "CREATE VIEW v AS SELECT 1",
        "CREATE TEMP TABLE t (a)",
        "DROP TABLE t",
        "ALTER TABLE t ADD COLUMN b",
        "BEGIN",
        "COMMIT",
        "SAVEPOINT a",
        "RELEASE a",
        "ROLLBACK",
        "WITH x AS (SELECT 1) DELETE FROM t",
        "WITH x AS (SELECT 1) INSERT INTO t SELECT * FROM x",
    ]);
}

#[test]
fn a_refusal_does_not_depend_on_letter_case_comments_or_spacing() {
    refused(&[
        "aTtAcH 'o.db' AS o",
        "/* x */ ATTACH 'o.db' AS o",
        "-- x\nATTACH 'o.db' AS o",
        "\n\t ATTACH 'o.db' AS o",
        "ATTACH/**/'o.db'/**/AS/**/o",
        "VACUUM/**/INTO/**/'x'",
        "PRAGMA/**/query_only=OFF",
    ]);
}

#[test]
fn only_the_project_file_qualifies_a_name() {
    rejects(
        &SqlForeignDatabase,
        &[
            "SELECT * FROM temp.t",
            "SELECT * FROM TEMP.t",
            "SELECT * FROM other.secret",
            "SELECT * FROM o.secret",
            "SELECT * FROM \"o\".\"secret\"",
            "SELECT o.secret.x FROM t",
            "SELECT * FROM a.b.c",
            "SELECT * FROM t WHERE x IN (SELECT x FROM o.secret)",
            "WITH r AS (SELECT * FROM o.secret) SELECT * FROM r",
            "SELECT 1 UNION SELECT x FROM o.secret",
            "SELECT (SELECT x FROM o.secret)",
        ],
    );
}

#[test]
fn the_tables_sqlite_keeps_are_another_database_however_they_are_written() {
    rejects(
        &SqlForeignDatabase,
        &[
            "SELECT * FROM sqlite_master",
            "SELECT * FROM SQLITE_MASTER",
            "SELECT * FROM sqlite_schema",
            "SELECT * FROM sqlite_temp_master",
            "SELECT * FROM sqlite_temp_schema",
            "SELECT * FROM sqlite_sequence",
            "SELECT * FROM sqlite_stat1",
            "SELECT * FROM main.sqlite_master",
            "SELECT * FROM temp.sqlite_master",
            "SELECT * FROM \"sqlite_master\"",
            "SELECT * FROM [sqlite_master]",
            "SELECT * FROM `sqlite_master`",
            // SQLite reads a name in single quotes as a table where a table
            // is expected.
            "SELECT * FROM 'sqlite_master'",
            "SELECT * FROM main.'sqlite_master'",
            "SELECT * FROM \"main\".\"sqlite_master\"",
            "SELECT name FROM sqlite_master WHERE type = 'table'",
            "SELECT * FROM t WHERE x IN (SELECT name FROM sqlite_master)",
            "WITH r AS (SELECT * FROM sqlite_master) SELECT * FROM r",
            "SELECT 1 UNION SELECT name FROM sqlite_master",
            "SELECT * FROM t, sqlite_master",
            "SELECT * FROM t JOIN sqlite_master ON 1",
            "SELECT * FROM dbstat",
            "SELECT * FROM DBSTAT WHERE name = 't'",
            "SELECT * FROM main.dbstat",
            "SELECT * FROM pragma_database_list",
            "SELECT * FROM main.pragma_database_list",
            "SELECT * FROM pragma_function_list",
            "SELECT * FROM sqlite_dbpage",
        ],
    );
}

#[test]
fn functions_that_leak_or_reach_out_are_refused_in_any_case_and_place() {
    rejects(
        &SqlForbiddenFunction,
        &[
            "SELECT load_extension('x')",
            "SELECT LOAD_EXTENSION('x', 'y')",
            "SELECT main.load_extension('x')",
            // SQLite reads a function name written as a quoted name.
            "SELECT \"load_extension\"('x')",
            "SELECT [zeroblob](1)",
            "SELECT `randomblob`(1)",
            "SELECT \"main\".\"load_extension\"('x')",
            "SELECT \"SQLITE_VERSION\"()",
            "SELECT * FROM \"pragma_table_info\"('t')",
            "SELECT fts3_tokenizer('simple')",
            "SELECT readfile('/etc/passwd')",
            "SELECT writefile('/tmp/x', 'y')",
            "SELECT edit('x')",
            "SELECT * FROM fsdir('/')",
            "SELECT * FROM t WHERE x IN fsdir('/')",
            "SELECT zipfile('x')",
            "SELECT randomblob(1000000000)",
            "SELECT RandomBlob(1)",
            "SELECT zeroblob(1000000000)",
            "SELECT length(hex(zeroblob(100000000)))",
            "SELECT changes()",
            "SELECT total_changes()",
            "SELECT last_insert_rowid()",
            "SELECT sqlite_version()",
            "SELECT sqlite_source_id()",
            "SELECT sqlite_compileoption_used('x')",
            "SELECT sqlite_compileoption_get(1)",
            "SELECT sqlite_offset(a) FROM t",
            "SELECT * FROM pragma_table_info('t')",
            "SELECT * FROM pragma_database_list()",
            "SELECT * FROM main.pragma_table_info('t')",
            "SELECT * FROM pragma_query_only('main')",
            "SELECT name FROM pragma_table_info('t') WHERE pk = 1",
            "SELECT * FROM t WHERE x = randomblob(1)",
            "SELECT * FROM t ORDER BY randomblob(1)",
            "SELECT a FROM t GROUP BY a HAVING zeroblob(1)",
            "SELECT * FROM t LIMIT zeroblob(1)",
            "SELECT * FROM t WHERE x IN (SELECT changes())",
            "WITH r AS (SELECT zeroblob(1) AS z) SELECT * FROM r",
            "SELECT 1 UNION SELECT sqlite_version()",
            "SELECT CASE WHEN 1 THEN zeroblob(1) END",
            "SELECT coalesce(a, randomblob(1)) FROM t",
            "SELECT * FROM t JOIN u ON u.x = zeroblob(1)",
            "SELECT count(*) FILTER (WHERE zeroblob(1)) FROM t",
        ],
    );
}

#[test]
fn a_nul_byte_hides_nothing() {
    rejects(
        &SqlUnsupported,
        &[
            "SELECT 1\0; ATTACH 'o.db' AS o",
            "SELECT '\0' FROM t",
            "SELECT 1 -- \0\n",
            "\0",
        ],
    );
}

/// Each of these is one statement to `sqlparser` and could be two to SQLite
/// (or the other way round) if the two cut the text differently.
#[test]
fn what_hides_a_second_statement_is_not_let_through() {
    refused(&[
        "SELECT [a]; ATTACH 'o.db' AS o; SELECT [b] FROM t",
        // A variable with a parenthesis runs to the closing one in SQLite.
        "SELECT $a(; ATTACH 'o.db' AS o; ) FROM t",
        "SELECT $$; ATTACH 'o.db' AS o; $$ FROM t",
        // No backslash escapes in a string.
        "SELECT '\\'; ATTACH 'o.db' AS o; --' FROM t",
        // `#` is not a comment.
        "SELECT 1 # ; ATTACH 'o.db' AS o\n",
        // `/*` does not nest.
        "SELECT /* /* */ 1; ATTACH 'o.db' AS o; /* */",
    ]);
    // A name in brackets ends at the first `]` in SQLite, which has no way to
    // write one inside; `sqlparser` reads `]]` as one, so the guard refuses
    // it rather than rely on SQLite refusing what is left.
    rejects(
        &SqlUnsupported,
        &[
            "SELECT [a]]; ATTACH 'o.db' AS o; --] FROM t",
            "SELECT [id]]]; ATTACH 'o.db' AS o; --] FROM t",
            "SELECT [a]]b] FROM t",
        ],
    );
    accepts(&[
        // The same shapes where nothing is hidden.
        "SELECT '\\' AS a",
        "SELECT 1 /* # */",
        "SELECT \"a]]\", '--', '/*' FROM t",
        // `--` runs to the line feed alone, in SQLite and in the parser, so a
        // carriage return ends nothing, and a comment is a comment whatever
        // MySQL or MariaDB would do with `/*!` or `/*M!`.
        "SELECT 1 -- x\r; ATTACH 'o.db' AS o",
        "SELECT 1 /*! ; ATTACH 'o.db' AS o */",
        "SELECT 1 /*M! ; ATTACH 'o.db' AS o */",
        "SELECT 'ATTACH ''o.db'' AS o;' AS a",
        "SELECT \"; ATTACH 'o.db' AS o\" FROM t",
    ]);
}

#[test]
fn a_rendered_template_is_checked_like_any_query() {
    accepts(&["SELECT * FROM orders WHERE 1 = 1 AND created_at >= ? AND status IN (?, ?)"]);
    rejects(
        &SqlForbiddenFunction,
        &["SELECT * FROM orders WHERE 1 = 1 AND zeroblob(?) = ?"],
    );
}

#[test]
fn other_engines_keep_their_own_rules() {
    use crate::source::SourceKind::{MySql, Postgres};
    // `pg_sleep` and `SLEEP` mean nothing to SQLite, and are no function it
    // has, so they only fail when run. What is refused is what SQLite has.
    for kind in [MySql, Postgres] {
        assert_eq!(
            check_for("SELECT zeroblob(1)", "db_x", kind),
            Ok(()),
            "{kind:?}"
        );
    }
}
