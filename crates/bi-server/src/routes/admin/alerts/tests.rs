use axum::http::{Method, StatusCode};
use bi_store::models::{ChartType, ProjectPermission, Role};
use bi_store::repos::permissions;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::smtp::{Behaviour, FakeSmtp};
use crate::test_support::{self, Sent, call, fixtures, signed_in};

/// A state that can send mail, an admin, a viewer who may open the folder,
/// and a KPI card. Returns (smtp, state, admin cookie, viewer id, widget id).
async fn seed() -> (FakeSmtp, tempfile::TempDir, AppState, String, i64, i64) {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let (dir, state) = test_support::state_with_mail(smtp.config()).await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let widget = fixtures::widget_of(&state.pool, dashboard.id, ChartType::Kpi).await;
    let grant = ProjectPermission {
        user_id: viewer.id,
        project_id: project.id,
        all_folders: true,
        can_browse_tables: false,
    };
    permissions::grant_project(&state.pool, &grant).await.unwrap();
    (smtp, dir, state, cookie, viewer.id, widget.id)
}

fn body(widget: i64, recipients: &[i64]) -> Value {
    json!({
        "widget_id": widget, "name": "Cancelled today over 50", "value": {}, "op": "gt",
        "limit": "50", "filters": {}, "frequency": "hourly", "hour": null, "repeat": "once",
        "recipients": recipients,
    })
}

async fn send(state: &AppState, method: Method, uri: &str, cookie: &str, body: Option<Value>) -> Sent {
    call(state, method, uri, cookie, body).await.unwrap()
}

async fn create(state: &AppState, cookie: &str, body: Value) -> Sent {
    send(state, Method::POST, "/api/v1/admin/alerts", cookie, Some(body)).await
}

fn invalid() -> Value {
    json!({ "code": "invalid_input" })
}

