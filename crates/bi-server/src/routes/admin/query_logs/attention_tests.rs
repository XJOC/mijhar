//! The state of each group in the answer, and the order they come in.

use serde_json::{Value, json};

use super::test_data::{Entry, World, world};
use crate::test_support::fixtures;

fn keys_and_states(body: &Value) -> Vec<(String, Value)> {
    body["groups"]
        .as_array()
        .unwrap()
        .iter()
        .map(|group| {
            let key = group["key"].as_str().unwrap().to_owned();
            (key, group["state"].clone())
        })
        .collect()
}

/// Seven groups: a failing card, a slow one, a cut one, two healthy cards,
/// editor runs that all failed and a table browse cut every time.
async fn organization(w: &World) -> Vec<String> {
    let pool = &w.state.pool;
    let mut cards = Vec::new();
    for title in ["Cut", "Busy", "Quiet"] {
        let card = fixtures::widget(pool, w.dashboard, w.alpha, title, 2).await;
        cards.push(card.id);
    }
    let [cut, busy, quiet] = cards[..] else {
        unreachable!()
    };
    let broken = Entry {
        status: "error",
        code: Some("query_failed"),
        ..w.revenue_run(0)
    };
    for ago in [30, 20, 10] {
        w.log(Entry { ago, ..broken }).await;
    }
    let slow = Entry {
        project: w.beta,
        widget: Some(w.orders.id),
        ms: 6_000,
        ..w.run(50)
    };
    w.log(slow).await;
    let truncated = Entry {
        widget: Some(cut),
        status: "truncated",
        ..w.run(40)
    };
    w.log(truncated).await;
    for ago in 1..=5 {
        w.log(Entry {
            widget: Some(busy),
            ..w.run(ago)
        })
        .await;
    }
    w.log(Entry {
        widget: Some(quiet),
        ..w.run(1)
    })
    .await;
    drafts_and_browsing(w).await;

    vec![
        format!("w{}", w.revenue.id),
        format!("w{}", w.orders.id),
        format!("w{cut}"),
        format!("w{busy}"),
        format!("editor:{}", w.alpha),
        format!("explorer:{}", w.alpha),
        format!("w{quiet}"),
    ]
}

/// Three failed editor runs, and two cut table browses.
async fn drafts_and_browsing(w: &World) {
    let editor = Entry {
        source: "editor",
        status: "error",
        code: Some("query_failed"),
        ..w.run(0)
    };
    let browse = Entry {
        source: "explorer",
        status: "truncated",
        ..w.run(0)
    };
    for ago in [3, 2, 1] {
        w.log(Entry { ago, ..editor }).await;
    }
    w.log(Entry { ago: 5, ..browse }).await;
    w.log(Entry { ago: 4, ..browse }).await;
}

#[tokio::test]
async fn groups_that_need_attention_come_first_worst_first() {
    let w = world().await;
    let keys = organization(&w).await;
    let states = [
        json!("failing"),
        json!("slow"),
        json!("cut"),
        Value::Null,
        Value::Null,
        Value::Null,
        Value::Null,
    ];
    let expected: Vec<_> = keys.into_iter().zip(states).collect();
    assert_eq!(keys_and_states(&w.ok("/groups").await), expected);
}

#[tokio::test]
async fn groups_the_status_filter_leaves_out_come_last() {
    let w = world().await;
    let keys = organization(&w).await;
    let listed = keys_and_states(&w.ok("/groups?status=truncated").await);
    let first: Vec<_> = listed.iter().take(2).map(|(key, _)| key).collect();
    // The cut card, then the table browse.
    assert_eq!(first, [&keys[2], &keys[5]]);
    assert_eq!(listed[2].1, "failing");
}

#[tokio::test]
async fn a_slow_card_is_measured_against_its_databases_timeout() {
    let w = world().await;
    let orders = Entry {
        project: w.beta,
        widget: Some(w.orders.id),
        ms: 6_000,
        ..w.run(5)
    };
    w.log(orders).await;
    assert_eq!(w.ok("/groups").await["groups"][0]["state"], "slow");
    sqlx::query("UPDATE projects SET query_timeout_ms = 20000 WHERE id = ?")
        .bind(w.beta)
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(w.ok("/groups").await["groups"][0]["state"], Value::Null);
}
