//! What goes on being read: ordinary queries, JSON and date functions,
//! full-text tables, and the engine's own catalog.

use serde_json::json;

use super::*;

#[tokio::test]
async fn ordinary_reading_goes_on_as_before() {
    let files = files().await;
    let pool = pool_for(&files.sales, 2);

    assert_eq!(
        rows(
            &pool,
            "SELECT c.name, sum(o.total) FROM customers c JOIN orders o ON o.customer_id = c.id \
             GROUP BY c.id HAVING sum(o.total) > 100 ORDER BY c.id"
        )
        .await,
        json!([["Ahmad", 200.5], ["ليلى", 300.25]]).to_string()
    );
    // A view, a subquery and a recursive CTE.
    assert_eq!(
        rows(&pool, "SELECT count(*) FROM big_orders").await,
        json!([[2]]).to_string()
    );
    assert_eq!(
        rows(
            &pool,
            "WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 5) \
             SELECT sum(n) FROM c WHERE n IN (SELECT id FROM orders)"
        )
        .await,
        json!([[10]]).to_string()
    );
    // Window functions.
    assert_eq!(
        rows(
            &pool,
            "SELECT id, row_number() OVER (ORDER BY total DESC), \
             sum(total) OVER (PARTITION BY customer_id) FROM orders ORDER BY id"
        )
        .await,
        json!([[1, 2, 200.5], [2, 4, 200.5], [3, 1, 300.25], [4, 3, 99.99]]).to_string()
    );
}

#[tokio::test]
async fn json_dates_and_text_functions_go_on_as_before() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    // The operators that are functions underneath too.
    assert_eq!(
        rows(
            &pool,
            "SELECT profile ->> '$.tier', json_extract(profile, '$.tags[1]'), \
             (SELECT count(*) FROM json_each(profile, '$.tags')), \
             strftime('%Y-%m', '2024-02-10'), printf('%05.1f', 3.14159), \
             name LIKE 'a%', name GLOB 'S*', upper(city), typeof(profile), \
             coalesce(profile, 'none'), json_group_array(id) \
             FROM customers WHERE id = 1"
        )
        .await,
        json!([[
            "gold",
            "b",
            2,
            "2024-02",
            "003.1",
            1,
            0,
            "RIYADH",
            "text",
            "{\"tier\":\"gold\",\"tags\":[\"a\",\"b\"]}",
            "[1]"
        ]])
        .to_string()
    );
}

#[tokio::test]
async fn full_text_tables_and_the_files_own_tables_are_read_as_before() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    // Full-text tables, whose modules read their own shadow tables.
    assert_eq!(
        rows(&pool, "SELECT rowid FROM notes WHERE notes MATCH 'fox'").await,
        json!([[1]]).to_string()
    );
    assert_eq!(
        rows(&pool, "SELECT rowid FROM docs WHERE docs MATCH 'dog'").await,
        json!([[2]]).to_string()
    );
    // A table with an autoincrement key keeps its counter table, and the file
    // keeps the statistics `ANALYZE` wrote: both are SQLite's own to read.
    assert_eq!(
        rows(&pool, "SELECT count(*) FROM ledger").await,
        json!([[2]]).to_string()
    );
    assert_eq!(
        rows(
            &pool,
            "SELECT count(*) FROM orders WHERE customer_id = 1 AND total > 50"
        )
        .await,
        json!([[2]]).to_string()
    );
}

#[tokio::test]
async fn the_catalog_is_read_through_the_same_walls() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    let loaded = catalog::load(&pool, Instant::now() + Duration::from_secs(10))
        .await
        .unwrap();
    let orders = loaded.table("orders").unwrap();
    assert_eq!(
        orders
            .columns
            .iter()
            .map(|c| c.name.as_str())
            .collect::<Vec<_>>(),
        ["id", "customer_id", "total", "created_at"]
    );
    assert_eq!(orders.relations.len(), 1);
    assert_eq!(orders.relations[0].ref_table, "customers");
    assert!(loaded.table("big_orders").is_some_and(|table| table.view));
    // The view that calls a refused function is left out, as one the library
    // cannot read always was.
    assert!(loaded.table("unsafe_view").is_none());
    assert!(loaded.table("sqlite_stat1").is_none());
}
