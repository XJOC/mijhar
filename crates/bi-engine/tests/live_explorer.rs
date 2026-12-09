//! The table explorer against a real server: `just test-db` runs this on
//! MySQL 8 and MariaDB 11 with MIJHAR_TEST_URL pointing at the reader user.
#![cfg(feature = "live-db")]

use std::sync::Arc;
use std::time::Duration;

use bi_engine::EngineError;
use bi_engine::executor::{Execution, Format, Query, Status, execute};
use bi_engine::explorer::{
    Catalog, Column, Filter, Page, PageRequest, Relation, Search, Sort, SortDirection, TableQuery,
    browse, export, schema,
};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};

fn project(db_name: &str, max_rows: u64) -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: Connection::EnvUrl("MIJHAR_TEST_URL".to_owned()),
        db_name: db_name.to_owned(),
        // One connection: a dirty connection back in the pool would break
        // the next request.
        max_connections: 1,
        limits: Limits {
            max_rows,
            max_bytes: 1 << 20,
        },
        query_timeout: Duration::from_secs(10),
    }
}

async fn catalog_of(db_name: &str) -> Result<Arc<Catalog>, EngineError> {
    let project = project(db_name, 5000);
    schema(&Sources::new(), &QueryLimiter::new(4), &project).await
}

fn names(catalog: &Catalog) -> Vec<&str> {
    catalog.tables.iter().map(|t| t.name.as_str()).collect()
}

#[tokio::test]
async fn the_catalog_lists_tables_and_views_of_the_project_only() {
    let catalog = catalog_of("mijhar_test").await.unwrap();
    assert_eq!(
        names(&catalog),
        [
            "customer_orders",
            "customers",
            "numbers",
            "odd`name",
            "orders",
            "types"
        ]
    );
    assert!(catalog.table("customer_orders").unwrap().view);
    assert_eq!(catalog.table("customer_orders").unwrap().approx_rows, None);
    let orders = catalog.table("orders").unwrap();
    assert!(!orders.view);
    // Only an estimate, and MySQL may not have counted a new table yet.
    assert!(orders.approx_rows.is_some_and(|n| n <= 200), "{orders:?}");
    // Exact match only.
    assert!(catalog.table("Orders").is_none());
    assert!(catalog.table("secret").is_none());
}

#[tokio::test]
async fn columns_keep_their_order_type_and_keys() {
    let catalog = catalog_of("mijhar_test").await.unwrap();
    let column = |name: &str, data_type: &str, nullable, primary_key| Column {
        name: name.to_owned(),
        data_type: data_type.to_owned(),
        nullable,
        primary_key,
    };
    assert_eq!(
        catalog.table("orders").unwrap().columns,
        [
            column("id", "int", false, true),
            column("customer_id", "int", false, false),
            column("note", "varchar", true, false),
        ]
    );
    assert_eq!(
        catalog.table("odd`name").unwrap().columns,
        [column("odd`col", "int", false, true)]
    );
}

#[tokio::test]
async fn relations_point_at_the_referenced_column() {
    let catalog = catalog_of("mijhar_test").await.unwrap();
    assert_eq!(
        catalog.table("orders").unwrap().relations,
        [Relation {
            column: "customer_id".to_owned(),
            ref_table: "customers".to_owned(),
            ref_column: "id".to_owned(),
        }]
    );
    assert!(catalog.table("customers").unwrap().relations.is_empty());
}

#[tokio::test]
async fn the_database_name_is_what_filters_the_catalog() {
    // Same reader, same server: only the bound name changes.
    let catalog = catalog_of("other_db").await.unwrap();
    assert_eq!(names(&catalog), ["secret"]);
}

#[tokio::test]
async fn the_catalog_is_kept_until_the_pool_is_invalidated() {
    let sources = Sources::new();
    let limiter = QueryLimiter::new(4);
    let project = project("mijhar_test", 5000);
    let first = schema(&sources, &limiter, &project).await.unwrap();
    let again = schema(&sources, &limiter, &project).await.unwrap();
    assert!(Arc::ptr_eq(&first, &again));

    sources.invalidate(project.id).await;
    let fresh = schema(&sources, &limiter, &project).await.unwrap();
    assert!(!Arc::ptr_eq(&first, &fresh));
    assert_eq!(first, fresh);
}

fn table(name: &str) -> TableQuery<'_> {
    TableQuery {
        table: name,
        sort: None,
        search: None,
        filter: None,
    }
}

fn body(execution: &Execution) -> String {
    let bytes = execution
        .output
        .as_ref()
        .map(|output| output.chunks.concat())
        .unwrap_or_default();
    String::from_utf8_lossy(&bytes).into_owned()
}

/// The first column of every row of a JSON page.
fn first_column(execution: &Execution) -> Vec<serde_json::Value> {
    let value: serde_json::Value = serde_json::from_str(&body(execution)).unwrap_or_default();
    value["rows"]
        .as_array()
        .map(|rows| rows.iter().map(|row| row[0].clone()).collect())
        .unwrap_or_default()
}

fn ids(range: impl IntoIterator<Item = u64>) -> Vec<serde_json::Value> {
    range.into_iter().map(serde_json::Value::from).collect()
}

async fn page_of(sources: &Sources, query: &TableQuery<'_>, number: u64, size: u64) -> Page {
    let page = PageRequest { number, size };
    let project = project("mijhar_test", 5000);
    browse(sources, &QueryLimiter::new(4), &project, query, page).await
}

