//! A dashboard moved to the trash: every route answers as if it were not
//! there, the scheduler leaves it alone, and restoring it gives back the same
//! answers.

use axum::http::{Method, StatusCode};
use bi_store::repos::alerts;
use bi_store::repos::reports::{RunStatus, RunTrigger};
use serde_json::{Value, json};

use super::board::{
    Board, board, card_writes_by_id, mailed, reads_by_id, request, restore, shown, trash, visit,
    writes_by_id,
};
use crate::schedule::tick;
use crate::test_support::call;
use crate::test_support::reports::at;

/// The titles of the recent list.
async fn recent(b: &Board) -> Vec<Value> {
    let sent = request(&b.w, Method::GET, "/api/v1/me/recent", None).await;
    let items = sent.body.as_array().unwrap();
    items.iter().map(|item| item["title"].clone()).collect()
}

/// What the scheduler writes of the report and the alert.
async fn scheduled(b: &Board) -> (String, String) {
    let report: String = sqlx::query_scalar(
        "SELECT json_array(next_run_at, retry_at, retry_attempt, \
             (SELECT COUNT(*) FROM report_runs)) FROM report_schedules WHERE id = ?",
    )
    .bind(b.report)
    .fetch_one(&b.w.state.pool)
    .await
    .unwrap();
    let alert: String = sqlx::query_scalar(
        "SELECT json_array(next_check_at, retry_at, state, last_checked_at, \
             (SELECT COUNT(*) FROM alert_events)) FROM alerts WHERE id = ?",
    )
    .bind(b.alert)
    .fetch_one(&b.w.state.pool)
    .await
    .unwrap();
    (report, alert)
}

/// Every route by an id is `404`, and the public link answers as an unknown
/// one does.
async fn refused_by_id(b: &Board, routes: &[(Method, String, Option<Value>)]) {
    for (method, uri, body) in routes {
        let sent = request(&b.w, method.clone(), uri, body.clone()).await;
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::NOT_FOUND, json!({ "code": "not_found" })),
            "{method} {uri}"
        );
    }
    let page = format!("/api/v1/public/{}", b.token);
    let run = format!("{page}/widgets/{}/run", b.card);
    for (method, uri) in [(Method::GET, page), (Method::POST, run)] {
        let sent = visit(&b.w, method.clone(), &uri).await;
        assert_eq!(
            (sent.status, sent.body),
            (
                StatusCode::NOT_FOUND,
                json!({ "code": "public_link_not_found" })
            ),
            "{method} {uri}"
        );
    }
}

/// Every list and index leaves it out. The saved question on it stays.
async fn in_no_list(b: &Board) {
    for uri in [
        "/api/v1/admin/public-links".to_owned(),
        format!("/api/v1/admin/public-links?dashboard_id={}", b.dashboard),
        "/api/v1/admin/schedules".to_owned(),
        "/api/v1/admin/alerts".to_owned(),
        format!("/api/v1/admin/alerts?widget_id={}", b.card),
        "/api/v1/me/recent".to_owned(),
    ] {
        let sent = request(&b.w, Method::GET, &uri, None).await;
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::OK, json!([])),
            "{uri}"
        );
    }
    let tree = request(&b.w, Method::GET, "/api/v1/workspace/tree", None).await;
    let project = &tree.body["projects"][0];
    assert_eq!(
        (&project["dashboards"], &project["question_count"]),
        (&json!([]), &json!(1))
    );
    // The query log shows the card as one that was deleted.
    let log = request(&b.w, Method::GET, "/api/v1/admin/query-logs", None).await;
    assert_eq!(log.body["runs"][0]["card"], Value::Null, "{}", log.body);
    let found = request(&b.w, Method::GET, "/api/v1/search/index", None).await;
    assert_eq!(
        (&found.body["dashboards"], &found.body["cards"]),
        (&json!([]), &json!([]))
    );
}