#[tokio::test]
async fn an_alert_is_created_read_listed_and_deleted() {
    let (_smtp, _dir, state, cookie, viewer, widget) = seed().await;
    let sent = create(&state, &cookie, body(widget, &[viewer])).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    let id = sent.body["id"].as_i64().unwrap();
    assert_eq!(sent.body["state"], json!("new"));
    assert_eq!(sent.body["paused"], json!(false));
    assert_eq!(sent.body["limit"], json!("50"));
    assert_eq!(sent.body["value"], json!({}));
    assert_eq!(sent.body["recipients"][0]["user_id"], json!(viewer));
    assert_eq!(sent.body["recipients"][0]["left"], json!(false));
    assert!(sent.body["next_check_at"].as_str().unwrap().ends_with(":00:00"));
    assert!(sent.body.get("events").is_none());

    let uri = format!("/api/v1/admin/alerts/{id}");
    let got = send(&state, Method::GET, &uri, &cookie, None).await;
    assert_eq!(got.status, StatusCode::OK);
    assert_eq!(got.body["events"], json!([]));
    assert_eq!(got.body["name"], json!("Cancelled today over 50"));

    let listed = send(&state, Method::GET, "/api/v1/admin/alerts", &cookie, None).await;
    assert_eq!(listed.body.as_array().unwrap().len(), 1);
    let by_card = format!("/api/v1/admin/alerts?widget_id={widget}");
    let found = send(&state, Method::GET, &by_card, &cookie, None).await;
    assert_eq!(found.body.as_array().unwrap().len(), 1);
    let other = send(&state, Method::GET, "/api/v1/admin/alerts?widget_id=999", &cookie, None).await;
    assert_eq!(other.body, json!([]));

    let gone = send(&state, Method::DELETE, &uri, &cookie, None).await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT);
    let again = send(&state, Method::GET, &uri, &cookie, None).await;
    assert_eq!(again.status, StatusCode::NOT_FOUND);
    let none = send(&state, Method::DELETE, &uri, &cookie, None).await;
    assert_eq!(none.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn only_an_admin_reaches_any_alert_route() {
    let (_smtp, _dir, state, admin, viewer_id, widget) = seed().await;
    let (_viewer, cookie) = signed_in(&state.pool, "w@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let id = create(&state, &admin, body(widget, &[viewer_id])).await.body["id"]
        .as_i64()
        .unwrap();
    let routes = [
        (Method::GET, "/api/v1/admin/mail".to_owned()),
        (Method::GET, "/api/v1/admin/alerts".to_owned()),
        (Method::POST, "/api/v1/admin/alerts".to_owned()),
        (Method::POST, "/api/v1/admin/alerts/preview".to_owned()),
        (Method::POST, "/api/v1/admin/alerts/test".to_owned()),
        (Method::GET, format!("/api/v1/admin/alerts/{id}")),
        (Method::PUT, format!("/api/v1/admin/alerts/{id}")),
        (Method::DELETE, format!("/api/v1/admin/alerts/{id}")),
        (Method::POST, format!("/api/v1/admin/alerts/{id}/check")),
    ];
    for (method, uri) in routes {
        let sent = send(&state, method.clone(), &uri, &cookie, Some(body(widget, &[viewer_id]))).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri}");
        assert_eq!(sent.body, json!({ "code": "forbidden" }));
    }
}

#[tokio::test]
async fn the_mail_route_says_whether_and_how_the_server_sends() {
    let (_smtp, _dir, state, cookie, _viewer, _widget) = seed().await;
    let on = send(&state, Method::GET, "/api/v1/admin/mail", &cookie, None).await;
    assert_eq!(
        on.body,
        json!({ "configured": true, "from": "reports@example.com", "utc_offset": "+00:00" })
    );

    let (_dir2, off_state) = test_support::state().await.unwrap();
    let (_admin, off_cookie) = signed_in(&off_state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let off = send(&off_state, Method::GET, "/api/v1/admin/mail", &off_cookie, None).await;
    assert_eq!(off.body, json!({ "configured": false }));
}

#[tokio::test]
async fn without_mail_what_sends_answers_409_and_the_rest_still_works() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let widget = fixtures::widget_of(&state.pool, dashboard.id, ChartType::Kpi).await;
    let draft = body(widget.id, &[1]);
    let off = json!({ "code": "mail_not_configured" });
    for (method, uri) in [
        (Method::POST, "/api/v1/admin/alerts"),
        (Method::PUT, "/api/v1/admin/alerts/1"),
        (Method::POST, "/api/v1/admin/alerts/1/check"),
        (Method::POST, "/api/v1/admin/alerts/test"),
    ] {
        let sent = send(&state, method.clone(), uri, &cookie, Some(draft.clone())).await;
        assert_eq!(sent.status, StatusCode::CONFLICT, "{method} {uri}");
        assert_eq!(sent.body, off, "{method} {uri}");
    }
    let listed = send(&state, Method::GET, "/api/v1/admin/alerts", &cookie, None).await;
    assert_eq!(listed.status, StatusCode::OK);
    let deleted = send(&state, Method::DELETE, "/api/v1/admin/alerts/1", &cookie, None).await;
    assert_eq!(deleted.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_body_that_breaks_a_rule_is_invalid_input_and_stores_nothing() {
    let (_smtp, _dir, state, cookie, viewer, widget) = seed().await;
    let table = fixtures::widget_of(
        &state.pool,
        fixtures::dashboard(&state.pool, 1, "T").await.id,
        ChartType::Table,
    )
    .await;
    let text = fixtures::widget_of(
        &state.pool,
        fixtures::dashboard(&state.pool, 1, "X").await.id,
        ChartType::Text,
    )
    .await;
    let bar = fixtures::widget_of(
        &state.pool,
        fixtures::dashboard(&state.pool, 1, "B").await.id,
        ChartType::Bar,
    )
    .await;
    let with = |change: fn(&mut Value)| {
        let mut draft = body(widget, &[viewer]);
        change(&mut draft);
        draft
    };
    let cases: Vec<(&str, Value)> = vec![
        ("blank name", with(|d| d["name"] = json!("   "))),
        ("long name", with(|d| d["name"] = json!("x".repeat(121)))),
        ("gt without limit", with(|d| d["limit"] = Value::Null)),
        ("limit not a number", with(|d| d["limit"] = json!("fifty"))),
        ("limit with exponent", with(|d| d["limit"] = json!("1e3"))),
        ("hourly with an hour", with(|d| d["hour"] = json!(3))),
        ("daily without an hour", with(|d| d["frequency"] = json!("daily"))),
        (
            "daily with hour 24",
            with(|d| {
                d["frequency"] = json!("daily");
                d["hour"] = json!(24);
            }),
        ),
        ("rows on a kpi", with(|d| { d["op"] = json!("rows"); d["limit"] = Value::Null; })),
        ("a column on a kpi", with(|d| d["value"] = json!({ "column": "a", "pick": "sum" }))),
        ("an unknown pick", with(|d| d["value"] = json!({ "column": "a", "pick": "avg" }))),
        ("unknown field", with(|d| d["extra"] = json!(1))),
        ("no recipients", with(|d| d["recipients"] = json!([]))),
        ("duplicate recipients", body(widget, &[viewer, viewer])),
        ("unknown recipient", body(widget, &[999])),
        ("a filter the board lacks", with(|d| d["filters"] = json!({ "city": ["x"] }))),
        ("a relative date in a text filter", with(|d| d["filters"] = json!({ "city": ["@day:1"] }))),
        ("a text card", body(text.id, &[viewer])),
        (
            "a bar card without a column",
            json!({
                "widget_id": bar.id, "name": "n", "value": {}, "op": "gt", "limit": "1",
                "filters": {}, "frequency": "hourly", "hour": null, "repeat": "once",
                "recipients": [viewer],
            }),
        ),
        (
            "a table with rows and a limit",
            json!({
                "widget_id": table.id, "name": "n", "value": {}, "op": "rows", "limit": "1",
                "filters": {}, "frequency": "hourly", "hour": null, "repeat": "once",
                "recipients": [viewer],
            }),
        ),
    ];
    for (label, draft) in cases {
        let sent = create(&state, &cookie, draft).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{label}");
        assert_eq!(sent.body, invalid(), "{label}");
    }
    let missing = create(&state, &cookie, body(9999, &[viewer])).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
    let none = send(&state, Method::GET, "/api/v1/admin/alerts", &cookie, None).await;
    assert_eq!(none.body, json!([]));
}

#[tokio::test]
async fn a_table_alert_and_a_column_alert_take_what_the_contract_says() {
    let (_smtp, _dir, state, cookie, viewer, _widget) = seed().await;
    let dashboard = fixtures::dashboard(&state.pool, 1, "T").await;
    let table = fixtures::widget_of(&state.pool, dashboard.id, ChartType::Table).await;
    let rows = json!({
        "widget_id": table.id, "name": "Rows appear", "value": {}, "op": "rows", "limit": null,
        "filters": {}, "frequency": "daily", "hour": 9, "repeat": "daily", "recipients": [viewer],
    });
    let sent = create(&state, &cookie, rows).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    assert_eq!(sent.body["limit"], Value::Null);
    assert_eq!(sent.body["hour"], json!(9));
    let column = json!({
        "widget_id": table.id, "name": "Revenue sum", "value": { "column": "revenue", "pick": "sum" },
        "op": "lt", "limit": "1000.50", "filters": {}, "frequency": "hourly", "hour": null,
        "repeat": "once", "recipients": [viewer],
    });
    let sent = create(&state, &cookie, column).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    assert_eq!(sent.body["value"], json!({ "column": "revenue", "pick": "sum" }));
}

#[tokio::test]
async fn a_recipient_who_may_not_run_the_card_is_recipient_forbidden() {
    let (_smtp, _dir, state, cookie, viewer, widget) = seed().await;
    let (stranger, _) = signed_in(&state.pool, "s@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let sent = create(&state, &cookie, body(widget, &[viewer, stranger.id])).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "recipient_forbidden" }));

    bi_store::repos::users::update(&state.pool, viewer, Role::Viewer, false)
        .await
        .unwrap();
    let off = create(&state, &cookie, body(widget, &[viewer])).await;
    assert_eq!(off.body, json!({ "code": "recipient_forbidden" }));
}

#[tokio::test]
async fn more_than_fifty_recipients_is_a_conflict() {
    let (_smtp, _dir, state, cookie, _viewer, widget) = seed().await;
    let ids: Vec<i64> = (1..=51).collect();
    let sent = create(&state, &cookie, body(widget, &ids)).await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "conflict" }));
}

#[tokio::test]
async fn an_update_keeps_who_left_and_can_pause_and_resume() {
    let (_smtp, _dir, state, cookie, viewer, widget) = seed().await;
    let id = create(&state, &cookie, body(widget, &[viewer])).await.body["id"]
        .as_i64()
        .unwrap();
    bi_store::repos::alerts::leave(&state.pool, id, viewer).await.unwrap();

    let uri = format!("/api/v1/admin/alerts/{id}");
    let mut draft = body(widget, &[viewer]);
    draft["paused"] = json!(true);
    draft["name"] = json!("Renamed");
    let paused = send(&state, Method::PUT, &uri, &cookie, Some(draft.clone())).await;
    assert_eq!(paused.status, StatusCode::OK);
    assert_eq!(paused.body["paused"], json!(true));
    assert_eq!(paused.body["next_check_at"], Value::Null);
    assert_eq!(paused.body["name"], json!("Renamed"));
    assert_eq!(paused.body["recipients"][0]["left"], json!(true));

    draft["paused"] = json!(false);
    let resumed = send(&state, Method::PUT, &uri, &cookie, Some(draft)).await;
    assert_ne!(resumed.body["next_check_at"], Value::Null);
    let missing = send(&state, Method::PUT, "/api/v1/admin/alerts/999", &cookie, Some(body(widget, &[viewer]))).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_recipient_stops_the_alert_for_themselves_only() {
    let (_smtp, _dir, state, admin, viewer, widget) = seed().await;
    let id = create(&state, &admin, body(widget, &[viewer])).await.body["id"]
        .as_i64()
        .unwrap();
    let cookie = format!("mijhar_session=test-session-{viewer}");
    let uri = format!("/api/v1/alerts/{id}/leave");
    let name = send(&state, Method::GET, &uri, &cookie, None).await;
    assert_eq!(name.body, json!({ "name": "Cancelled today over 50" }));
    let left = send(&state, Method::POST, &uri, &cookie, None).await;
    assert_eq!(left.status, StatusCode::NO_CONTENT);
    let again = send(&state, Method::POST, &uri, &cookie, None).await;
    assert_eq!(again.status, StatusCode::NO_CONTENT);
    let detail = send(&state, Method::GET, &format!("/api/v1/admin/alerts/{id}"), &admin, None).await;
    assert_eq!(detail.body["recipients"][0]["left"], json!(true));

    // The admin is not a recipient, and an anonymous caller has no session.
    let not_one = send(&state, Method::POST, &uri, &admin, None).await;
    assert_eq!(not_one.status, StatusCode::NOT_FOUND);
    let none = send(&state, Method::GET, "/api/v1/alerts/999/leave", &cookie, None).await;
    assert_eq!(none.status, StatusCode::NOT_FOUND);
    let anonymous = send(&state, Method::POST, &uri, "", None).await;
    assert_eq!(anonymous.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn the_dashboard_shows_alert_counts_to_the_admin_and_to_nobody_else() {
    let (_smtp, _dir, state, admin, viewer, widget) = seed().await;
    let first = create(&state, &admin, body(widget, &[viewer])).await.body["id"].as_i64().unwrap();
    create(&state, &admin, body(widget, &[viewer])).await;
    let record = bi_store::repos::alerts::CheckRecord {
        state: bi_store::repos::alerts::State::Met,
        state_changed: true,
        checked_at: Default::default(),
        value: None,
        error_code: None,
        sent_at: None,
        retry: None,
        events: vec![],
    };
    bi_store::repos::alerts::record(&state.pool, first, &record).await.unwrap();

    let dashboard: i64 = sqlx::query_scalar("SELECT dashboard_id FROM widgets WHERE id = ?")
        .bind(widget)
        .fetch_one(&state.pool)
        .await
        .unwrap();
    let uri = format!("/api/v1/dashboards/{dashboard}");
    let seen = send(&state, Method::GET, &uri, &admin, None).await;
    assert_eq!(seen.body["widgets"][0]["alerts"], json!({ "count": 2, "met": 1, "failed": 0 }));

    let viewer_cookie = format!("mijhar_session=test-session-{viewer}");
    let theirs = send(&state, Method::GET, &uri, &viewer_cookie, None).await;
    assert_eq!(theirs.status, StatusCode::OK);
    assert!(theirs.body["widgets"][0].get("alerts").is_none());
}

#[tokio::test]
async fn a_card_without_alerts_shows_zeros() {
    let (_smtp, _dir, state, admin, _viewer, widget) = seed().await;
    let dashboard: i64 = sqlx::query_scalar("SELECT dashboard_id FROM widgets WHERE id = ?")
        .bind(widget)
        .fetch_one(&state.pool)
        .await
        .unwrap();
    let seen = send(&state, Method::GET, &format!("/api/v1/dashboards/{dashboard}"), &admin, None).await;
    assert_eq!(seen.body["widgets"][0]["alerts"], json!({ "count": 0, "met": 0, "failed": 0 }));
}
