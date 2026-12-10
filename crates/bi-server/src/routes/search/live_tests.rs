//! The tables of the search index, from the database `just test-db` starts.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::{Value, json};

use super::tests::URI;
use crate::test_support::{self, call, fixtures, signed_in};

#[tokio::test]
async fn the_tables_are_those_of_the_schema_by_name_and_size_only() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let live = fixtures::live_project(&state.pool, 5000).await.id;
    let gone = fixtures::project(&state.pool, "gone", true).await.id;
    fixtures::grant_database(&state.pool, viewer.id, live).await;
    fixtures::grant_database(&state.pool, viewer.id, gone).await;

    let index = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
    assert_eq!(index.status, StatusCode::OK);
    let schema = format!("/api/v1/projects/{live}/schema");
    let schema = call(&state, Method::GET, &schema, &cookie, None)
        .await
        .unwrap();
    let expected: Vec<Value> = schema.body["tables"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| json!({ "name": t["name"], "approx_rows": t["approx_rows"] }))
        .collect();
    assert_eq!(
        index.body["databases"],
        json!([
            { "id": gone, "name": "gone", "tables": null, "tables_unavailable": true },
            { "id": live, "name": "live", "tables": expected, "tables_unavailable": false },
        ])
    );

    let table = |name: &str| expected.iter().find(|t| t["name"] == name).unwrap();
    assert!(table("orders")["approx_rows"].is_u64());
    assert!(table("customer_orders")["approx_rows"].is_null());
    // The reader sees another database of the server too; the index does not.
    assert!(expected.iter().all(|t| t["name"] != "secret"));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}
