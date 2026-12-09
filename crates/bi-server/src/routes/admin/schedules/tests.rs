use axum::http::{Method, StatusCode};
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::reports::{self as stored, RunStatus, RunTrigger};
use serde_json::{Value, json};

use crate::test_support::reports::{Db, World, world};
use crate::test_support::{Sent, call};

/// A world with a dashboard of a number card and a table card.
async fn seed() -> (World, i64, Vec<i64>) {
    let w = world(Db::Unconfigured, 2).await;
    let dashboard = w.dashboard(Vec::new()).await.id;
    let mut cards = Vec::new();
    for (kind, title) in [(ChartType::Kpi, "Revenue"), (ChartType::Table, "Orders")] {
        let card = w
            .card(dashboard, kind, title, "SELECT 1", VisualConfig::default())
            .await;
        cards.push(card.id);
    }
    (w, dashboard, cards)
}

fn body(dashboard: i64, recipients: &[i64]) -> Value {
    json!({
        "dashboard_id": dashboard, "name": "Weekly sales", "cadence": "weekly",
        "weekdays": [0], "month_day": null, "hour": 8, "filters": {},
        "hidden_widgets": [], "recipients": recipients,
    })
}

async fn send(w: &World, method: Method, uri: &str, body: Option<Value>) -> Sent {
    call(&w.state, method, uri, &w.admin_cookie, body)
        .await
        .unwrap()
}

async fn create(w: &World, body: Value) -> Sent {
    send(w, Method::POST, "/api/v1/admin/schedules", Some(body)).await
}

fn invalid() -> Value {
    json!({ "code": "invalid_input" })
}

#[tokio::test]
async fn a_report_is_created_read_listed_and_deleted() {
    let (w, dashboard, _) = seed().await;
    let made = create(&w, body(dashboard, &w.viewer_ids())).await;
    assert_eq!(made.status, StatusCode::CREATED, "{}", made.body);
    let id = made.body["id"].as_i64().unwrap();
    assert_eq!(made.body["weekdays"], json!([0]));
    assert_eq!(made.body["cadence"], json!("weekly"));
    assert_eq!(made.body["paused"], json!(false));
    assert_eq!(made.body["last_run"], Value::Null);
    assert_eq!(made.body["recipients"][0]["left"], json!(false));
    assert!(
        made.body["next_run_at"]
            .as_str()
            .unwrap()
            .ends_with("08:00:00")
    );
    assert!(made.body.get("runs").is_none());

    let uri = format!("/api/v1/admin/schedules/{id}");
    let got = send(&w, Method::GET, &uri, None).await;
    assert_eq!(
        (got.status, &got.body["runs"]),
        (StatusCode::OK, &json!([]))
    );
    let listed = send(&w, Method::GET, "/api/v1/admin/schedules", None).await;
    assert_eq!(listed.body.as_array().unwrap().len(), 1);

    let gone = send(&w, Method::DELETE, &uri, None).await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT);
    assert_eq!(
        send(&w, Method::GET, &uri, None).await.status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        send(&w, Method::DELETE, &uri, None).await.status,
        StatusCode::NOT_FOUND
    );
}

/// `body` with `edits` applied: key and value pairs.
fn edited(dashboard: i64, ids: &[i64], edits: &[(&str, Value)]) -> Value {
    let mut draft = body(dashboard, ids);
    for (key, value) in edits {
        draft[*key] = value.clone();
    }
    draft
}

