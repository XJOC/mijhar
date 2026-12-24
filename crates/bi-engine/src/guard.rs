//! SQL guard: the first line of defence after `template.rs`. The read-only
//! database user is the real boundary; this rejects anything that is not a
//! single read of the project's own database, judged on the `sqlparser` AST.

use std::fmt::Display;
use std::ops::ControlFlow;

use sqlparser::ast::{
    Expr, Function, FunctionArg, FunctionArgExpr, FunctionArguments, Ident, InTarget, ObjectName,
    ObjectNamePart, OrderByExpr, OrderBySort, Query, Select, SetExpr, Statement, TableFactor,
    Value, Visit, Visitor,
};
use sqlparser::dialect::Dialect;
use sqlparser::parser::{Parser, ParserError};
use sqlparser::tokenizer::{Token, TokenWithSpan, Tokenizer};

use crate::EngineError;
use crate::source::SourceKind;
use crate::{mysql, postgres, sqlite};

mod lexical;
mod linked;
mod nesting;
mod schema;

pub use linked::{LinkedFilters, linked_filters};

/// `sqlparser` needs up to a thousand times a text's length in memory for a
/// moment: 1.9 GB for the 2 MB a request may carry, and 125 MB for this.
const MAX_BYTES: usize = 128 * 1024;

fn dialect(kind: SourceKind) -> &'static dyn Dialect {
    match kind {
        SourceKind::MySql => &mysql::dialect::DIALECT,
        SourceKind::Postgres => &postgres::dialect::DIALECT,
        SourceKind::Sqlite => &sqlite::dialect::DIALECT,
    }
}

/// `check_for` for MySQL, which is what the Metabase import reads.
pub fn check(sql: &str, project_db: &str) -> Result<(), EngineError> {
    check_for(sql, project_db, SourceKind::MySql)
}

/// Accepts `sql` only if it is one read-only query that touches no database
/// (MySQL), schema (PostgreSQL) or attached file (SQLite) other than
/// `project_db`, which is the project's `db_name`.
pub fn check_for(sql: &str, project_db: &str, kind: SourceKind) -> Result<(), EngineError> {
    guarded_statement(sql, project_db, kind).map(drop)
}

fn guarded_statement(
    sql: &str,
    project_db: &str,
    kind: SourceKind,
) -> Result<Statement, EngineError> {
    if sql.len() > MAX_BYTES {
        return Err(EngineError::SqlTooLong);
    }
    lexical::check(sql, kind)?;
    // One tokenizer pass serves the checks on tokens and the parser.
    let mut tokens = Tokenizer::new(dialect(kind), sql)
        .tokenize_with_location()
        .map_err(unsupported)?;
    if kind == SourceKind::Postgres && tokens.iter().any(names_catalog_type) {
        return Err(EngineError::SqlForbiddenFunction);
    }
    if kind == SourceKind::Sqlite && tokens.iter().any(is_split_bracket_name) {
        return Err(EngineError::SqlUnsupported);
    }
    nesting::avoid_copies(&mut tokens, kind);
    let mut parser = Parser::new(dialect(kind))
        .with_recursion_limit(nesting::levels(&tokens)?)
        .with_tokens_with_locations(tokens);
    let mut statements = parser
        .parse_statements()
        .map_err(|error| match error {
            ParserError::RecursionLimitExceeded => EngineError::SqlTooLong,
            error => unsupported(error),
        })?
        .into_iter();
    // The parser takes `END` for the end of a block and leaves the rest unread.
    // To a database it is a name, and all that follows it runs.
    if parser.peek_token_ref().token != Token::EOF {
        return Err(unsupported("text after the end of a query"));
    }
    let statement = statements.next().ok_or(EngineError::SqlEmpty)?;
    if statements.next().is_some() {
        return Err(EngineError::SqlMultipleStatements);
    }
    match statement.visit(&mut Guard { project_db, kind }) {
        ControlFlow::Break(error) => Err(error),
        ControlFlow::Continue(()) => Ok(statement),
    }
}

fn unsupported(error: impl Display) -> EngineError {
    // The parser's message names the token it stopped at, never bind values:
    // the guard sees SQL after `template.rs` replaced them with markers.
    tracing::warn!(%error, "sql guard could not parse a query");
    EngineError::SqlUnsupported
}

