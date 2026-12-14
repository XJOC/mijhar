use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::{dashboards, widgets};
use serde_json::{Value, json};

use crate::test_support::{self, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/dashboards";

fn filter(name: &str) -> Value {
    json!({ "name": name, "label": "City", "kind": "text", "multiple": false, "allowed_values": [], "values_query": null })
}

#[tokio::test]
async fn create_and_update_a_dashboard() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, "Main", 0).await;
    let body = json!({
        "folder_id": folder.id, "title": "Revenue", "description": "",
        "filters": [filter("city")]
    });
    let sent = call(&state, Method::POST, URI, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED);
    let id = sent.body["id"].as_i64().unwrap();
    assert_eq!(
        sent.body,
        json!({
            "id": id, "folder_id": folder.id, "title": "Revenue", "description": "",
            "filters": [filter("city")]
        })
    );

    let update = json!({
        "folder_id": folder.id, "title": "Sales", "description": "d", "filters": []
    });
    let uri = format!("{URI}/{id}");
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(update))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["title"], json!("Sales"));
    assert!(sent.body.get("layout").is_none());
    assert_eq!(sent.body["filters"], json!([]));
}

/// The layout is the organization's setting now, so a dashboard that
/// still sends one is refused like any unknown field.
#[tokio::test]
async fn a_layout_field_is_rejected() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    let fields = json!({
        "folder_id": folder.id, "title": "T", "description": "", "layout": "seamed", "filters": []
    });
    let new = fields.clone();
    let put_uri = format!("{URI}/{}", dashboard.id);
    for (method, uri, body) in [
        (Method::POST, URI, new),
        (Method::PUT, put_uri.as_str(), fields),
    ] {
        let sent = call(&state, method.clone(), uri, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{method}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{method}");
    }
}

#[tokio::test]
async fn repeated_or_blank_filter_names_are_invalid() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, "Main", 0).await;
    let cases = [
        json!([filter("city"), filter("city")]),
        json!([filter(" ")]),
        json!([filter("tab")]),
        json!([{ "name": "city", "label": "", "kind": "color", "multiple": false, "allowed_values": [] }]),
    ];
    for filters in cases {
        let body = json!({
            "folder_id": folder.id, "title": "T", "description": "",
            "filters": filters
        });
        let sent = call(&state, Method::POST, URI, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{filters}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
    let blank_title = json!({
        "folder_id": folder.id, "title": "", "description": "", "filters": []
    });
    let sent = call(&state, Method::POST, URI, &cookie, Some(blank_title))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn deleting_a_dashboard_deletes_its_widgets() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    let widget = fixtures::widget(&state.pool, dashboard.id, project.id, "Total", 0).await;

    let uri = format!("{URI}/{}", dashboard.id);
    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    assert!(dashboards::get(&state.pool, dashboard.id).await.is_err());
    assert!(widgets::get(&state.pool, widget.id).await.is_err());
}

#[tokio::test]
async fn dashboard_defaults_round_trip_and_must_match_the_list() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, cookie) = signed_in(&state.pool, "a@example.org", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(&state.pool, "Main", 0).await;
    let mut city = filter("city");
    city["allowed_values"] = json!(["A", "B"]);
    city["default_values"] = json!(["A"]);
    let mut body = json!({
        "folder_id":folder.id, "title":"Overview", "description":"", "filters":[city]
    });
    let sent = call(&state, Method::POST, URI, &cookie, Some(body.clone()))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED);
    let id = sent.body["id"].as_i64().unwrap();
    let read = format!("/api/v1/dashboards/{id}");
    let edit = format!("{URI}/{id}");
    for invalid in [json!(["C"]), json!(["A", "B"]), json!([" "]), json!([true])] {
        body["filters"][0]["default_values"] = invalid;
        let sent = call(&state, Method::PUT, &edit, &cookie, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    let after = call(&state, Method::GET, &read, &cookie, None)
        .await
        .unwrap();
    assert_eq!(after.status, StatusCode::OK);
    assert_eq!(after.body["filters"], json!([city]));
}
