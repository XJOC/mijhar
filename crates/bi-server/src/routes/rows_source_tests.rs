//! A card's rows source and its click setting through the admin routes and
//! the dashboard read: who may send them, what they must look like, and who
//! may see the SQL.

use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use bi_store::repos::permissions;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/widgets";

/// An admin session and an empty dashboard. Returns the cookie, the project
/// id, the folder id and the dashboard id.
async fn seed(state: &AppState) -> (String, i64, i64, i64) {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    (cookie, project.id, folder.id, dashboard.id)
}

fn bar(dashboard_id: i64) -> Value {
    json!({
        "dashboard_id": dashboard_id, "title": "Total", "chart_type": "bar",
        "sql_query": "SELECT city, SUM(total) AS total FROM orders GROUP BY city",
        "visual_config": { "x": "city", "y": ["total"] },
        "position": 0, "width": 2, "height": 2
    })
}

fn with(mut card: Value, key: &str, value: Value) -> Value {
    card[key] = value;
    card
}

async fn create(state: &AppState, cookie: &str, body: Value) -> Sent {
    call(state, Method::POST, URI, cookie, Some(body))
        .await
        .unwrap()
}

#[tokio::test]
async fn a_rows_source_is_saved_changed_and_cleared_through_post_and_put() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state).await;

    let without = create(&state, &cookie, bar(dashboard)).await;
    assert_eq!(without.status, StatusCode::CREATED);
    assert_eq!(without.body["rows_sql"], Value::Null);

    let sql = "SELECT * FROM orders";
    let sent = create(
        &state,
        &cookie,
        with(bar(dashboard), "rows_sql", json!(sql)),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["rows_sql"], json!(sql));
    let id = sent.body["id"].as_i64().unwrap();

    let uri = format!("{URI}/{id}");
    let mut update = with(bar(dashboard), "rows_sql", json!("SELECT 2"));
    update.as_object_mut().unwrap().remove("dashboard_id");
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(update.clone()))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows_sql"], json!("SELECT 2"));

    // Left out and null both clear it: the body is the whole card.
    for cleared in [with(update.clone(), "rows_sql", Value::Null), {
        let mut absent = update.clone();
        absent.as_object_mut().unwrap().remove("rows_sql");
        absent
    }] {
        call(&state, Method::PUT, &uri, &cookie, Some(update.clone()))
            .await
            .unwrap();
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(cleared))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["rows_sql"], Value::Null);
        assert_eq!(sent.body["rows"], json!(false));
    }
}

#[tokio::test]
async fn a_blank_rows_source_and_one_on_a_text_card_are_invalid() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state).await;
    let text = json!({
        "dashboard_id": dashboard, "title": "", "chart_type": "text", "sql_query": "",
        "body": "note", "visual_config": { "x": null, "y": [] }, "position": 0,
        "width": 2, "height": 2
    });
    let mut heading = with(text.clone(), "chart_type", json!("heading"));
    heading["width"] = json!(4);
    heading["height"] = json!(1);

    let mut invalid = vec![
        with(bar(dashboard), "rows_sql", json!("")),
        with(bar(dashboard), "rows_sql", json!(" \n\t ")),
        with(bar(dashboard), "rows_sql", json!(7)),
        with(text, "rows_sql", json!("SELECT 1")),
        with(heading, "rows_sql", json!("SELECT 1")),
    ];
    // The same card must be refused by PUT, which has its own body type.
    let widget = fixtures::widget(&state.pool, dashboard, "Existing", 1).await;
    let uri = format!("{URI}/{}", widget.id);
    for card in invalid.drain(..) {
        let sent = create(&state, &cookie, card.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{card}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{card}");
        let mut update = card;
        update.as_object_mut().unwrap().remove("dashboard_id");
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(update.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{update}");
    }
}

#[tokio::test]
async fn the_click_setting_is_auto_or_off_on_every_chart_and_refused_on_text() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state).await;
    for click in ["auto", "off"] {
        let config = json!({ "x": "city", "y": ["total"], "click": click });
        let card = with(bar(dashboard), "visual_config", config);
        let sent = create(&state, &cookie, card).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{click}");
        assert_eq!(sent.body["visual_config"]["click"], json!(click));
    }
    for click in [json!("on"), json!(true), Value::Null] {
        let config = json!({ "x": "city", "y": ["total"], "click": click });
        let card = with(bar(dashboard), "visual_config", config);
        let sent = create(&state, &cookie, card).await;
        // `null` reads as the setting being absent, as for every other one.
        let expected = if click.is_null() {
            StatusCode::CREATED
        } else {
            StatusCode::UNPROCESSABLE_ENTITY
        };
        assert_eq!(sent.status, expected, "{click}");
    }
    let text = json!({
        "dashboard_id": dashboard, "title": "", "chart_type": "text", "sql_query": "",
        "body": "note", "visual_config": { "x": null, "y": [], "click": "off" },
        "position": 0, "width": 2, "height": 2
    });
    let sent = create(&state, &cookie, text).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
}

/// A viewer who may open folder `folder` of `project`.
async fn viewer_of(state: &AppState, project: i64, folder: i64) -> String {
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let granted = ProjectPermission {
        user_id: viewer.id,
        project_id: project,
        all_folders: false,
        can_browse_tables: false,
    };
    permissions::grant_project(&state.pool, &granted)
        .await
        .unwrap();
    permissions::grant_folder(&state.pool, viewer.id, folder)
        .await
        .unwrap();
    cookie
}

#[tokio::test]
async fn the_board_tells_everyone_whether_a_card_has_rows_and_shows_the_sql_to_admins_only() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (admin, project, folder, dashboard) = seed(&state).await;
    let with_rows = with(bar(dashboard), "rows_sql", json!("SELECT 1 AS MARKER"));
    let click_off = with(
        with_rows.clone(),
        "visual_config",
        json!({ "x": "city", "y": ["total"], "click": "off" }),
    );
    for card in [bar(dashboard), with_rows, click_off] {
        assert_eq!(
            create(&state, &admin, card).await.status,
            StatusCode::CREATED
        );
    }
    let viewer = viewer_of(&state, project, folder).await;
    let uri = format!("/api/v1/dashboards/{dashboard}");

    let sent = call(&state, Method::GET, &uri, &admin, None).await.unwrap();
    let cards = sent.body["widgets"].as_array().unwrap();
    let seen: Vec<_> = cards.iter().map(|w| (&w["rows"], &w["rows_sql"])).collect();
    assert_eq!(
        seen,
        [
            (&json!(false), &Value::Null),
            (&json!(true), &json!("SELECT 1 AS MARKER")),
            (&json!(false), &json!("SELECT 1 AS MARKER")),
        ]
    );

    let sent = call(&state, Method::GET, &uri, &viewer, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    let cards = sent.body["widgets"].as_array().unwrap();
    let rows: Vec<_> = cards.iter().map(|w| &w["rows"]).collect();
    assert_eq!(rows, [&json!(false), &json!(true), &json!(false)]);
    assert!(cards.iter().all(|w| w.get("rows_sql").is_none()));
    assert!(!sent.body.to_string().contains("MARKER"));
}