#[tokio::test]
async fn consecutive_pages_do_not_repeat_rows() {
    let sources = Sources::new();
    let orders = table("orders");
    let first = page_of(&sources, &orders, 1, 30).await;
    assert_eq!(
        first.execution.status,
        Status::Ok,
        "{:?}",
        first.execution.error
    );
    assert_eq!(first_column(&first.execution), ids(1..=30));
    assert_eq!(first.execution.rows, 30);
    assert!(first.has_next);

    let second = page_of(&sources, &orders, 2, 30).await;
    assert_eq!(first_column(&second.execution), ids(31..=60));
    assert!(second.has_next);

    let last = page_of(&sources, &orders, 4, 30).await;
    assert_eq!(first_column(&last.execution), ids(91..=100));
    assert!(!last.has_next);
    let past = page_of(&sources, &orders, 5, 30).await;
    assert_eq!(first_column(&past.execution), ids([]));
    assert!(!past.has_next);
}

#[tokio::test]
async fn a_page_with_more_rows_keeps_its_connection() {
    // One connection in the pool: the same id before and after the page
    // means the extra row did not make the read close it.
    let sources = Sources::new();
    let project = project("mijhar_test", 5000);
    let connection_id = || async {
        let query = Query {
            sql: "SELECT CONNECTION_ID()",
            vars: &[],
            format: Format::Json,
        };
        let execution = execute(&sources, &QueryLimiter::new(4), &project, &query).await;
        first_column(&execution)
    };
    let before = connection_id().await;
    assert_eq!(before.len(), 1);
    let page = page_of(&sources, &table("orders"), 1, 10).await;
    assert!(page.has_next);
    assert_eq!(connection_id().await, before);
}

#[tokio::test]
async fn a_sort_reverses_the_pages() {
    let mut orders = table("orders");
    orders.sort = Some(Sort {
        column: "id",
        direction: SortDirection::Desc,
    });
    let page = page_of(&Sources::new(), &orders, 1, 3).await;
    assert_eq!(first_column(&page.execution), ids([100, 99, 98]));
}

#[tokio::test]
async fn a_search_matches_wildcards_literally() {
    let sources = Sources::new();
    for (text, expected) in [("%", [25, 50, 75, 100]), ("_", [20, 40, 60, 80])] {
        let mut orders = table("orders");
        orders.search = Some(Search {
            column: "note",
            text,
        });
        let page = page_of(&sources, &orders, 1, 50).await;
        assert_eq!(first_column(&page.execution), ids(expected), "{text}");
    }
    let mut customers = table("customers");
    customers.search = Some(Search {
        column: "name",
        text: "عميل 1",
    });
    let page = page_of(&sources, &customers, 1, 50).await;
    assert_eq!(first_column(&page.execution), ids([1, 10]));
}

#[tokio::test]
async fn a_filter_follows_a_relation() {
    let sources = Sources::new();
    let mut orders = table("orders");
    orders.filter = Some(Filter {
        column: "customer_id",
        value: "3",
    });
    let page = page_of(&sources, &orders, 1, 50).await;
    assert_eq!(
        page.execution.status,
        Status::Ok,
        "{:?}",
        page.execution.error
    );
    assert_eq!(first_column(&page.execution), ids((2..=92).step_by(10)));
    assert!(!page.has_next);

    let mut customers = table("customers");
    customers.filter = Some(Filter {
        column: "id",
        value: "3",
    });
    let page = page_of(&sources, &customers, 1, 50).await;
    assert!(body(&page.execution).contains(r#""rows":[[3,"عميل 3"]]"#));
}

#[tokio::test]
async fn views_and_odd_names_are_browsed() {
    let sources = Sources::new();
    let odd = page_of(&sources, &table("odd`name"), 1, 50).await;
    assert_eq!(
        odd.execution.status,
        Status::Ok,
        "{:?}",
        odd.execution.error
    );
    assert_eq!(first_column(&odd.execution), ids([1, 2]));

    let view = page_of(&sources, &table("customer_orders"), 1, 50).await;
    assert_eq!(
        view.execution.status,
        Status::Ok,
        "{:?}",
        view.execution.error
    );
    assert_eq!(view.execution.rows, 10);
}

#[tokio::test]
async fn an_unknown_table_never_reaches_the_query() {
    let page = page_of(&Sources::new(), &table("secret"), 1, 50).await;
    assert_eq!(page.execution.status, Status::Error);
    assert_eq!(
        page.execution.error,
        Some(EngineError::ExplorerUnknownTable)
    );
}

#[tokio::test]
async fn an_export_is_cut_at_max_rows_and_the_pool_still_works() {
    let sources = Sources::new();
    let limiter = QueryLimiter::new(4);
    let small = project("mijhar_test", 25);
    let execution = export(&sources, &limiter, &small, &table("orders")).await;
    assert_eq!(execution.status, Status::Truncated, "{:?}", execution.error);
    assert_eq!(execution.rows, 25);
    let csv = body(&execution);
    assert!(csv.starts_with("\u{feff}id,customer_id,note\r\n1,2,order 1\r\n"));
    assert!(csv.ends_with("25,6,50% off\r\n"), "{csv}");

    let page = browse(
        &sources,
        &limiter,
        &small,
        &table("orders"),
        PageRequest { number: 1, size: 5 },
    )
    .await;
    assert_eq!(
        page.execution.status,
        Status::Ok,
        "{:?}",
        page.execution.error
    );
}

#[tokio::test]
async fn an_export_takes_the_same_search() {
    let mut orders = table("orders");
    orders.search = Some(Search {
        column: "note",
        text: "%",
    });
    let project = project("mijhar_test", 5000);
    let execution = export(&Sources::new(), &QueryLimiter::new(4), &project, &orders).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert_eq!(
        body(&execution),
        "\u{feff}id,customer_id,note\r\n\
         25,6,50% off\r\n50,1,50% off\r\n75,6,50% off\r\n100,1,50% off\r\n"
    );
}
