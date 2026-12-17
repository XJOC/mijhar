//! The table explorer: the project's catalog, and the browse and export
//! queries built from it. A table or column name from the user reaches SQL
//! only after it matches the catalog exactly; values are always bound.

use std::sync::Arc;
use std::time::{Duration, Instant};

use crate::EngineError;
use crate::dialect::{marker, quote};
use crate::executor::{self, Execution, Fetched, Format, Sink};
use crate::limits::QueryLimiter;
use crate::source::{ProjectSource, SourceKind, Sources};
use crate::template::{BindValue, Rendered};

pub mod selected;

#[cfg(test)]
mod selected_tests;

/// The project's tables and views, sorted by name.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Catalog {
    pub tables: Vec<Table>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Table {
    pub name: String,
    /// Views are browsed like tables.
    pub view: bool,
    /// The server's estimate; `None` for views.
    pub approx_rows: Option<u64>,
    /// In the table's own order.
    pub columns: Vec<Column>,
    /// Foreign keys from this table to tables of the same database.
    pub relations: Vec<Relation>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Column {
    pub name: String,
    /// The server's type name without its size, such as `varchar`.
    pub data_type: String,
    pub nullable: bool,
    pub primary_key: bool,
}

/// `column` holds values of `ref_table.ref_column`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Relation {
    pub column: String,
    pub ref_table: String,
    pub ref_column: String,
}

impl Catalog {
    pub(crate) fn new(mut tables: Vec<Table>) -> Self {
        tables.sort_by(|a, b| a.name.cmp(&b.name));
        Self { tables }
    }

    /// Exact, case-sensitive match: the only way a user's table name gets in.
    pub fn table(&self, name: &str) -> Option<&Table> {
        let i = self.position(name)?;
        self.tables.get(i)
    }

    pub(crate) fn table_mut(&mut self, name: &str) -> Option<&mut Table> {
        let i = self.position(name)?;
        self.tables.get_mut(i)
    }

    fn position(&self, name: &str) -> Option<usize> {
        self.tables
            .binary_search_by(|table| table.name.as_str().cmp(name))
            .ok()
    }
}

/// The project's catalog, read again at most once a minute.
pub async fn schema(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
) -> Result<Arc<Catalog>, EngineError> {
    let _slot = limiter.acquire().await?;
    sources.catalog(project, executor::deadline(project)).await
}

/// `schema` for a caller that can do without the catalog, such as search: it
/// waits `wait` at most, or the project's own timeout when that is shorter.
/// `None` when such a read failed under a minute ago: then none is tried and
/// no slot is taken.
pub async fn schema_unless_down(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    wait: Duration,
) -> Result<Option<Arc<Catalog>>, EngineError> {
    schema_unless_down_checked(sources, limiter, project, wait, std::future::ready(Ok(()))).await
}

/// Poll the caller's check only after acquiring a slot, before even a cached read.
pub async fn schema_unless_down_checked<E: From<EngineError>>(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    wait: Duration,
    check: impl Future<Output = Result<(), E>>,
) -> Result<Option<Arc<Catalog>>, E> {
    if sources.failed_lately(project.id) {
        return Ok(None);
    }
    let _slot = limiter.acquire().await?;
    check.await?;
    // A read may have failed while this one waited for its slot.
    if sources.failed_lately(project.id) {
        return Ok(None);
    }
    let deadline = tokio::time::Instant::now() + project.query_timeout.min(wait);
    let catalog = sources.catalog_noting_failure(project, deadline).await?;
    Ok(Some(catalog))
}

/// One page of a table, as JSON.
#[derive(Debug)]
pub struct Page {
    pub execution: Execution,
    /// Another page follows. False when the page was cut by `max_rows` or
    /// `max_bytes` first, since the read stopped before it could tell.
    pub has_next: bool,
}

/// One page of the table, through the same concurrency slot, limits and
/// timeout as any query.
pub async fn browse(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &TableQuery<'_>,
    page: PageRequest,
) -> Page {
    let started = Instant::now();
    let build = |catalog: &Catalog| page_sql(catalog, query, page, project.kind);
    let result = run(
        sources,
        limiter,
        project,
        build,
        Format::Json,
        Some(page.size),
    )
    .await;
    let has_next = result.as_ref().is_ok_and(|fetched| fetched.has_next);
    Page {
        execution: executor::finish(project, started, result.map(|f| f.output)),
        has_next,
    }
}