/// A word is judged wherever it stands: `x::regclass`, `CAST(x AS regclass)`,
/// `regclass 'x'` and a column definition all name the type.
fn names_catalog_type(token: &TokenWithSpan) -> bool {
    matches!(&token.token, Token::Word(word) if postgres::dialect::is_catalog_type(&word.value))
}

/// `[a]]b]` is one name to `sqlparser`, which doubles a closing bracket as it
/// does a quote, and `[a]` followed by a stray `]` to SQLite, which has no such
/// escape and refuses the query. Both end in a refusal today; a name with a
/// bracket in it is refused here so that no later reading of it can differ.
fn is_split_bracket_name(token: &TokenWithSpan) -> bool {
    matches!(&token.token, Token::Word(word)
        if word.quote_style == Some('[') && word.value.contains(']'))
}

/// Walks the whole AST, so a rule holds in every clause, subquery, CTE and
/// `UNION` branch without listing them.
struct Guard<'a> {
    project_db: &'a str,
    kind: SourceKind,
}

impl Visitor for Guard<'_> {
    type Break = EngineError;

    fn pre_visit_statement(&mut self, statement: &Statement) -> ControlFlow<EngineError> {
        // Also reached for statements nested in a query body (`SetExpr::Insert`).
        match statement {
            Statement::Query(_) => ControlFlow::Continue(()),
            _ => ControlFlow::Break(EngineError::SqlNotSelect),
        }
    }

    fn pre_visit_query(&mut self, query: &Query) -> ControlFlow<EngineError> {
        if !query.locks.is_empty() {
            return ControlFlow::Break(EngineError::SqlLocking);
        }
        self.check_set_expr(&query.body)
    }

    fn pre_visit_select(&mut self, select: &Select) -> ControlFlow<EngineError> {
        if select.into.is_some() {
            return ControlFlow::Break(EngineError::SqlInto);
        }
        // Hints such as `MAX_EXECUTION_TIME` override the session's limits.
        if !select.optimizer_hints.is_empty() {
            return ControlFlow::Break(EngineError::SqlExecutableComment);
        }
        // `LATERAL VIEW` is Hive's, and the walk passes the name in it by.
        if !select.lateral_views.is_empty() {
            return ControlFlow::Break(EngineError::SqlUnsupported);
        }
        ControlFlow::Continue(())
    }

    fn pre_visit_relation(&mut self, relation: &ObjectName) -> ControlFlow<EngineError> {
        let name = self.check_qualified(relation)?;
        // SQLite's own tables are `main.sqlite_master` as much as `sqlite_master`.
        if self.kind == SourceKind::Sqlite && sqlite::dialect::is_system_relation(&name.value) {
            return ControlFlow::Break(EngineError::SqlForeignDatabase);
        }
        match relation.0.len() {
            1 => self.check_unqualified(name),
            _ => ControlFlow::Continue(()),
        }
    }

    fn pre_visit_table_factor(&mut self, factor: &TableFactor) -> ControlFlow<EngineError> {
        self.check_column_types(factor)?;
        match (self.kind, factor) {
            // `LATERAL` is a name to MariaDB and SQLite: `FROM LATERAL JOIN (t1)`
            // reads `t1` there, and the parser takes it for a call. No function
            // of MySQL makes a table, and SQLite has no `LATERAL` of its own.
            (
                SourceKind::MySql,
                TableFactor::Table { args: Some(_), .. } | TableFactor::Function { .. },
            )
            | (
                SourceKind::Sqlite,
                TableFactor::Derived { lateral: true, .. }
                | TableFactor::Function { lateral: true, .. },
            ) => ControlFlow::Break(EngineError::SqlUnsupported),
            // `FROM pg_ls_dir('/')` is a relation with arguments, not an `Expr`.
            (
                _,
                TableFactor::Table {
                    name,
                    args: Some(_),
                    ..
                }
                | TableFactor::Function { name, .. },
            ) => self.check_function(name),
            _ => ControlFlow::Continue(()),
        }
    }

    fn pre_visit_expr(&mut self, expr: &Expr) -> ControlFlow<EngineError> {
        match expr {
            Expr::Function(function) if self.reads_time_zone(function) => ControlFlow::Continue(()),
            Expr::Function(function) => {
                self.check_returned_type(function)?;
                self.check_function(&function.name)
            }
            // SQLite reads the table that `x IN f(1)` makes.
            Expr::In {
                target:
                    InTarget::Table {
                        name,
                        args: Some(_),
                    },
                ..
            } => self.check_function(name),
            // `current_user` and its like need no parentheses.
            Expr::Identifier(name) => self.check_keyword(name),
            Expr::Cast { data_type, .. } => self.check_type(data_type),
            Expr::TypedString(typed) => self.check_type(&typed.data_type),
            Expr::Collate { collation, .. } => self.check_schema_of(collation),
            Expr::BinaryOp { op, .. } => self.check_operator(op),
            // `db.table.column`; two parts are `table.column`.
            Expr::CompoundIdentifier(parts) => match parts.as_slice() {
                [_] | [_, _] => ControlFlow::Continue(()),
                [db, _, _] => self.check_database(db),
                _ => ControlFlow::Break(EngineError::SqlForeignDatabase),
            },
            _ => ControlFlow::Continue(()),
        }
    }

    fn pre_visit_order_by_expr(&mut self, order: &OrderByExpr) -> ControlFlow<EngineError> {
        match &order.options.sort {
            Some(OrderBySort::Using(operator)) => self.check_schema_of(operator),
            _ => ControlFlow::Continue(()),
        }
    }
}

