//! The table explorer against a real server: `just test-db` runs this on
//! MySQL 8 and MariaDB 11 with MIJHAR_TEST_URL pointing at the reader user.
#![cfg(feature = "live-db")]

use std::sync::Arc;
use std::time::Duration;

use bi_engine::EngineError;
use bi_engine::explorer::{Catalog, Column, Relation, schema};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{ProjectSource, SourceKind, Sources};

fn project(db_name: &str, max_rows: u64) -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        env_url_key: "MIJHAR_TEST_URL".to_owned(),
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
