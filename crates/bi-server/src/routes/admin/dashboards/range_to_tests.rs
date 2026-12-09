//! A filter's `range_to` through the dashboard routes: a pair of date
//! filters is saved and read back, and every other shape is `invalid_input`.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::{Value, json};

use crate::test_support::{self, Sent, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/dashboards";

fn date(name: &str, extra: Value) -> Value {
    let mut filter = json!({ "name": name, "label": name, "kind": "date", "multiple": false,
                             "allowed_values": [], "values_query": null });
    if let (Some(filter), Some(extra)) = (filter.as_object_mut(), extra.as_object()) {
        filter.extend(extra.clone());
    }
    filter
}

async fn create(
    state: &crate::state::AppState,
    cookie: &str,
    folder: i64,
    filters: &[Value],
) -> Sent {
    let body = json!({ "folder_id": folder, "title": "T", "description": "", "filters": filters });
    call(state, Method::POST, URI, cookie, Some(body))
        .await
        .unwrap()
}

#[tokio::test]
async fn a_pair_is_saved_and_read_back_and_a_bad_one_is_refused() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;

    let pair = [
        date("from", json!({ "range_to": "to" })),
        date("to", json!({})),
    ];
    let sent = create(&state, &cookie, folder.id, &pair).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    assert_eq!(sent.body["filters"], json!(pair));
    let id = sent.body["id"].as_i64().unwrap();
    let uri = format!("/api/v1/dashboards/{id}");
    let read = call(&state, Method::GET, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(read.body["filters"], json!(pair));

    let text = json!({ "name": "city", "label": "City", "kind": "text", "multiple": false,
                       "allowed_values": [], "values_query": null });
    for bad in [
        vec![date("from", json!({ "range_to": "gone" }))],
        vec![date("from", json!({ "range_to": "from" }))],
        vec![date("from", json!({ "range_to": "city" })), text.clone()],
        vec![
            date("from", json!({ "range_to": "to" })),
            date("to", json!({ "multiple": true })),
        ],
        vec![
            date("from", json!({ "range_to": "to" })),
            date("to", json!({ "allowed_values": ["2026-01-01"] })),
        ],
        vec![
            date("a", json!({ "range_to": "b" })),
            date("b", json!({ "range_to": "c" })),
            date("c", json!({})),
        ],
        vec![
            date("a", json!({ "range_to": "b" })),
            date("b", json!({})),
            date("c", json!({ "range_to": "d" })),
            date("d", json!({})),
        ],
    ] {
        let sent = create(&state, &cookie, folder.id, &bad).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{bad:?}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
}
