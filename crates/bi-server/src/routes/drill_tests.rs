//! `POST /widgets/:id/rows` and `rows.csv` up to the engine: who may ask,
//! what the body must hold, what is refused before any database is read, and
//! how each run is logged. The rows themselves need a live database and are
//! in `drill_live_tests`.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::Click;
use bi_store::models::Role;
use bi_store::repos::widgets;
use serde_json::{Value, json};
use sqlx::SqlitePool;

use crate::query::cache::Owner;
use crate::query::filters::FilterValues;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, roles, signed_in};

/// A card with a rows source on a dashboard with a `city` filter, in folder
/// "A" of project "alpha". Returns (database id, folder id, widget id).
async fn seed(pool: &SqlitePool, rows_sql: &str, active: bool) -> (i64, i64, i64) {
    let project = fixtures::project(pool, "alpha", active).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    let filters = vec![fixtures::text_filter("city")];
    let dashboard = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    let widget = fixtures::rows_widget(pool, dashboard.id, project.id, "SELECT 1", rows_sql).await;
    (project.id, folder.id, widget.id)
}

fn body() -> Value {
    json!({ "filters": {}, "by": { "column": "city", "value": "الرياض" } })
}

fn split(second: Value) -> Value {
    let mut body = body();
    body["split"] = second;
    body
}

async fn post(state: &AppState, cookie: &str, route: &str, widget: i64, body: Value) -> Sent {
    let uri = format!("/api/v1/widgets/{widget}/{route}");
    call(state, Method::POST, &uri, cookie, Some(body))
        .await
        .unwrap()
}

async fn admin(state: &AppState) -> String {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    cookie
}

fn invalid() -> Value {
    json!({ "code": "invalid_input" })
}

#[tokio::test]
async fn a_relative_date_in_a_text_filter_is_refused_before_a_database_is_read() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let (_project, _folder, widget) = seed(&state.pool, "SELECT 1 AS city", true).await;
    let mut sent_body = body();
    sent_body["filters"] = json!({ "city": ["@day:0"] });
    for route in ["rows", "rows.csv"] {
        let sent = post(&state, &cookie, route, widget, sent_body.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{route}");
        assert_eq!(sent.body, invalid());
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_viewer_without_the_folder_is_forbidden_and_a_missing_card_is_not_found() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_project, folder, widget) = seed(&state.pool, "SELECT 1 AS city", true).await;
    for route in ["rows", "rows.csv"] {
        let sent = post(&state, &cookie, route, widget, body()).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{route}");
        assert_eq!(sent.body, json!({ "code": "forbidden" }));
        let sent = post(&state, &cookie, route, 999, body()).await;
        assert_eq!(sent.status, StatusCode::NOT_FOUND, "{route}");
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());

    // A grant on the folder is what `run` asks for, and so is all rows asks.
    fixtures::grant_folder(&state.pool, viewer.id, folder).await;
    let sent = post(&state, &cookie, "rows", widget, body()).await;
    assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE);
}

#[tokio::test]
async fn a_body_without_a_valid_by_is_refused_before_anything_runs() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let (_project, _folder, widget) = seed(&state.pool, "SELECT 1 AS city", true).await;
    let long_value = "ب".repeat(1001);
    let long_name = "c".repeat(65);
    let cases = [
        json!({ "filters": {} }),
        json!({ "by": { "column": "city", "value": "x" } }),
        json!({ "filters": {}, "by": null }),
        json!({ "filters": {}, "by": { "column": "city" } }),
        json!({ "filters": {}, "by": { "column": "city", "value": null } }),
        json!({ "filters": {}, "by": { "column": "city", "value": 5 } }),
        json!({ "filters": {}, "by": { "column": "", "value": "x" } }),
        json!({ "filters": {}, "by": { "column": long_name, "value": "x" } }),
        json!({ "filters": {}, "by": { "column": "ci\nty", "value": "x" } }),
        json!({ "filters": {}, "by": { "column": "ci\u{0}ty", "value": "x" } }),
        json!({ "filters": {}, "by": { "column": "city", "value": long_value } }),
        json!({ "filters": {}, "by": { "column": "city", "value": "x", "op": "<" } }),
        json!({ "filters": {}, "by": { "column": "city", "value": "x" }, "extra": 1 }),
        json!({ "filters": { "country": ["SA"] }, "by": { "column": "city", "value": "x" } }),
        json!({ "filters": {}, "split": { "column": "city", "value": "x" } }),
        split(json!({ "column": "status" })),
        split(json!({ "column": "status", "value": null })),
        split(json!({ "column": "", "value": "x" })),
        split(json!({ "column": "status", "value": long_value })),
        split(json!([{ "column": "status", "value": "x" }])),
    ];
    for route in ["rows", "rows.csv"] {
        for case in &cases {
            let sent = post(&state, &cookie, route, widget, case.clone()).await;
            assert_eq!(
                sent.status,
                StatusCode::UNPROCESSABLE_ENTITY,
                "{route} {case}"
            );
            assert_eq!(sent.body, invalid(), "{route} {case}");
        }
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());

    // A mark of a split chart stands for two values, and one of any other for one.
    for ok in [
        split(json!({ "column": "status", "value": "x" })),
        split(Value::Null),
    ] {
        let sent = post(&state, &cookie, "rows", widget, ok).await;
        assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE);
    }

    // The ends of both ranges are fine, and an empty value is a value.
    for (column, value) in [
        ("c".repeat(64), "ب".repeat(1000)),
        ("a".to_owned(), String::new()),
    ] {
        let ok = json!({ "filters": {}, "by": { "column": column, "value": value } });
        let sent = post(&state, &cookie, "rows", widget, ok).await;
        assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE);
    }
}