#[tokio::test]
async fn gone_from_every_route_and_back_as_it_was() {
    let b = board().await;
    let before = shown(&b).await;
    assert_eq!(recent(&b).await, [json!("Filtered")]);
    let (_, log) = before
        .iter()
        .find(|(uri, _)| uri.ends_with("query-logs"))
        .unwrap();
    assert_eq!(log["runs"][0]["card"]["id"], json!(b.card));
    let kept = scheduled(&b).await;
    let routes = [reads_by_id(&b), writes_by_id(&b), card_writes_by_id(&b)].concat();
    trash(&b).await;

    refused_by_id(&b, &routes).await;
    in_no_list(&b).await;
    made_as_on_nothing(&b).await;
    // Due in every way, and the scheduler leaves it alone.
    tick(&b.w.state, at("2026-12-13 08:30:00")).await;
    tick(&b.w.state, at("2026-12-14 08:30:00")).await;
    assert_eq!(scheduled(&b).await, kept);
    assert!(b.w.mail().is_empty());

    restore(&b).await;
    assert_eq!(shown(&b).await, before);
    assert_eq!(recent(&b).await, [json!("Filtered")]);
}

/// A report and an alert cannot be made on it, with the answers a dashboard or
/// card that does not exist gets. A link is refused as on none above.
async fn made_as_on_nothing(b: &Board) {
    let there = mailed(b, b.dashboard, b.card);
    let nowhere = mailed(b, 9999, 9999);
    for (uri, on_it, on_nothing) in [
        ("/api/v1/admin/schedules", there.0, nowhere.0),
        ("/api/v1/admin/alerts", there.1, nowhere.1),
    ] {
        let on_it = request(&b.w, Method::POST, uri, Some(on_it)).await;
        let on_nothing = request(&b.w, Method::POST, uri, Some(on_nothing)).await;
        assert!(on_it.status.is_client_error(), "{uri}: {}", on_it.status);
        assert_eq!(
            (on_it.status, on_it.body),
            (on_nothing.status, on_nothing.body),
            "{uri}"
        );
    }
}

/// A send more than six hours late is written down as missed, and a due alert
/// is checked, as after any stop of the scheduler.
#[tokio::test]
async fn restored_late_a_report_is_missed_and_a_due_alert_is_checked() {
    let b = board().await;
    trash(&b).await;
    tick(&b.w.state, at("2026-12-13 08:30:00")).await;
    restore(&b).await;
    tick(&b.w.state, at("2026-12-13 14:00:01")).await;

    let runs = b.w.runs(b.report).await;
    assert_eq!(runs.len(), 2);
    assert_eq!(
        (runs[1].status, runs[1].trigger),
        (RunStatus::Missed, RunTrigger::Schedule)
    );
    let alert = alerts::get(&b.w.state.pool, b.alert).await.unwrap();
    assert_eq!(alert.last_checked_at, Some(at("2026-12-13 14:00:01")));
}

/// Cancelling by id, and stopping one's own mail from an old message, answer
/// as they did.
#[tokio::test]
async fn what_is_removed_by_its_own_id_is_removed_while_in_the_trash() {
    let b = board().await;
    let links = request(&b.w, Method::GET, "/api/v1/admin/public-links", None).await;
    let link = links.body[0]["id"].as_i64().unwrap();
    trash(&b).await;

    for uri in [
        format!("/api/v1/schedules/{}/leave", b.report),
        format!("/api/v1/alerts/{}/leave", b.alert),
    ] {
        for method in [Method::GET, Method::POST] {
            let sent = call(&b.w.state, method.clone(), &uri, &b.viewer, None)
                .await
                .unwrap();
            assert!(sent.status.is_success(), "{method} {uri}: {}", sent.status);
        }
    }
    for uri in [
        format!("/api/v1/admin/public-links/{link}"),
        format!("/api/v1/admin/schedules/{}", b.report),
        format!("/api/v1/admin/alerts/{}", b.alert),
        format!("/api/v1/me/favorites/{}", b.dashboard),
    ] {
        let sent = request(&b.w, Method::DELETE, &uri, None).await;
        assert_eq!(sent.status, StatusCode::NO_CONTENT, "{uri}: {}", sent.body);
    }
    restore(&b).await;
    for uri in [
        "/api/v1/admin/public-links",
        "/api/v1/admin/schedules",
        "/api/v1/admin/alerts",
    ] {
        let sent = request(&b.w, Method::GET, uri, None).await;
        assert_eq!(sent.body, json!([]), "{uri}");
    }
}