/// The whole table as CSV with the same sort, search and filter as a page,
/// cut at the project's `max_rows` and `max_bytes`.
pub async fn export(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &TableQuery<'_>,
) -> Execution {
    let started = Instant::now();
    let build =
        |catalog: &Catalog| export_sql(catalog, query, project.limits.max_rows, project.kind);
    let result = run(sources, limiter, project, build, Format::Csv, None).await;
    executor::finish(project, started, result.map(|f| f.output))
}

async fn run(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    build: impl FnOnce(&Catalog) -> Result<Rendered, EngineError>,
    format: Format,
    page_rows: Option<u64>,
) -> Result<Fetched, EngineError> {
    let _slot = limiter.acquire().await?;
    let deadline = executor::deadline(project);
    let rendered = build(&*sources.catalog(project, deadline).await?)?;
    let pool = sources.pool(project)?;
    pool.read(
        &rendered,
        project.limits,
        Sink::Buffer(format),
        page_rows,
        deadline,
    )
    .await
}

/// Largest page the explorer serves.
pub const MAX_PAGE_SIZE: u64 = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SortDirection {
    Asc,
    Desc,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Sort<'a> {
    pub column: &'a str,
    pub direction: SortDirection,
}

/// Rows whose `column` holds `text` anywhere, matched literally. An empty
/// `text` means no search.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Search<'a> {
    pub column: &'a str,
    pub text: &'a str,
}

/// Rows whose `column` equals `value` exactly: a jump along a relation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Filter<'a> {
    pub column: &'a str,
    pub value: &'a str,
}

/// What to show of one table, the same for a page and for an export.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TableQuery<'a> {
    pub table: &'a str,
    pub sort: Option<Sort<'a>>,
    pub search: Option<Search<'a>>,
    pub filter: Option<Filter<'a>>,
}

/// `number` starts at 1; `size` is at most `MAX_PAGE_SIZE`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PageRequest {
    pub number: u64,
    pub size: u64,
}

/// The query for one page. It asks for one row more than the page holds:
/// that row only says whether another page exists.
pub(crate) fn page_sql(
    catalog: &Catalog,
    query: &TableQuery<'_>,
    page: PageRequest,
    kind: SourceKind,
) -> Result<Rendered, EngineError> {
    let (limit, offset) = page_bounds(page)?;
    build(catalog, query, limit, Some(offset), kind)
}

fn page_bounds(page: PageRequest) -> Result<(u64, i64), EngineError> {
    if page.number == 0 || page.size == 0 || page.size > MAX_PAGE_SIZE {
        return Err(EngineError::ExplorerInvalidPage);
    }
    let offset = (page.number - 1)
        .checked_mul(page.size)
        .ok_or(EngineError::ExplorerInvalidPage)?;
    let offset = i64::try_from(offset).map_err(|_| EngineError::ExplorerInvalidPage)?;
    Ok((page.size + 1, offset))
}

/// The query for an export. One row past `max_rows` lets the read mark the
/// export truncated, and the server stops right after it.
pub(crate) fn export_sql(
    catalog: &Catalog,
    query: &TableQuery<'_>,
    max_rows: u64,
    kind: SourceKind,
) -> Result<Rendered, EngineError> {
    build(catalog, query, max_rows.saturating_add(1), None, kind)
}

fn build(
    catalog: &Catalog,
    query: &TableQuery<'_>,
    limit: u64,
    offset: Option<i64>,
    kind: SourceKind,
) -> Result<Rendered, EngineError> {
    let table = catalog
        .table(query.table)
        .ok_or(EngineError::ExplorerUnknownTable)?;
    let sql = format!("SELECT * FROM {}", quote(&table.name, kind));
    complete(sql, table, query, limit, offset, kind)
}

