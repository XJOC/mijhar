//! Text and heading cards through the admin routes, the dashboard read and
//! the run and export routes, which must refuse them before any project
//! database is touched.

use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use bi_store::repos::{permissions, widgets};
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/widgets";

/// An admin session and an empty dashboard. Returns the cookie, the
/// project id, the folder id and the dashboard id.
async fn seed(state: &AppState, project_active: bool) -> (String, i64, i64, i64) {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "sales", project_active).await;
    let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    (cookie, project.id, folder.id, dashboard.id)
}

async fn send(state: &AppState, method: Method, uri: &str, cookie: &str, body: Value) -> Sent {
    let body = (!body.is_null()).then_some(body);
    call(state, method, uri, cookie, body).await.unwrap()
}

fn text(dashboard_id: i64, body: &str) -> Value {
    json!({
        "dashboard_id": dashboard_id, "title": "", "chart_type": "text", "sql_query": "",
        "body": body, "visual_config": { "x": null, "y": [] }, "position": 0,
        "width": 2, "height": 2
    })
}

fn heading(dashboard_id: i64, body: &str) -> Value {
    let mut card = text(dashboard_id, body);
    card["chart_type"] = json!("heading");
    card["width"] = json!(4);
    card["height"] = json!(1);
    card
}

fn with(mut card: Value, key: &str, value: Value) -> Value {
    card[key] = value;
    card
}

async fn assert_all_invalid(state: &AppState, cookie: &str, cards: Vec<Value>) {
    for card in cards {
        let sent = send(state, Method::POST, URI, cookie, card.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{card}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{card}");
    }
}

#[tokio::test]
async fn a_text_card_and_a_heading_are_saved_with_their_body() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, project, _folder, dashboard) = seed(&state, true).await;

    for card in [
        text(dashboard, "Notes\n- one\n- **two**"),
        heading(dashboard, "المبيعات"),
    ] {
        let sent = send(&state, Method::POST, URI, &cookie, card.clone()).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{card}");
        assert_eq!(sent.body["body"], card["body"]);
        assert_eq!(sent.body["chart_type"], card["chart_type"]);
        assert_eq!(sent.body["sql_query"], json!(""));
        assert_eq!(sent.body["project_id"], json!(project));
        assert_eq!(sent.body["tab_id"], Value::Null);
    }
}

#[tokio::test]
async fn the_limits_of_a_body_are_counted_in_characters() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state, true).await;

    // Arabic letters take two bytes each: 5000 of them are well past 5000 bytes.
    let longest_text = "م".repeat(5000);
    let longest_heading = "ع".repeat(120);
    for card in [
        text(dashboard, &longest_text),
        heading(dashboard, &longest_heading),
    ] {
        let sent = send(&state, Method::POST, URI, &cookie, card).await;
        assert_eq!(sent.status, StatusCode::CREATED);
    }
    let too_long_text = "م".repeat(5001);
    let too_long_heading = "ع".repeat(121);
    let cards = vec![
        text(dashboard, &too_long_text),
        heading(dashboard, &too_long_heading),
    ];
    assert_all_invalid(&state, &cookie, cards).await;
}

#[tokio::test]
async fn a_text_card_that_breaks_a_rule_is_invalid() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state, true).await;
    let other = fixtures::project(&state.pool, "other", true).await;
    let mut missing = text(dashboard, "x");
    missing.as_object_mut().unwrap().remove("body");

    let cards = vec![
        missing,
        with(text(dashboard, "x"), "body", Value::Null),
        text(dashboard, ""),
        with(text(dashboard, "x"), "title", json!("A title")),
        with(text(dashboard, "x"), "sql_query", json!("SELECT 1")),
        with(text(dashboard, "x"), "project_id", json!(other.id)),
        with(
            text(dashboard, "x"),
            "visual_config",
            json!({ "x": "a", "y": [] }),
        ),
        with(
            text(dashboard, "x"),
            "visual_config",
            json!({ "x": null, "y": ["a"] }),
        ),
        with(
            text(dashboard, "x"),
            "visual_config",
            json!({ "x": null, "y": [], "money": ["a"] }),
        ),
        with(text(dashboard, "x"), "width", json!(5)),
        with(text(dashboard, "x"), "height", json!(4)),
    ];
    assert_all_invalid(&state, &cookie, cards).await;
}

#[tokio::test]
async fn a_heading_that_breaks_a_rule_is_invalid() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state, true).await;

    let cards = vec![
        heading(dashboard, ""),
        heading(dashboard, "two\nlines"),
        with(heading(dashboard, "x"), "width", json!(3)),
        with(heading(dashboard, "x"), "width", json!(2)),
        with(heading(dashboard, "x"), "height", json!(2)),
        with(heading(dashboard, "x"), "title", json!("A title")),
        with(heading(dashboard, "x"), "sql_query", json!("SELECT 1")),
    ];
    assert_all_invalid(&state, &cookie, cards).await;
}

