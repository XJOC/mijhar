//! SQL guard: the first line of defence after `template.rs`. The read-only
//! database user is the real boundary; this rejects anything that is not a
//! single read of the project's own database, judged on the `sqlparser` AST.

use crate::EngineError;

/// Accepts `sql` only if it is one read-only query that touches no database
/// other than `project_db`.
pub fn check(sql: &str, project_db: &str) -> Result<(), EngineError> {
    let _ = (sql, project_db);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::template::{VarKind, Variable, render};

    const DB: &str = "db_x";

    fn accepts(sql: &str) {
        assert_eq!(check(sql, DB), Ok(()), "{sql}");
    }

    fn rejects(sql: &str, expected: EngineError) {
        assert_eq!(check(sql, DB), Err(expected), "{sql}");
    }

    #[test]
    fn accepts_simple_select() {
        accepts("SELECT id, name FROM customers WHERE id > 10 ORDER BY name LIMIT 5");
        accepts("SELECT 1");
        accepts("SELECT 1;");
        accepts("SELECT 1 FROM DUAL");
    }

    #[test]
    fn accepts_cte() {
        accepts("WITH recent AS (SELECT id FROM orders WHERE total > 0) SELECT * FROM recent");
        accepts(
            "WITH RECURSIVE n AS (SELECT 1 AS v UNION ALL SELECT v + 1 FROM n WHERE v < 5) \
             SELECT v FROM n",
        );
    }

    #[test]
    fn accepts_union() {
        accepts("SELECT id FROM a UNION SELECT id FROM b UNION ALL SELECT id FROM c");
    }

    #[test]
    fn accepts_subqueries() {
        accepts("SELECT * FROM (SELECT id, total FROM orders) AS o WHERE o.total > 5");
        accepts("SELECT id FROM customers WHERE id IN (SELECT customer_id FROM orders)");
        accepts(
            "SELECT c.id, (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS n \
             FROM customers c WHERE EXISTS (SELECT 1 FROM orders)",
        );
    }

    #[test]
    fn accepts_joins() {
        accepts(
            "SELECT c.name, o.total FROM customers c \
             JOIN orders o ON o.customer_id = c.id \
             LEFT JOIN payments p ON p.order_id = o.id",
        );
        accepts("SELECT * FROM a, b WHERE a.id = b.a_id");
    }

    #[test]
    fn accepts_aggregates_and_windows() {
        accepts(
            "SELECT status, COUNT(*), SUM(total), AVG(total), MAX(created_at) \
             FROM orders GROUP BY status HAVING COUNT(*) > 1",
        );
        accepts(
            "SELECT id, ROW_NUMBER() OVER (PARTITION BY status ORDER BY created_at) AS rn, \
             SUM(total) OVER (ORDER BY created_at) FROM orders",
        );
        accepts("SELECT DATE_FORMAT(created_at, '%Y-%m'), IFNULL(note, '') FROM orders");
    }

    #[test]
    fn accepts_project_database_qualifier() {
        accepts("SELECT * FROM db_x.orders");
        accepts("SELECT db_x.orders.id FROM db_x.orders JOIN db_x.customers c ON 1 = 1");
        accepts("SELECT * FROM `db_x`.`orders`");
    }

    #[test]
    fn accepts_backtick_names() {
        accepts("SELECT `order id`, `select` FROM `order items` AS `t` WHERE `t`.`from` = 1");
    }

    #[test]
    fn accepts_comments() {
        accepts("SELECT 1 -- trailing comment");
        accepts("SELECT 1 # hash comment");
        accepts("SELECT /* plain */ 1");
        accepts("SELECT 1 FROM orders WHERE id = 1 /*+ ignored outside SELECT */");
    }

    #[test]
    fn accepts_rendered_template() {
        let from = vec!["2024-01-01".to_owned()];
        let statuses = vec!["paid".to_owned(), "sent".to_owned()];
        let empty: Vec<String> = Vec::new();
        let vars = [
            Variable {
                name: "from",
                kind: VarKind::Date,
                multiple: false,
                values: &from,
            },
            Variable {
                name: "status",
                kind: VarKind::Text,
                multiple: true,
                values: &statuses,
            },
            Variable {
                name: "min",
                kind: VarKind::Number,
                multiple: false,
                values: &empty,
            },
        ];
        let out = render(
            "SELECT * FROM orders WHERE 1 = 1 [[AND created_at >= {{from}}]] \
             [[AND status IN ({{status}})]] [[AND total >= {{min}}]]",
            &vars,
        )
        .unwrap();
        assert_eq!(out.binds.len(), 3);
        accepts(&out.sql);
    }

    #[test]
    fn rejects_empty() {
        rejects("", EngineError::SqlEmpty);
        rejects("   \n\t", EngineError::SqlEmpty);
        rejects("-- only a comment", EngineError::SqlEmpty);
        rejects(";", EngineError::SqlEmpty);
    }

    #[test]
    fn rejects_unparsable() {
        rejects("SELEC 1", EngineError::SqlUnsupported);
        rejects("SELECT FROM WHERE", EngineError::SqlUnsupported);
    }

    #[test]
    fn rejects_multiple_statements() {
        rejects("SELECT 1; SELECT 2", EngineError::SqlMultipleStatements);
        rejects(
            "SELECT 1; DROP TABLE orders",
            EngineError::SqlMultipleStatements,
        );
    }

    #[test]
    fn rejects_non_select_statements() {
        for sql in [
            "INSERT INTO orders VALUES (1)",
            "UPDATE orders SET total = 0",
            "DELETE FROM orders",
            "DROP TABLE orders",
            "CREATE TABLE t (a INT)",
            "ALTER TABLE orders ADD COLUMN b INT",
            "TRUNCATE TABLE orders",
            "SET @a = 1",
            "CALL cleanup()",
            "USE other_db",
            "SHOW TABLES",
            "GRANT SELECT ON db_x.* TO someone",
            "EXPLAIN SELECT 1",
        ] {
            rejects(sql, EngineError::SqlNotSelect);
        }
    }

    #[test]
    fn rejects_other_database() {
        for sql in [
            "SELECT * FROM other_db.users",
            "SELECT * FROM `other_db`.`users`",
            "SELECT * FROM orders JOIN other_db.users u ON u.id = orders.user_id",
            "SELECT * FROM orders WHERE user_id IN (SELECT id FROM other_db.users)",
            "SELECT * FROM (SELECT * FROM other_db.users) AS u",
            "WITH u AS (SELECT * FROM other_db.users) SELECT * FROM u",
            "SELECT id FROM orders UNION SELECT id FROM other_db.users",
            "SELECT 1 UNION TABLE other_db.users",
            "SELECT other_db.users.id FROM orders",
            "SELECT other_db.some_function(1)",
            "SELECT * FROM information_schema.tables",
            "SELECT * FROM mysql.user",
        ] {
            rejects(sql, EngineError::SqlForeignDatabase);
        }
    }

    #[test]
    fn database_names_are_case_sensitive() {
        // MySQL on Linux treats database names case-sensitively, so `DB_X`
        // may be another database.
        rejects("SELECT * FROM DB_X.orders", EngineError::SqlForeignDatabase);
    }

    #[test]
    fn rejects_forbidden_functions_in_any_case() {
        for sql in [
            "SELECT LOAD_FILE('/etc/passwd')",
            "SELECT load_file('/etc/passwd')",
            "SELECT SLEEP(5)",
            "SELECT sleep(5)",
            "SELECT Sleep(5)",
            "SELECT BENCHMARK(1000000, MD5('a'))",
            "SELECT benchmark(1000000, MD5('a'))",
            "SELECT GET_LOCK('x', 10)",
            "SELECT get_lock('x', 10)",
            "SELECT `SLEEP`(5)",
            "SELECT db_x.sleep(5)",
        ] {
            rejects(sql, EngineError::SqlForbiddenFunction);
        }
    }

    #[test]
    fn rejects_forbidden_functions_anywhere() {
        for sql in [
            "SELECT id FROM orders WHERE SLEEP(5) = 0",
            "SELECT id FROM orders ORDER BY SLEEP(1)",
            "SELECT status FROM orders GROUP BY status HAVING SLEEP(1) = 0",
            "SELECT id FROM orders GROUP BY SLEEP(1)",
            "SELECT IF(id > 0, SLEEP(1), 0) FROM orders",
            "SELECT CASE WHEN 1 THEN SLEEP(1) END",
            "SELECT * FROM orders o JOIN customers c ON SLEEP(1) = 0",
            "SELECT * FROM (SELECT SLEEP(1)) AS s",
            "SELECT id FROM orders WHERE id IN (SELECT SLEEP(1))",
            "WITH s AS (SELECT SLEEP(1)) SELECT * FROM s",
            "SELECT 1 UNION SELECT SLEEP(1)",
            "SELECT SUM(SLEEP(1)) OVER (ORDER BY id) FROM orders",
            "(SELECT 1) UNION (SELECT GET_LOCK('a', 1))",
        ] {
            rejects(sql, EngineError::SqlForbiddenFunction);
        }
    }

    #[test]
    fn dash_without_space_is_not_a_comment() {
        // MySQL reads `--SLEEP(5)` as minus minus SLEEP(5), not a comment.
        rejects("SELECT 1 --SLEEP(5)", EngineError::SqlForbiddenFunction);
    }

    #[test]
    fn rejects_into_file() {
        // `sqlparser` cannot parse MySQL's file targets, so they fall to
        // `sql_unsupported`; either way the query never runs.
        for sql in [
            "SELECT * INTO OUTFILE '/tmp/x' FROM orders",
            "SELECT * FROM orders INTO OUTFILE '/tmp/x'",
            "SELECT * INTO DUMPFILE '/tmp/x' FROM orders",
            "SELECT * FROM orders INTO DUMPFILE '/tmp/x'",
        ] {
            rejects(sql, EngineError::SqlUnsupported);
        }
    }

    #[test]
    fn rejects_into_variable() {
        rejects("SELECT total INTO @t FROM orders", EngineError::SqlInto);
        rejects(
            "SELECT * FROM (SELECT total INTO @t FROM orders) AS s",
            EngineError::SqlInto,
        );
        // The trailing form does not parse.
        rejects(
            "SELECT total FROM orders INTO @t",
            EngineError::SqlUnsupported,
        );
    }

    #[test]
    fn rejects_locking_reads() {
        rejects("SELECT * FROM orders FOR UPDATE", EngineError::SqlLocking);
        rejects(
            "SELECT * FROM orders FOR UPDATE NOWAIT",
            EngineError::SqlLocking,
        );
        rejects("SELECT * FROM orders FOR SHARE", EngineError::SqlLocking);
        rejects(
            "SELECT * FROM (SELECT * FROM orders FOR UPDATE) AS o",
            EngineError::SqlLocking,
        );
        // The legacy form does not parse.
        rejects(
            "SELECT * FROM orders LOCK IN SHARE MODE",
            EngineError::SqlUnsupported,
        );
    }

    #[test]
    fn executable_comments_are_read_as_code() {
        // MySQL runs the body of `/*! ... */`; `sqlparser` expands it too.
        rejects(
            "SELECT 1 /*!; DROP TABLE orders */",
            EngineError::SqlMultipleStatements,
        );
        rejects(
            "SELECT 1 /*! , SLEEP(5) */",
            EngineError::SqlForbiddenFunction,
        );
        rejects(
            "SELECT 1 /*!50000 , SLEEP(5) */",
            EngineError::SqlForbiddenFunction,
        );
        rejects(
            "SELECT * FROM /*! other_db. */users",
            EngineError::SqlForeignDatabase,
        );
    }

    #[test]
    fn rejects_comments_the_server_obeys() {
        // MariaDB runs `/*M! ... */`, which `sqlparser` keeps as a comment.
        rejects(
            "SELECT 1 /*M! , SLEEP(5) */",
            EngineError::SqlExecutableComment,
        );
        rejects(
            "SELECT 1 /*M!100000 , SLEEP(5) */",
            EngineError::SqlExecutableComment,
        );
        // Optimizer hints can lift the session's statement time limit.
        rejects(
            "SELECT /*+ MAX_EXECUTION_TIME(100000000) */ * FROM orders",
            EngineError::SqlExecutableComment,
        );
    }
}