impl Guard<'_> {
    fn check_function(&self, name: &ObjectName) -> ControlFlow<EngineError> {
        // The last part is judged before the schema, so `pg_catalog.pg_sleep`
        // is a forbidden function and not only a foreign schema.
        let last = name.0.last().and_then(ObjectNamePart::as_ident);
        if let Some(last) = last {
            let forbidden = match self.kind {
                SourceKind::MySql => mysql::dialect::is_forbidden_function(&last.value),
                SourceKind::Postgres => postgres::dialect::is_forbidden_function(&last.value),
                SourceKind::Sqlite => sqlite::dialect::is_forbidden_function(&last.value),
            };
            if forbidden {
                return ControlFlow::Break(EngineError::SqlForbiddenFunction);
            }
        }
        self.check_qualified(name)?;
        ControlFlow::Continue(())
    }

    /// `current_setting('TimeZone')`, the one setting a report converts
    /// times with.
    fn reads_time_zone(&self, function: &Function) -> bool {
        let FunctionArguments::List(list) = &function.args else {
            return false;
        };
        let [FunctionArg::Unnamed(FunctionArgExpr::Expr(Expr::Value(argument)))] =
            list.args.as_slice()
        else {
            return false;
        };
        let [name] = function.name.0.as_slice() else {
            return false;
        };
        self.kind == SourceKind::Postgres
            && name
                .as_ident()
                .is_some_and(|name| name.value.eq_ignore_ascii_case("current_setting"))
            && matches!(&argument.value, Value::SingleQuotedString(setting)
                if setting.eq_ignore_ascii_case("timezone"))
    }

    /// A relation named without a schema: PostgreSQL searches its catalog
    /// first, and a keyword there is a call.
    fn check_unqualified(&self, name: &Ident) -> ControlFlow<EngineError> {
        if self.kind == SourceKind::Postgres && postgres::dialect::is_system_relation(&name.value) {
            return ControlFlow::Break(EngineError::SqlForeignDatabase);
        }
        self.check_keyword(name)
    }

    /// A quoted name is a column or a table; the bare word is the keyword.
    fn check_keyword(&self, name: &Ident) -> ControlFlow<EngineError> {
        let keyword = match self.kind {
            SourceKind::MySql => mysql::dialect::is_session_name(&name.value),
            SourceKind::Postgres => postgres::dialect::is_session_name(&name.value),
            // SQLite has no keyword that tells who the connection is.
            SourceKind::Sqlite => false,
        };
        if keyword && name.quote_style.is_none() {
            return ControlFlow::Break(EngineError::SqlForbiddenFunction);
        }
        ControlFlow::Continue(())
    }

    /// Accepts `name` or `db.name` with the project database, and returns the
    /// last part so callers can inspect the bare name.
    fn check_qualified<'n>(&self, name: &'n ObjectName) -> ControlFlow<EngineError, &'n Ident> {
        let parts: Vec<&Ident> = match name.0.iter().map(ObjectNamePart::as_ident).collect() {
            Some(parts) => parts,
            None => return ControlFlow::Break(EngineError::SqlUnsupported),
        };
        match parts.as_slice() {
            [name] => ControlFlow::Continue(name),
            [db, name] => {
                self.check_database(db)?;
                ControlFlow::Continue(name)
            }
            _ => ControlFlow::Break(EngineError::SqlForeignDatabase),
        }
    }

    /// MySQL on Linux treats database names case-sensitively, so the match is
    /// exact. PostgreSQL folds an unquoted schema name to lower case first, and
    /// SQLite ignores the case of ASCII letters.
    fn check_database(&self, db: &Ident) -> ControlFlow<EngineError> {
        let same = match self.kind {
            SourceKind::MySql => db.value == self.project_db,
            SourceKind::Postgres => postgres::dialect::folded(db) == self.project_db,
            SourceKind::Sqlite => sqlite::dialect::is_project_schema(&db.value, self.project_db),
        };
        if same {
            ControlFlow::Continue(())
        } else {
            ControlFlow::Break(EngineError::SqlForeignDatabase)
        }
    }

    /// `TABLE db.t` keeps its names outside `ObjectName`, so the relation
    /// hook never sees them.
    fn check_set_expr(&self, body: &SetExpr) -> ControlFlow<EngineError> {
        match body {
            SetExpr::SetOperation { left, right, .. } => {
                self.check_set_expr(left)?;
                self.check_set_expr(right)
            }
            SetExpr::Table(table) => match (&table.schema_name, &table.table_name) {
                (Some(db), _) => self.check_database(db),
                (None, Some(name)) => self.check_unqualified(name),
                (None, None) => ControlFlow::Continue(()),
            },
            _ => ControlFlow::Continue(()),
        }
    }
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
    fn rejects_deep_nesting_without_overflow() {
        let sql = format!("SELECT {}1{}", "(".repeat(5000), ")".repeat(5000));
        rejects(&sql, EngineError::SqlTooLong);
    }

    #[test]
    fn rejects_a_text_longer_than_the_limit() {
        let longest = format!("SELECT 1{}", " ".repeat(MAX_BYTES - "SELECT 1".len()));
        accepts(&longest);
        rejects(&format!("{longest} "), EngineError::SqlTooLong);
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
    fn a_comment_mysql_may_run_is_refused_whatever_is_in_it() {
        for sql in [
            "SELECT 1 /*!; DROP TABLE orders */",
            "SELECT 1 /*! , SLEEP(5) */",
            "SELECT 1 /*!50000 , SLEEP(5) */",
            "SELECT * FROM /*! other_db. */users",
        ] {
            rejects(sql, EngineError::SqlExecutableComment);
        }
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

    mod postgres {
        use super::*;

        const SCHEMA: &str = "sales";

        fn accepts(sql: &str) {
            assert_eq!(
                check_for(sql, SCHEMA, SourceKind::Postgres),
                Ok(()),
                "{sql}"
            );
        }

        fn rejects(sql: &str, expected: EngineError) {
            assert_eq!(
                check_for(sql, SCHEMA, SourceKind::Postgres),
                Err(expected),
                "{sql}"
            );
        }

        #[test]
        fn accepts_ordinary_reads() {
            accepts("SELECT id, name FROM customers WHERE id > $1 ORDER BY name LIMIT $2");
            accepts("SELECT 1;");
            accepts("WITH r AS (SELECT id FROM orders) SELECT * FROM r");
            accepts("SELECT id FROM a UNION ALL SELECT id FROM b");
            accepts(
                "SELECT id, ROW_NUMBER() OVER (PARTITION BY s ORDER BY t) FROM orders \
                 WHERE note ILIKE '%x%' AND tags @> ARRAY['a'] AND j ->> 'k' = 'v'",
            );
            accepts("SELECT date_trunc('month', created_at), created_at::date FROM orders");
            accepts("SELECT count(*) FILTER (WHERE paid) FROM orders");
            accepts("SELECT * FROM generate_series(1, 10) AS g(n)");
            accepts("SELECT pg_typeof(1), pg_size_pretty(1024)");
            accepts("SELECT * FROM orders -- comment\n");
            accepts("SELECT j #> '{a}' FROM orders");
        }

        #[test]
        fn accepts_the_project_schema_only() {
            accepts("SELECT * FROM sales.orders");
            accepts("SELECT sales.orders.id FROM sales.orders");
            accepts("SELECT * FROM \"sales\".\"orders\"");
            accepts("SELECT * FROM SALES.orders");
            rejects(
                "SELECT * FROM \"SALES\".orders",
                EngineError::SqlForeignDatabase,
            );
            rejects(
                "SELECT * FROM other.orders",
                EngineError::SqlForeignDatabase,
            );
            rejects(
                "SELECT * FROM information_schema.tables",
                EngineError::SqlForeignDatabase,
            );
            rejects(
                "SELECT * FROM pg_catalog.pg_class",
                EngineError::SqlForeignDatabase,
            );
            rejects(
                "SELECT * FROM db.sales.orders",
                EngineError::SqlForeignDatabase,
            );
            rejects(
                "SELECT other.orders.id FROM sales.orders",
                EngineError::SqlForeignDatabase,
            );
            rejects(
                "SELECT * FROM orders WHERE id IN (SELECT id FROM other.t)",
                EngineError::SqlForeignDatabase,
            );
        }

        #[test]
        fn a_schema_with_capitals_must_be_quoted() {
            let check = |sql| check_for(sql, "Sales", SourceKind::Postgres);
            assert_eq!(check("SELECT * FROM \"Sales\".orders"), Ok(()));
            assert_eq!(
                check("SELECT * FROM Sales.orders"),
                Err(EngineError::SqlForeignDatabase)
            );
        }

        #[test]
        fn the_system_catalogs_are_another_schema() {
            for sql in [
                "SELECT * FROM pg_user",
                "SELECT * FROM pg_tables",
                "SELECT * FROM PG_CLASS",
                "SELECT * FROM \"pg_shadow\"",
                "SELECT * FROM orders o JOIN pg_roles r ON true",
            ] {
                rejects(sql, EngineError::SqlForeignDatabase);
            }
        }

        #[test]
        fn rejects_anything_but_one_select() {
            rejects("SELECT 1; SELECT 2", EngineError::SqlMultipleStatements);
            rejects("DELETE FROM orders", EngineError::SqlNotSelect);
            rejects("INSERT INTO orders VALUES (1)", EngineError::SqlNotSelect);
            rejects(
                "SET default_transaction_read_only = off",
                EngineError::SqlNotSelect,
            );
            rejects("COPY orders TO '/tmp/x'", EngineError::SqlNotSelect);
            rejects("DO $$ BEGIN PERFORM 1; END $$", EngineError::SqlUnsupported);
            rejects("EXPLAIN ANALYZE SELECT 1", EngineError::SqlNotSelect);
            rejects("", EngineError::SqlEmpty);
            rejects(
                "WITH d AS (DELETE FROM orders RETURNING id) SELECT * FROM d",
                EngineError::SqlNotSelect,
            );
            rejects("SELECT * INTO copy FROM orders", EngineError::SqlInto);
            rejects("SELECT * FROM orders FOR UPDATE", EngineError::SqlLocking);
            rejects(
                "SELECT * FROM orders FOR SHARE SKIP LOCKED",
                EngineError::SqlLocking,
            );
        }

        #[test]
        fn rejects_dangerous_functions_in_any_case_and_place() {
            for sql in [
                "SELECT pg_sleep(10)",
                "SELECT PG_SLEEP(10)",
                "SELECT \"pg_sleep\"(10)",
                "SELECT pg_sleep_for('5 minutes')",
                "SELECT pg_read_file('/etc/passwd')",
                "SELECT pg_read_binary_file('/etc/passwd')",
                "SELECT pg_ls_dir('/')",
                "SELECT pg_ls_logdir()",
                "SELECT pg_stat_file('/etc/passwd')",
                "SELECT lo_import('/etc/passwd')",
                "SELECT lo_get(1)",
                "SELECT dblink('host=x', 'select 1')",
                "SELECT dblink_connect('x')",
                "SELECT set_config('default_transaction_read_only', 'off', false)",
                "SELECT pg_advisory_lock(1)",
                "SELECT pg_terminate_backend(1)",
                "SELECT query_to_xml('select * from other.t', true, true, '')",
                "SELECT * FROM pg_ls_dir('/')",
                "SELECT * FROM pg_sleep(5)",
                "SELECT * FROM orders WHERE id = (SELECT pg_sleep(1)::text::int)",
                "SELECT sales.pg_sleep(1)",
                "SELECT pg_catalog.pg_sleep(1)",
            ] {
                rejects(sql, EngineError::SqlForbiddenFunction);
            }
        }

        #[test]
        fn rejects_functions_that_read_a_table_by_name_or_run_sql_text() {
            let names = [
                "table_to_xml",
                "table_to_xmlschema",
                "table_to_xml_and_xmlschema",
                "schema_to_xml",
                "schema_to_xmlschema",
                "schema_to_xml_and_xmlschema",
                "database_to_xml",
                "database_to_xmlschema",
                "database_to_xml_and_xmlschema",
                "query_to_xml",
                "query_to_xmlschema",
                "query_to_xml_and_xmlschema",
                "cursor_to_xml",
                "cursor_to_xmlschema",
                "ts_stat",
                "ts_rewrite",
                // Contrib functions with the same two shapes.
                "crosstab",
                "crosstab3",
                "connectby",
                "get_raw_page",
                "heap_page_items",
            ];
            for name in names {
                let upper = name.to_uppercase();
                for sql in [
                    format!("SELECT {name}('other.t', true, true, '')"),
                    format!("SELECT pg_catalog.{name}('other.t', true, true, '')"),
                    format!("SELECT {upper}('other.t', true, true, '')"),
                    format!("SELECT \"{name}\"('other.t', true, true, '')"),
                    format!("SELECT * FROM {name}('other.t')"),
                    format!("SELECT * FROM pg_catalog.{name}('other.t')"),
                    format!("SELECT * FROM {upper}('other.t') AS x"),
                ] {
                    rejects(&sql, EngineError::SqlForbiddenFunction);
                }
            }
        }

        #[test]
        fn accepts_xml_and_text_search_functions_that_only_read_their_arguments() {
            // `xmlelement(name x, ...)` is not parsed by sqlparser and stays
            // `SqlUnsupported`, as before; these are the ones it does parse.
            accepts("SELECT xmlforest(id, name) FROM orders");
            accepts("SELECT xmlconcat(xmlcomment(note), xmlcomment(note)) FROM orders");
            accepts("SELECT to_tsvector('english', note) FROM orders");
            accepts("SELECT ts_rank(to_tsvector(note), to_tsquery('a')) FROM orders");
            accepts("SELECT * FROM sales.orders WHERE to_tsvector(note) @@ to_tsquery('a')");
        }

        #[test]
        fn names_in_double_quotes_are_names_not_text() {
            accepts("SELECT \"order id\", \"select\" FROM \"order items\" AS \"t\"");
            // A quoted word is a column, never a function.
            accepts("SELECT \"pg_sleep\" FROM orders");
        }

        #[test]
        fn dollar_quoted_and_escape_strings_are_text() {
            accepts("SELECT $$; DROP TABLE orders; --$$");
            accepts("SELECT $tag$ pg_sleep(1) ; $$ $tag$");
            accepts("SELECT E'it\\'s; DROP TABLE x'");
            accepts("SELECT E'\\n' || 'a'");
            // Without the E prefix the backslash is a character, so the quote
            // closes the string and the rest is a second statement.
            rejects(
                "SELECT 'it\\'; DROP TABLE x; --'",
                EngineError::SqlMultipleStatements,
            );
        }

        #[test]
        fn block_comments_nest_and_hide_nothing() {
            accepts("SELECT /* a /* b */ c */ 1");
            // The server reads all of this as one comment, so it is one here.
            accepts("SELECT /* a /* b */ , pg_sleep(1) */ 1");
            // Once both are closed the rest is code again.
            rejects(
                "SELECT /* a /* b */ */ pg_sleep(1)",
                EngineError::SqlForbiddenFunction,
            );
            // MariaDB's executable comment is only a comment here.
            accepts("SELECT 1 /*M! , SLEEP(5) */");
        }

        #[test]
        fn accepts_a_rendered_template() {
            use crate::template::{VarKind, Variable, render_for};
            let from = vec!["2024-01-01".to_owned()];
            let ids = vec!["1".to_owned(), "2".to_owned()];
            let vars = [
                Variable {
                    name: "from",
                    kind: VarKind::Date,
                    multiple: false,
                    values: &from,
                },
                Variable {
                    name: "ids",
                    kind: VarKind::Number,
                    multiple: true,
                    values: &ids,
                },
            ];
            let out = render_for(
                "SELECT * FROM orders WHERE d >= {{from}} AND id IN ({{ids}})",
                &vars,
                SourceKind::Postgres,
            )
            .unwrap();
            assert_eq!(
                out.sql,
                "SELECT * FROM orders WHERE d >= $1 AND id IN ($2, $3)"
            );
            accepts(&out.sql);
        }
    }
}

#[cfg(test)]
mod boundary_tests;
#[cfg(test)]
mod linked_tests;
#[cfg(test)]
mod sqlite_tests;