fn complete(
    mut sql: String,
    table: &Table,
    query: &TableQuery<'_>,
    limit: u64,
    offset: Option<i64>,
    kind: SourceKind,
) -> Result<Rendered, EngineError> {
    let mut binds = Vec::new();
    let mut keyword = " WHERE ";
    if let Some(search) = query.search.filter(|search| !search.text.is_empty()) {
        let column = column(table, search.column)?;
        // `!` and not the default `\`, whose meaning depends on the server's
        // settings. MySQL compares case-insensitively by collation; PostgreSQL
        // needs `ILIKE`, and a cast, since `LIKE` takes only text. SQLite's
        // `LIKE` ignores the case of ASCII letters and turns a number into
        // text itself.
        let target = match kind {
            SourceKind::MySql | SourceKind::Sqlite => quote(&column.name, kind),
            SourceKind::Postgres => format!("CAST({} AS text)", quote(&column.name, kind)),
        };
        let operator = match kind {
            SourceKind::MySql | SourceKind::Sqlite => "LIKE",
            SourceKind::Postgres => "ILIKE",
        };
        let marker = marker(kind, binds.len());
        sql.push_str(&format!("{keyword}{target} {operator} {marker} ESCAPE '!'"));
        binds.push(BindValue::Text(format!("%{}%", escape_like(search.text))));
        keyword = " AND ";
    }
    if let Some(filter) = query.filter {
        let column = column(table, filter.column)?;
        let name = quote(&column.name, kind);
        let marker = marker(kind, binds.len());
        match kind {
            // SQLite gives the bound text the column's own affinity, so a number
            // column compares it as the number.
            SourceKind::MySql | SourceKind::Sqlite => {
                sql.push_str(&format!("{keyword}{name} = {marker}"));
            }
            // A text value does not compare with a number or a date column
            // in PostgreSQL, so the bound text is cast to the column's own
            // type, which the server's catalog spelled. The column stays bare
            // on its side, so an index on it still serves the lookup.
            SourceKind::Postgres => sql.push_str(&format!(
                "{keyword}{name} = CAST({marker} AS {})",
                column.data_type
            )),
        }
        binds.push(BindValue::Text(filter.value.to_owned()));
    }
    order_by(&mut sql, table, query.sort, kind)?;
    sql.push_str(&format!(" LIMIT {}", marker(kind, binds.len())));
    binds.push(BindValue::Int(i64::try_from(limit).unwrap_or(i64::MAX)));
    if let Some(offset) = offset {
        sql.push_str(&format!(" OFFSET {}", marker(kind, binds.len())));
        binds.push(BindValue::Int(offset));
    }
    Ok(Rendered { sql, binds })
}

/// The user's column first, then the primary key, so rows with equal values
/// keep their place and no row moves between pages. A table without a
/// primary key and without a sort has no fixed order.
fn order_by(
    sql: &mut String,
    table: &Table,
    sort: Option<Sort<'_>>,
    kind: SourceKind,
) -> Result<(), EngineError> {
    let mut separator = " ORDER BY ";
    let mut sorted = None;
    if let Some(sort) = sort {
        let column = column(table, sort.column)?;
        let direction = match sort.direction {
            SortDirection::Asc => "ASC",
            SortDirection::Desc => "DESC",
        };
        sql.push_str(&format!(
            "{separator}{} {direction}",
            quote(&column.name, kind)
        ));
        separator = ", ";
        sorted = Some(column.name.as_str());
    }
    for key in table.columns.iter().filter(|column| column.primary_key) {
        if sorted != Some(key.name.as_str()) {
            sql.push_str(&format!("{separator}{} ASC", quote(&key.name, kind)));
            separator = ", ";
        }
    }
    Ok(())
}

/// Exact, case-sensitive match against the catalog.
fn column<'t>(table: &'t Table, name: &str) -> Result<&'t Column, EngineError> {
    table
        .columns
        .iter()
        .find(|column| column.name == name)
        .ok_or(EngineError::ExplorerUnknownColumn)
}

/// Makes `%`, `_` and the escape character itself match literally.
fn escape_like(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for ch in text.chars() {
        if matches!(ch, '!' | '%' | '_') {
            escaped.push('!');
        }
        escaped.push(ch);
    }
    escaped
}

#[cfg(test)]
mod tests {
    use super::*;