#[tokio::test]
async fn the_days_must_fit_the_cadence_and_the_hour_the_clock() {
    let (w, dashboard, _) = seed().await;
    let ids = w.viewer_ids();
    let monthly = |extra: &[(&str, Value)]| {
        let mut edits = vec![("cadence", json!("monthly")), ("weekdays", json!([]))];
        edits.extend_from_slice(extra);
        edited(dashboard, &ids, &edits)
    };
    let bad = [
        edited(dashboard, &ids, &[("name", json!("  "))]),
        edited(dashboard, &ids, &[("name", json!("x".repeat(121)))]),
        edited(dashboard, &ids, &[("weekdays", json!([0, 1]))]),
        edited(dashboard, &ids, &[("weekdays", json!([]))]),
        edited(dashboard, &ids, &[("weekdays", json!([7]))]),
        edited(dashboard, &ids, &[("month_day", json!(3))]),
        edited(dashboard, &ids, &[("hour", json!(24))]),
        edited(dashboard, &ids, &[("hour", json!(-1))]),
        edited(dashboard, &ids, &[("cadence", json!("monthly"))]),
        monthly(&[]),
        monthly(&[("month_day", json!(29))]),
        monthly(&[("month_day", json!(0))]),
        edited(
            dashboard,
            &ids,
            &[("cadence", json!("daily")), ("weekdays", json!([]))],
        ),
        edited(dashboard, &ids, &[("cadence", json!("yearly"))]),
        edited(dashboard, &ids, &[("extra", json!(1))]),
    ];
    for draft in bad {
        let sent = create(&w, draft.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{draft}");
        assert_eq!(sent.body, invalid(), "{draft}");
    }
    let weekdays = json!([0, 1, 2, 3, 4]);
    for good in [
        edited(
            dashboard,
            &ids,
            &[("cadence", json!("daily")), ("weekdays", weekdays)],
        ),
        monthly(&[("month_day", json!(-1))]),
        monthly(&[("month_day", json!(28))]),
    ] {
        assert_eq!(
            create(&w, good.clone()).await.status,
            StatusCode::CREATED,
            "{good}"
        );
    }
}

#[tokio::test]
async fn the_cards_and_filters_must_belong_to_the_dashboard() {
    let (w, dashboard, cards) = seed().await;
    let ids = w.viewer_ids();
    let with = |key: &str, value: Value| {
        let mut draft = body(dashboard, &ids);
        draft[key] = value;
        draft
    };
    for draft in [
        // A card that is not on the dashboard, and a repeat.
        with("hidden_widgets", json!([99_999])),
        with("hidden_widgets", json!([cards[0], cards[0]])),
        // Every query card hidden leaves nothing to send.
        with("hidden_widgets", json!(cards)),
        with("filters", json!({ "country": ["SA"] })),
        with("filters", json!({ "country": ["@day:1"] })),
    ] {
        let sent = create(&w, draft.clone()).await;
        assert_eq!(sent.body, invalid(), "{draft}");
    }
    let one_hidden = create(&w, with("hidden_widgets", json!([cards[0]]))).await;
    assert_eq!(one_hidden.status, StatusCode::CREATED);
    assert_eq!(one_hidden.body["hidden_widgets"], json!([cards[0]]));
    let missing = create(&w, body(99_999, &ids)).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn relative_dates_are_taken_in_a_date_filter_only() {
    let w = world(Db::Unconfigured, 1).await;
    let mut from = crate::test_support::fixtures::text_filter("from");
    from.kind = bi_store::json_fields::FilterKind::Date;
    from.multiple = false;
    let dashboard = w
        .dashboard(vec![
            from,
            crate::test_support::fixtures::text_filter("city"),
        ])
        .await
        .id;
    w.card(
        dashboard,
        ChartType::Kpi,
        "Revenue",
        "SELECT 1",
        VisualConfig::default(),
    )
    .await;
    let mut draft = body(dashboard, &w.viewer_ids());
    draft["filters"] = json!({ "from": ["@day:7"], "city": ["Riyadh"] });
    assert_eq!(create(&w, draft.clone()).await.status, StatusCode::CREATED);
    draft["filters"] = json!({ "city": ["@day:7"] });
    assert_eq!(create(&w, draft.clone()).await.body, invalid());
    draft["filters"] = json!({ "from": ["@day:999"] });
    assert_eq!(create(&w, draft).await.body, invalid());
}

#[tokio::test]
async fn recipients_are_one_to_fifty_active_and_allowed_to_run_every_card() {
    let (w, dashboard, _) = seed().await;
    let ids = w.viewer_ids();
    let with = |recipients: Value| {
        let mut draft = body(dashboard, &ids);
        draft["recipients"] = recipients;
        draft
    };
    assert_eq!(create(&w, with(json!([]))).await.body, invalid());
    assert_eq!(
        create(&w, with(json!([ids[0], ids[0]]))).await.body,
        invalid()
    );
    assert_eq!(create(&w, with(json!([99_999]))).await.body, invalid());
    let many: Vec<i64> = (1000..1051).collect();
    assert_eq!(
        create(&w, with(json!(many))).await.status,
        StatusCode::CONFLICT
    );

    // A viewer with no grant on the project may not run its cards.
    let stranger = bi_store::repos::users::create(
        &w.state.pool,
        "s@x.com",
        "S",
        bi_store::models::Role::Viewer,
    )
    .await
    .unwrap();
    let denied = create(&w, with(json!([ids[0], stranger.id]))).await;
    assert_eq!(denied.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(denied.body, json!({ "code": "recipient_forbidden" }));
    // And one who is deactivated.
    sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
        .bind(ids[1])
        .execute(&w.state.pool)
        .await
        .unwrap();
    let off = create(&w, with(json!([ids[1]]))).await;
    assert_eq!(off.body, json!({ "code": "recipient_forbidden" }));
}

#[tokio::test]
async fn an_update_replaces_the_report_keeps_who_left_and_moves_the_next_time() {
    let (w, dashboard, _) = seed().await;
    let ids = w.viewer_ids();
    let made = create(&w, body(dashboard, &ids)).await;
    let id = made.body["id"].as_i64().unwrap();
    stored::leave(&w.state.pool, id, ids[0]).await.unwrap();
    let uri = format!("/api/v1/admin/schedules/{id}");

    let mut next = body(dashboard, &ids);
    next["name"] = json!("Renamed");
    next["hour"] = json!(9);
    let updated = send(&w, Method::PUT, &uri, Some(next.clone())).await;
    assert_eq!(updated.status, StatusCode::OK, "{}", updated.body);
    assert_eq!(updated.body["name"], json!("Renamed"));
    let who: Vec<bool> = updated.body["recipients"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["left"].as_bool().unwrap())
        .collect();
    assert_eq!(who.iter().filter(|left| **left).count(), 1);
    assert!(
        updated.body["next_run_at"]
            .as_str()
            .unwrap()
            .ends_with("09:00:00")
    );

    next["paused"] = json!(true);
    let paused = send(&w, Method::PUT, &uri, Some(next.clone())).await;
    assert_eq!(
        (
            paused.body["paused"].clone(),
            paused.body["next_run_at"].clone()
        ),
        (json!(true), Value::Null)
    );
    let missing = send(&w, Method::PUT, "/api/v1/admin/schedules/99999", Some(next)).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn without_mail_what_sends_is_refused_and_the_rest_works() {
    let (mut w, dashboard, _) = seed().await;
    let made = create(&w, body(dashboard, &w.viewer_ids())).await;
    let id = made.body["id"].as_i64().unwrap();
    let mut config = w.state.config.as_ref().clone();
    config.mail = None;
    w.state.config = std::sync::Arc::new(config);
    let draft = body(dashboard, &w.viewer_ids());
    let uri = format!("/api/v1/admin/schedules/{id}");
    let refused = json!({ "code": "mail_not_configured" });
    for (method, path, payload) in [
        (
            Method::POST,
            "/api/v1/admin/schedules".to_owned(),
            Some(draft.clone()),
        ),
        (Method::PUT, uri.clone(), Some(draft.clone())),
        (Method::POST, format!("{uri}/send"), None),
        (
            Method::POST,
            "/api/v1/admin/schedules/test".to_owned(),
            Some(draft.clone()),
        ),
    ] {
        let sent = send(&w, method.clone(), &path, payload).await;
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::CONFLICT, refused.clone()),
            "{method} {path}"
        );
    }
    assert_eq!(
        send(&w, Method::GET, &uri, None).await.status,
        StatusCode::OK
    );
    let preview = send(
        &w,
        Method::POST,
        "/api/v1/admin/schedules/preview",
        Some(draft),
    )
    .await;
    assert_eq!(preview.status, StatusCode::OK);
    assert_eq!(
        send(&w, Method::DELETE, &uri, None).await.status,
        StatusCode::NO_CONTENT
    );
}

#[tokio::test]
async fn preview_draws_the_message_and_test_mails_the_admin_alone() {
    let (w, dashboard, _) = seed().await;
    let draft = body(dashboard, &w.viewer_ids());
    let preview = send(
        &w,
        Method::POST,
        "/api/v1/admin/schedules/preview",
        Some(draft.clone()),
    )
    .await;
    assert_eq!(preview.status, StatusCode::OK, "{}", preview.body);
    let html = preview.body["html"].as_str().unwrap();
    // The cards cannot be read here, and the message says so.
    assert!(html.contains("تعذّرت وقت الإرسال"), "{html}");
    assert!(
        preview.body["subject"]
            .as_str()
            .unwrap()
            .starts_with("Weekly sales: ")
    );
    assert!(preview.body["preheader"].is_string());
    assert!(w.mail().is_empty());

    let test = send(
        &w,
        Method::POST,
        "/api/v1/admin/schedules/test",
        Some(draft),
    )
    .await;
    assert_eq!(test.status, StatusCode::NO_CONTENT);
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.mail()[0].to, ["a@x.com"]);
    assert!(w.mail()[0].part("text/html").contains("Revenue"));
}

#[tokio::test]
async fn a_manual_send_answers_at_once_and_runs_in_the_background() {
    let (w, dashboard, _) = seed().await;
    let made = create(&w, body(dashboard, &w.viewer_ids())).await;
    let id = made.body["id"].as_i64().unwrap();
    let before = w.get(id).await;
    let uri = format!("/api/v1/admin/schedules/{id}/send");
    let sent = send(&w, Method::POST, &uri, None).await;
    assert_eq!(sent.status, StatusCode::ACCEPTED, "{}", sent.body);
    let run_id = sent.body["run_id"].as_i64().unwrap();

    // The run is written before the answer, and ends on its own.
    for _ in 0..200 {
        let run = stored::run(&w.state.pool, id, run_id).await.unwrap();
        if run.status != RunStatus::Sending {
            assert_eq!(run.trigger, RunTrigger::Manual);
            assert_eq!(run.error_code.as_deref(), Some("report_all_cards_failed"));
            assert_eq!(w.get(id).await.next_run_at, before.next_run_at);
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
    }
    panic!("the send never ended");
}

#[tokio::test]
async fn a_second_send_waits_for_the_first_unless_it_was_lost_long_ago() {
    let (w, dashboard, _) = seed().await;
    let report = w.report(dashboard, "2026-12-20 08:00:00", |_| {}).await;
    let uri = format!("/api/v1/admin/schedules/{}/send", report.id);
    let stuck = w
        .open_run(report.id, RunTrigger::Manual, "2026-12-01 00:00:00")
        .await;
    // A run that began two weeks ago never finished: it blocks nothing.
    let started = send(&w, Method::POST, &uri, None).await;
    assert_eq!(started.status, StatusCode::ACCEPTED);
    assert_ne!(started.body["run_id"].as_i64().unwrap(), stuck);

    let now = crate::dates::now();
    let fresh = w
        .open_run(
            report.id,
            RunTrigger::Manual,
            &now.format("%Y-%m-%d %H:%M:%S").to_string(),
        )
        .await;
    let busy = send(&w, Method::POST, &uri, None).await;
    assert_eq!(busy.status, StatusCode::CONFLICT);
    w.close_run(fresh, RunStatus::Sent, "2026-12-13 08:00:00")
        .await;
}

#[tokio::test]
async fn the_detail_lists_the_last_twenty_runs_and_how_it_arrived_draws_one() {
    let (w, dashboard, _) = seed().await;
    let report = w.report(dashboard, "2026-12-20 08:00:00", |_| {}).await;
    let other = w.report(dashboard, "2026-12-20 08:00:00", |_| {}).await;
    let mut last = 0;
    for day in 1..=25 {
        last = w
            .open_run(
                report.id,
                RunTrigger::Schedule,
                &format!("2026-11-{day:02} 08:00:00"),
            )
            .await;
        w.close_run(last, RunStatus::Sent, &format!("2026-11-{day:02} 08:00:09"))
            .await;
    }
    let uri = format!("/api/v1/admin/schedules/{}", report.id);
    let got = send(&w, Method::GET, &uri, None).await;
    let runs = got.body["runs"].as_array().unwrap();
    assert_eq!(runs.len(), 20);
    assert_eq!(runs[0]["id"], json!(last));
    assert_eq!(got.body["last_run"]["id"], json!(last));
    assert_eq!(runs[0]["status"], json!("sent"));

    let html = send(&w, Method::GET, &format!("{uri}/runs/{last}/html"), None).await;
    assert_eq!(html.status, StatusCode::OK, "{}", html.body);
    assert!(html.body["html"].as_str().unwrap().contains("Revenue"));
    let foreign = format!("/api/v1/admin/schedules/{}/runs/{last}/html", other.id);
    assert_eq!(
        send(&w, Method::GET, &foreign, None).await.status,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn a_recipient_stops_the_report_from_the_page_the_mail_links_to() {
    let (w, dashboard, _) = seed().await;
    let ids = w.viewer_ids();
    let report = w
        .report(dashboard, "2026-12-20 08:00:00", |r| {
            r.recipients = vec![ids[0]]
        })
        .await;
    let cookie = |n: i64| format!("mijhar_session=test-session-{n}");
    let uri = format!("/api/v1/schedules/{}/leave", report.id);
    let seen = call(&w.state, Method::GET, &uri, &cookie(ids[0]), None)
        .await
        .unwrap();
    assert_eq!(
        (seen.status, seen.body),
        (StatusCode::OK, json!({ "name": "Weekly sales" }))
    );
    let stranger = call(&w.state, Method::GET, &uri, &cookie(ids[1]), None)
        .await
        .unwrap();
    assert_eq!(stranger.status, StatusCode::NOT_FOUND);
    let stranger = call(&w.state, Method::POST, &uri, &cookie(ids[1]), None)
        .await
        .unwrap();
    assert_eq!(stranger.status, StatusCode::NOT_FOUND);

    let done = call(&w.state, Method::POST, &uri, &cookie(ids[0]), None)
        .await
        .unwrap();
    assert_eq!(done.status, StatusCode::NO_CONTENT);
    let again = call(&w.state, Method::POST, &uri, &cookie(ids[0]), None)
        .await
        .unwrap();
    assert_eq!(again.status, StatusCode::NO_CONTENT);
    let who = stored::recipients(&w.state.pool, report.id).await.unwrap();
    assert!(who[0].left_at.is_some());
    let nothing = call(
        &w.state,
        Method::POST,
        "/api/v1/schedules/99999/leave",
        &cookie(ids[0]),
        None,
    )
    .await
    .unwrap();
    assert_eq!(nothing.status, StatusCode::NOT_FOUND);
}