#[tokio::test]
async fn a_chart_cannot_carry_a_body() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state, true).await;
    let chart = json!({
        "dashboard_id": dashboard, "title": "Total", "chart_type": "bar", "sql_query": "SELECT 1",
        "visual_config": { "x": "day", "y": ["total"] }, "position": 0, "width": 2, "height": 2
    });

    let sent = send(&state, Method::POST, URI, &cookie, chart.clone()).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["body"], Value::Null);
    let cards = vec![with(chart.clone(), "body", json!("stray"))];
    assert_all_invalid(&state, &cookie, cards).await;

    // A chart still needs its title and SQL.
    let cards = vec![
        with(chart.clone(), "title", json!("")),
        with(chart, "sql_query", json!(" ")),
    ];
    assert_all_invalid(&state, &cookie, cards).await;
}

#[tokio::test]
async fn an_update_keeps_the_same_rules_and_may_change_the_kind() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state, true).await;
    let sent = send(&state, Method::POST, URI, &cookie, text(dashboard, "first")).await;
    let id = sent.body["id"].as_i64().unwrap();
    let uri = format!("{URI}/{id}");
    let fields = |mut card: Value| {
        card.as_object_mut().unwrap().remove("dashboard_id");
        card
    };

    let sent = send(
        &state,
        Method::PUT,
        &uri,
        &cookie,
        fields(text(dashboard, "second")),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["body"], json!("second"));

    let long_heading = fields(heading(dashboard, &"h".repeat(121)));
    for bad in [fields(text(dashboard, "")), long_heading] {
        let sent = send(&state, Method::PUT, &uri, &cookie, bad.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
    }

    // A text card becomes a chart only with a title, SQL and no body.
    let mut chart = fields(text(dashboard, "second"));
    chart["chart_type"] = json!("bar");
    let sent = send(&state, Method::PUT, &uri, &cookie, chart.clone()).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    chart["title"] = json!("Total");
    chart["sql_query"] = json!("SELECT 1");
    chart["body"] = Value::Null;
    let sent = send(&state, Method::PUT, &uri, &cookie, chart).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["body"], Value::Null);
}

#[tokio::test]
async fn everyone_who_opens_the_dashboard_gets_the_body() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, project, folder, dashboard) = seed(&state, true).await;
    send(
        &state,
        Method::POST,
        URI,
        &cookie,
        text(dashboard, "Read me"),
    )
    .await;
    send(
        &state,
        Method::POST,
        URI,
        &cookie,
        heading(dashboard, "Sales"),
    )
    .await;
    let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let grant = ProjectPermission {
        user_id: viewer.id,
        project_id: project,
        all_folders: false,
        can_browse_tables: false,
    };
    permissions::grant_project(&state.pool, &grant)
        .await
        .unwrap();
    permissions::grant_folder(&state.pool, viewer.id, folder)
        .await
        .unwrap();

    let uri = format!("/api/v1/dashboards/{dashboard}");
    let sent = send(&state, Method::GET, &uri, &viewer_cookie, Value::Null).await;
    assert_eq!(sent.status, StatusCode::OK);
    let cards = sent.body["widgets"].as_array().unwrap();
    let bodies: Vec<_> = cards.iter().map(|w| w["body"].clone()).collect();
    assert_eq!(bodies, [json!("Read me"), json!("Sales")]);
    assert!(cards.iter().all(|w| w.get("sql_query").is_none()));

    let sent = send(&state, Method::GET, &uri, &cookie, Value::Null).await;
    let cards = sent.body["widgets"].as_array().unwrap();
    assert!(cards.iter().all(|w| w["sql_query"] == json!("")));
}

/// A project nothing is configured for answers `source_not_configured` to
/// any query, and an inactive one `project_inactive`; a text card must get
/// neither, because it never gets as far as the project.
#[tokio::test]
async fn running_or_exporting_a_text_card_is_invalid_and_never_reaches_the_project() {
    for active in [true, false] {
        let (_dir, state) = test_support::state().await.unwrap();
        let (cookie, _project, _folder, dashboard) = seed(&state, active).await;
        let mut ids = Vec::new();
        for card in [text(dashboard, "Read me"), heading(dashboard, "Sales")] {
            let sent = send(&state, Method::POST, URI, &cookie, card).await;
            ids.push(sent.body["id"].as_i64().unwrap());
        }
        for id in ids {
            for path in ["run", "export.csv"] {
                let uri = format!("/api/v1/widgets/{id}/{path}");
                let body = json!({ "filters": {} });
                let sent = send(&state, Method::POST, &uri, &cookie, body).await;
                assert_eq!(
                    sent.status,
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "{path} {active}"
                );
                assert_eq!(
                    sent.body,
                    json!({ "code": "invalid_input" }),
                    "{path} {active}"
                );
            }
        }
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }
}

#[tokio::test]
async fn a_viewer_without_the_folder_is_forbidden_before_the_card_kind_is_looked_at() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, _project, _folder, dashboard) = seed(&state, true).await;
    let sent = send(
        &state,
        Method::POST,
        URI,
        &cookie,
        text(dashboard, "Read me"),
    )
    .await;
    let id = sent.body["id"].as_i64().unwrap();
    let (_viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();

    let uri = format!("/api/v1/widgets/{id}/run");
    let body = json!({ "filters": {} });
    let sent = send(&state, Method::POST, &uri, &viewer_cookie, body).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(
        widgets::list(&state.pool, dashboard).await.unwrap().len(),
        1
    );
}