    fn column(name: &str, primary_key: bool) -> Column {
        Column {
            name: name.to_owned(),
            data_type: "int".to_owned(),
            nullable: !primary_key,
            primary_key,
        }
    }

    fn table(name: &str, columns: Vec<Column>) -> Table {
        Table {
            name: name.to_owned(),
            view: false,
            approx_rows: Some(0),
            columns,
            relations: Vec::new(),
        }
    }

    fn catalog() -> Catalog {
        Catalog::new(vec![
            table(
                "orders",
                vec![
                    column("id", true),
                    column("customer_id", false),
                    column("note", false),
                ],
            ),
            table("odd`name", vec![column("odd`col", true)]),
            table(
                "lines",
                vec![column("order_id", true), column("line", true)],
            ),
            table("log", vec![column("message", false)]),
        ])
    }

    fn query(table: &str) -> TableQuery<'_> {
        TableQuery {
            table,
            sort: None,
            search: None,
            filter: None,
        }
    }

    const FIRST: PageRequest = PageRequest {
        number: 1,
        size: 50,
    };

    fn page(query: &TableQuery<'_>, page: PageRequest) -> Result<Rendered, EngineError> {
        page_sql(&catalog(), query, page, SourceKind::MySql)
    }

    fn text(value: &str) -> BindValue {
        BindValue::Text(value.to_owned())
    }

    #[test]
    fn a_plain_page_is_ordered_by_the_primary_key() {
        let rendered = page(&query("orders"), FIRST).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM `orders` ORDER BY `id` ASC LIMIT ? OFFSET ?"
        );
        assert_eq!(rendered.binds, [BindValue::Int(51), BindValue::Int(0)]);
    }

    #[test]
    fn limit_is_the_size_plus_one_and_offset_skips_earlier_pages() {
        let third = PageRequest {
            number: 3,
            size: 200,
        };
        let rendered = page(&query("orders"), third).unwrap();
        assert_eq!(rendered.binds, [BindValue::Int(201), BindValue::Int(400)]);
    }

    #[test]
    fn a_composite_key_orders_by_all_its_columns() {
        let rendered = page(&query("lines"), FIRST).unwrap();
        assert!(
            rendered
                .sql
                .ends_with("ORDER BY `order_id` ASC, `line` ASC LIMIT ? OFFSET ?"),
            "{}",
            rendered.sql
        );
    }

    #[test]
    fn without_a_key_or_a_sort_there_is_no_order() {
        let rendered = page(&query("log"), FIRST).unwrap();
        assert_eq!(rendered.sql, "SELECT * FROM `log` LIMIT ? OFFSET ?");
    }

    #[test]
    fn the_users_sort_comes_first_and_the_key_breaks_ties() {
        let mut sorted = query("orders");
        sorted.sort = Some(Sort {
            column: "note",
            direction: SortDirection::Desc,
        });
        let rendered = page(&sorted, FIRST).unwrap();
        assert!(
            rendered
                .sql
                .contains("ORDER BY `note` DESC, `id` ASC LIMIT")
        );

        sorted.sort = Some(Sort {
            column: "id",
            direction: SortDirection::Desc,
        });
        let rendered = page(&sorted, FIRST).unwrap();
        assert!(rendered.sql.contains("ORDER BY `id` DESC LIMIT"));
    }

    #[test]
    fn search_and_filter_are_bound_in_order() {
        let mut searched = query("orders");
        searched.search = Some(Search {
            column: "note",
            text: "off",
        });
        searched.filter = Some(Filter {
            column: "customer_id",
            value: "3",
        });
        let rendered = page(&searched, FIRST).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM `orders` WHERE `note` LIKE ? ESCAPE '!' \
             AND `customer_id` = ? ORDER BY `id` ASC LIMIT ? OFFSET ?"
        );
        assert_eq!(
            rendered.binds,
            [
                text("%off%"),
                text("3"),
                BindValue::Int(51),
                BindValue::Int(0)
            ]
        );
    }

    #[test]
    fn like_wildcards_in_the_search_match_literally() {
        let mut searched = query("orders");
        searched.search = Some(Search {
            column: "note",
            text: "50%_a!b",
        });
        let rendered = page(&searched, FIRST).unwrap();
        assert_eq!(rendered.binds[0], text("%50!%!_a!!b%"));
    }

    #[test]
    fn an_empty_search_is_no_search() {
        let mut searched = query("orders");
        searched.search = Some(Search {
            column: "note",
            text: "",
        });
        let rendered = page(&searched, FIRST).unwrap();
        assert!(!rendered.sql.contains("WHERE"));
    }

    #[test]
    fn a_filter_value_never_enters_the_sql() {
        let mut filtered = query("orders");
        filtered.filter = Some(Filter {
            column: "note",
            value: "x' OR '1'='1",
        });
        let rendered = page(&filtered, FIRST).unwrap();
        assert!(!rendered.sql.contains('\''));
        assert_eq!(rendered.binds[0], text("x' OR '1'='1"));
    }

    #[test]
    fn a_backtick_in_a_name_is_doubled() {
        let mut odd = query("odd`name");
        odd.filter = Some(Filter {
            column: "odd`col",
            value: "1",
        });
        let rendered = page(&odd, FIRST).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM `odd``name` WHERE `odd``col` = ? \
             ORDER BY `odd``col` ASC LIMIT ? OFFSET ?"
        );
    }

    #[test]
    fn a_table_outside_the_catalog_is_refused() {
        for name in [
            "customers",
            "ORDERS",
            "orders`",
            "`orders`",
            "other.orders",
            "",
        ] {
            assert_eq!(
                page(&query(name), FIRST),
                Err(EngineError::ExplorerUnknownTable),
                "{name}"
            );
        }
    }

    #[test]
    fn a_column_outside_the_table_is_refused_wherever_it_is_used() {
        let unknown = "ID";
        let mut sorted = query("orders");
        sorted.sort = Some(Sort {
            column: unknown,
            direction: SortDirection::Asc,
        });
        let mut searched = query("orders");
        searched.search = Some(Search {
            column: unknown,
            text: "x",
        });
        let mut filtered = query("orders");
        // A column of another table is still unknown here.
        filtered.filter = Some(Filter {
            column: "odd`col",
            value: "1",
        });
        for refused in [sorted, searched, filtered] {
            assert_eq!(
                page(&refused, FIRST),
                Err(EngineError::ExplorerUnknownColumn)
            );
        }
    }

    #[test]
    fn page_numbers_and_sizes_out_of_range_are_refused() {
        let ok = PageRequest {
            number: 1,
            size: MAX_PAGE_SIZE,
        };
        assert!(page(&query("orders"), ok).is_ok());
        for bad in [
            PageRequest {
                number: 1,
                size: MAX_PAGE_SIZE + 1,
            },
            PageRequest { number: 1, size: 0 },
            PageRequest {
                number: 0,
                size: 10,
            },
            PageRequest {
                number: u64::MAX,
                size: 200,
            },
        ] {
            assert_eq!(
                page(&query("orders"), bad),
                Err(EngineError::ExplorerInvalidPage),
                "{bad:?}"
            );
        }
    }

    #[test]
    fn an_export_has_no_offset_and_stops_one_row_past_the_limit() {
        let mut searched = query("orders");
        searched.search = Some(Search {
            column: "note",
            text: "off",
        });
        let rendered = export_sql(&catalog(), &searched, 5000, SourceKind::MySql).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM `orders` WHERE `note` LIKE ? ESCAPE '!' ORDER BY `id` ASC LIMIT ?"
        );
        assert_eq!(rendered.binds, [text("%off%"), BindValue::Int(5001)]);
        let huge = export_sql(&catalog(), &query("orders"), u64::MAX, SourceKind::MySql).unwrap();
        assert_eq!(huge.binds, [BindValue::Int(i64::MAX)]);
    }

    fn page_pg(query: &TableQuery<'_>) -> Result<Rendered, EngineError> {
        page_sql(&catalog(), query, FIRST, SourceKind::Postgres)
    }

    #[test]
    fn a_postgres_page_numbers_its_markers_and_quotes_with_double_quotes() {
        let rendered = page_pg(&query("orders")).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM \"orders\" ORDER BY \"id\" ASC LIMIT $1 OFFSET $2"
        );
        assert_eq!(rendered.binds, [BindValue::Int(51), BindValue::Int(0)]);
    }

    #[test]
    fn a_postgres_search_ignores_case_and_a_filter_casts_to_the_column_type() {
        let mut searched = query("orders");
        searched.search = Some(Search {
            column: "note",
            text: "50%",
        });
        searched.filter = Some(Filter {
            column: "customer_id",
            value: "3",
        });
        let rendered = page_pg(&searched).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM \"orders\" WHERE CAST(\"note\" AS text) ILIKE $1 ESCAPE '!' \
             AND \"customer_id\" = CAST($2 AS int) ORDER BY \"id\" ASC LIMIT $3 OFFSET $4"
        );
        assert_eq!(
            rendered.binds,
            [
                text("%50!%%"),
                text("3"),
                BindValue::Int(51),
                BindValue::Int(0)
            ]
        );
    }

    #[test]
    fn a_double_quote_in_a_postgres_name_is_doubled() {
        let catalog = Catalog::new(vec![table("odd\"name", vec![column("odd\"col", true)])]);
        let mut odd = query("odd\"name");
        odd.filter = Some(Filter {
            column: "odd\"col",
            value: "1",
        });
        let rendered = page_sql(&catalog, &odd, FIRST, SourceKind::Postgres).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM \"odd\"\"name\" WHERE \"odd\"\"col\" = CAST($1 AS int) \
             ORDER BY \"odd\"\"col\" ASC LIMIT $2 OFFSET $3"
        );
    }

    #[test]
    fn a_postgres_export_has_no_offset() {
        let rendered =
            export_sql(&catalog(), &query("orders"), 5000, SourceKind::Postgres).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM \"orders\" ORDER BY \"id\" ASC LIMIT $1"
        );
        assert_eq!(rendered.binds, [BindValue::Int(5001)]);
    }

    fn page_lite(query: &TableQuery<'_>) -> Result<Rendered, EngineError> {
        page_sql(&catalog(), query, FIRST, SourceKind::Sqlite)
    }

    #[test]
    fn a_sqlite_page_quotes_with_double_quotes_and_binds_with_question_marks() {
        let rendered = page_lite(&query("orders")).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM \"orders\" ORDER BY \"id\" ASC LIMIT ? OFFSET ?"
        );
        assert_eq!(rendered.binds, [BindValue::Int(51), BindValue::Int(0)]);
    }

    #[test]
    fn a_sqlite_search_is_a_like_with_the_escape_and_a_filter_a_plain_equality() {
        let mut searched = query("orders");
        searched.search = Some(Search {
            column: "note",
            text: "50%",
        });
        searched.filter = Some(Filter {
            column: "customer_id",
            value: "3",
        });
        let rendered = page_lite(&searched).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM \"orders\" WHERE \"note\" LIKE ? ESCAPE '!' \
             AND \"customer_id\" = ? ORDER BY \"id\" ASC LIMIT ? OFFSET ?"
        );
        assert_eq!(
            rendered.binds,
            [
                text("%50!%%"),
                text("3"),
                BindValue::Int(51),
                BindValue::Int(0)
            ]
        );
    }

    #[test]
    fn a_double_quote_in_a_sqlite_name_is_doubled_and_a_backtick_is_not() {
        let catalog = Catalog::new(vec![table("odd\"na`me", vec![column("odd\"co`l", true)])]);
        let mut odd = query("odd\"na`me");
        odd.filter = Some(Filter {
            column: "odd\"co`l",
            value: "1",
        });
        let rendered = page_sql(&catalog, &odd, FIRST, SourceKind::Sqlite).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM \"odd\"\"na`me\" WHERE \"odd\"\"co`l\" = ? \
             ORDER BY \"odd\"\"co`l\" ASC LIMIT ? OFFSET ?"
        );
    }

    #[test]
    fn a_sqlite_export_has_no_offset() {
        let rendered = export_sql(&catalog(), &query("orders"), 5000, SourceKind::Sqlite).unwrap();
        assert_eq!(
            rendered.sql,
            "SELECT * FROM \"orders\" ORDER BY \"id\" ASC LIMIT ?"
        );
        assert_eq!(rendered.binds, [BindValue::Int(5001)]);
    }
}