#[tokio::test]
async fn a_card_without_a_rows_source_is_not_found_and_a_text_card_is_invalid() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let plain = fixtures::sql_widget(&state.pool, dashboard.id, project.id, "SELECT 1").await;
    let note = json!({
        "dashboard_id": dashboard.id, "title": "", "chart_type": "text", "sql_query": "",
        "body": "note", "visual_config": { "x": null, "y": [] }, "position": 1,
        "width": 2, "height": 2
    });
    let sent = call(
        &state,
        Method::POST,
        "/api/v1/admin/widgets",
        &cookie,
        Some(note),
    )
    .await
    .unwrap();
    let note_id = sent.body["id"].as_i64().unwrap();

    for route in ["rows", "rows.csv"] {
        let sent = post(&state, &cookie, route, plain.id, body()).await;
        assert_eq!(sent.status, StatusCode::NOT_FOUND, "{route}");
        assert_eq!(sent.body, json!({ "code": "not_found" }));
        let sent = post(&state, &cookie, route, note_id, body()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{route}");
        assert_eq!(sent.body, invalid());
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

/// The click setting is the server's to honour, not only the board's: a card
/// whose click is off opens no rows for anyone, as one without a rows source.
#[tokio::test]
async fn a_card_whose_click_is_off_opens_no_rows() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = admin(&state).await;
    let (project, folder, widget) = seed(pool, "SELECT 1 AS city", true).await;
    let (viewer, viewer_cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, viewer.id, folder).await;
    let building = roles::role(pool, "Builders", &[(folder, true)], &[project]).await;
    let (_, builder) = roles::holder(pool, "b@x.com", building).await;
    let click = |setting: Click| async move {
        let saved = widgets::get(pool, widget).await.unwrap().widget;
        let mut input = fixtures::input_of(saved);
        input.visual_config.click = Some(setting);
        widgets::update(pool, widget, &input).await.unwrap();
    };

    click(Click::Off).await;
    for cookie in [&viewer_cookie, &builder, &admin] {
        for route in ["rows", "rows.csv"] {
            let sent = post(&state, cookie, route, widget, body()).await;
            assert_eq!(sent.status, StatusCode::NOT_FOUND, "{route}");
            assert_eq!(sent.body, json!({ "code": "not_found" }), "{route}");
        }
    }
    assert!(fixtures::query_logs(pool).await.is_empty());

    // Turned back on, the same requests reach the engine.
    click(Click::Auto).await;
    for cookie in [&viewer_cookie, &builder] {
        let sent = post(&state, cookie, "rows", widget, body()).await;
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    }
}

#[tokio::test]
async fn an_inactive_project_runs_no_rows() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let (_project, _folder, widget) = seed(&state.pool, "SELECT 1 AS city", false).await;
    let sent = post(&state, &cookie, "rows", widget, body()).await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "project_inactive" }));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn the_wrapped_query_goes_through_the_guard_and_is_logged_as_drill() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (project, _folder, widget) = seed(&state.pool, "DELETE FROM orders", true).await;
    let sent = post(&state, &cookie, "rows", widget, body()).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "sql_not_select" }));
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        logs,
        [fixtures::LogRow {
            user_id: Some(me.id),
            project_id: project,
            widget_id: Some(widget),
            source: "drill".to_owned(),
            status: "blocked".to_owned(),
            error_code: Some("sql_not_select".to_owned()),
            row_count: 0,
        }]
    );
}

#[tokio::test]
async fn a_run_that_reaches_the_engine_is_logged_drill_and_its_file_export() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let (_project, _folder, widget) = seed(&state.pool, "SELECT 1 AS city", true).await;
    for route in ["rows", "rows.csv"] {
        let sent = post(&state, &cookie, route, widget, body()).await;
        assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE, "{route}");
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    }
    let sources: Vec<_> = fixtures::query_logs(&state.pool)
        .await
        .into_iter()
        .map(|log| (log.source, log.widget_id, log.status))
        .collect();
    assert_eq!(
        sources,
        [
            ("drill".to_owned(), Some(widget), "error".to_owned()),
            ("export".to_owned(), Some(widget), "error".to_owned()),
        ]
    );
}

#[tokio::test]
async fn a_cached_run_of_the_card_never_answers_for_its_rows() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let (project, _folder, widget) = seed(&state.pool, "SELECT 1 AS city", true).await;
    let owner = Owner {
        widget_id: widget,
        dashboard_id: widgets::get(&state.pool, widget)
            .await
            .unwrap()
            .widget
            .dashboard_id,
        project_id: project,
    };
    let cached = bi_engine::limits::Output {
        chunks: vec![br#"{"columns":["c"],"rows":[["cached"]],"truncated":false}"#.to_vec()],
        rows: 1,
        truncated: false,
    };
    let (revision, key) =
        test_support::warm_widget(&state, owner, FilterValues::new(), cached).await;
    assert!(state.cache.get_at(revision, widget, &key).is_some());
    let sent = post(&state, &cookie, "rows", widget, body()).await;
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
}
