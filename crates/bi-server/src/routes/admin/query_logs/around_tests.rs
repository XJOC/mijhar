//! `GET /admin/query-logs/:id/around`: a run, and the strip of its group
//! around it.

use axum::http::StatusCode;
use serde_json::{Value, json};

use super::test_data::{DAY, Entry, World, world};

/// `count` runs of the Revenue card, oldest first.
async fn history(w: &World, count: i64) -> Vec<i64> {
    let mut ids = Vec::new();
    for ago in (1..=count).rev() {
        ids.push(w.log(w.revenue_run(ago * 60)).await);
    }
    ids
}

async fn strip(w: &World, id: i64) -> Vec<i64> {
    let body = w.ok(&format!("/{id}/around")).await;
    body["strip"]
        .as_array()
        .unwrap()
        .iter()
        .map(|tick| tick[0].as_i64().unwrap())
        .collect()
}

#[tokio::test]
async fn forty_ticks_with_the_run_in_the_middle() {
    let w = world().await;
    let ids = history(&w, 100).await;
    // Twenty before it, itself, nineteen after.
    assert_eq!(strip(&w, ids[50]).await, ids[30..70]);
}

#[tokio::test]
async fn near_an_end_the_window_stays_full() {
    let w = world().await;
    let ids = history(&w, 100).await;
    assert_eq!(strip(&w, ids[99]).await, ids[60..]);
    assert_eq!(strip(&w, ids[97]).await, ids[60..]);
    assert_eq!(strip(&w, ids[0]).await, ids[..40]);
    assert_eq!(strip(&w, ids[3]).await, ids[..40]);
}

#[tokio::test]
async fn a_short_history_is_given_whole() {
    let w = world().await;
    let ids = history(&w, 3).await;
    for id in &ids {
        assert_eq!(strip(&w, *id).await, ids);
    }
}

#[tokio::test]
async fn only_runs_of_its_own_group_are_around_a_run() {
    let w = world().await;
    let card = w.log(w.revenue_run(50)).await;
    let card_export = w
        .log(Entry {
            source: "export",
            ..w.revenue_run(40)
        })
        .await;
    let browse = Entry {
        source: "explorer",
        ..w.run(0)
    };
    let browsed = w.log(Entry { ago: 45, ..browse }).await;
    let again = w.log(Entry { ago: 30, ..browse }).await;
    let elsewhere = Entry {
        project: w.beta,
        ago: 35,
        ..browse
    };
    w.log(elsewhere).await;
    // A run whose card is gone, and an old one no period would show.
    let gone = w.log(w.run(20)).await;
    let ancient = w.log(w.revenue_run(60 * DAY)).await;

    assert_eq!(strip(&w, card).await, [ancient, card, card_export]);
    assert_eq!(strip(&w, browsed).await, [browsed, again]);
    assert_eq!(strip(&w, gone).await, [gone]);
}

#[tokio::test]
async fn the_answer_holds_the_run_and_its_group() {
    let w = world().await;
    let run = Entry {
        user: Some(w.sara.id),
        status: "timeout",
        code: Some("query_timeout"),
        ms: 10_000,
        ..w.revenue_run(60)
    };
    let id = w.log(run).await;
    let body = w.ok(&format!("/{id}/around")).await;

    assert_eq!(body["key"], json!(format!("w{}", w.revenue.id)));
    // The run exactly as the list writes it.
    assert_eq!(body["run"], w.ok("").await["runs"][0]);
    let at = body["run"]["created_at"].clone();
    assert_eq!(body["strip"], json!([[id, at, "timeout", 10_000]]));
}

#[tokio::test]
async fn an_unknown_run_is_not_found() {
    let w = world().await;
    let sent = w.get("/99/around").await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({ "code": "not_found" }));
    let sent = w.get("/first/around").await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_ne!(sent.body["code"], Value::Null);
}
