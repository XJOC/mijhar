//! `GET /admin/query-logs/groups`: the figures of each card and of each kind
//! of run without one, their strips, and the counts behind the filter menus.

use axum::http::StatusCode;
use serde_json::{Map, Value, json};

use super::test_data::{DAY, Entry, HOUR, World, world};
use crate::dates;

/// The groups `query` answers with, by key.
async fn groups(w: &World, query: &str) -> Map<String, Value> {
    let body = w.ok(&format!("/groups{query}")).await;
    body["groups"]
        .as_array()
        .unwrap()
        .iter()
        .map(|group| (group["key"].as_str().unwrap().to_owned(), group.clone()))
        .collect()
}

/// A stored time, `ago` seconds before the world's.
fn at(w: &World, ago: i64) -> Value {
    json!(dates::timestamp(dates::plus_seconds(w.now, -ago)))
}

/// A card's runs: three ok (one truncated), an error, two timeouts since the
/// last success.
pub async fn revenue_history(w: &World) -> Vec<i64> {
    let run = w.revenue_run(0);
    let failed = Entry {
        status: "error",
        code: Some("query_failed"),
        ..run
    };
    let timed_out = Entry {
        status: "timeout",
        code: Some("query_timeout"),
        ms: 10_000,
        user: Some(w.omar.id),
        ..run
    };
    let entries = [
        Entry {
            ago: 600,
            ms: 200,
            user: Some(w.sara.id),
            ..run
        },
        Entry { ago: 500, ..failed },
        Entry {
            ago: 400,
            ms: 300,
            status: "truncated",
            source: "export",
            user: Some(w.sara.id),
            ..run
        },
        Entry {
            ago: 300,
            ms: 101,
            source: "public",
            ..run
        },
        Entry {
            ago: 200,
            ..timed_out
        },
        Entry {
            ago: 100,
            source: "drill",
            ..timed_out
        },
    ];
    let mut ids = Vec::new();
    for entry in entries {
        ids.push(w.log(entry).await);
    }
    ids
}

#[tokio::test]
async fn a_card_group_carries_its_figures() {
    let w = world().await;
    let ids = revenue_history(&w).await;
    let all = groups(&w, "").await;
    assert_eq!(all.len(), 1);
    let group = &all[&format!("w{}", w.revenue.id)];

    let figures = [
        ("runs", json!(6)),
        ("failed", json!(3)),
        ("errors", json!(1)),
        ("timeouts", json!(2)),
        ("truncated", json!(1)),
        // Of the three runs that gave a result: 200, 300 and 101 ms.
        ("avg_ok_ms", json!(200)),
        ("max_ms", json!(10_000)),
        ("users", json!(2)),
        (
            "sources",
            json!({ "dashboard": 3, "drill": 1, "export": 1, "public": 1 }),
        ),
        (
            "error_codes",
            json!({ "query_failed": 1, "query_timeout": 2 }),
        ),
        ("last_run_at", at(&w, 100)),
        ("last_ok_at", at(&w, 300)),
        ("last_failure_at", at(&w, 100)),
        ("last_timeout_at", at(&w, 100)),
        ("streak", json!(2)),
        ("streak_started_at", at(&w, 200)),
        ("matches_status", json!(true)),
        ("source", Value::Null),
    ];
    for (name, expected) in figures {
        assert_eq!(group[name], expected, "{name}");
    }
    assert_eq!(group["card"]["title"], "Revenue");
    assert_eq!(group["card"]["folder_name"], "Sales");
    assert_eq!(
        group["project"],
        json!({ "id": w.alpha, "name": "alpha", "query_timeout_ms": 10_000 })
    );
    let strip = group["strip"].as_array().unwrap();
    assert_eq!(strip.len(), 6);
    // Oldest first, as the strip is drawn.
    assert_eq!(strip[0], json!([ids[0], at(&w, 600), "ok", 200]));
    assert_eq!(strip[5], json!([ids[5], at(&w, 100), "timeout", 10_000]));
}

#[tokio::test]
async fn a_group_that_never_failed_or_never_succeeded_leaves_nulls() {
    let w = world().await;
    w.log(w.revenue_run(60)).await;
    let blocked = Entry {
        project: w.beta,
        widget: Some(w.orders.id),
        status: "blocked",
        code: Some("sql_not_select"),
        ..w.run(60)
    };
    w.log(blocked).await;
    let all = groups(&w, "").await;

    let fine = &all[&format!("w{}", w.revenue.id)];
    for name in ["last_failure_at", "last_timeout_at", "streak_started_at"] {
        assert_eq!(fine[name], Value::Null, "{name}");
    }
    assert_eq!((&fine["streak"], &fine["users"]), (&json!(0), &json!(0)));
    assert_eq!(fine["error_codes"], json!({}));

    let broken = &all[&format!("w{}", w.orders.id)];
    assert_eq!(broken["last_ok_at"], Value::Null);
    assert_eq!(broken["avg_ok_ms"], Value::Null);
    assert_eq!(broken["streak"], 1);
}

#[tokio::test]
async fn runs_without_a_card_group_by_kind_and_database() {
    let w = world().await;
    let sources = [
        "dashboard",
        "explorer",
        "editor",
        "export",
        "drill",
        "public",
        "schedule",
        "alert",
    ];
    for (ago, source) in (1..).zip(sources) {
        w.log(Entry {
            source,
            ..w.run(ago)
        })
        .await;
    }
    let browse = Entry {
        source: "explorer",
        project: w.beta,
        ..w.run(1)
    };
    w.log(browse).await;
    let all = groups(&w, "").await;

    let (alpha, beta) = (w.alpha, w.beta);
    let expected = [
        (format!("explorer:{alpha}"), "explorer", 1),
        (format!("export:{alpha}"), "export", 1),
        (format!("editor:{alpha}"), "editor", 1),
        // dashboard, drill, public, schedule and alert.
        (format!("deleted:{alpha}"), "dashboard", 5),
        (format!("explorer:{beta}"), "explorer", 1),
    ];
    assert_eq!(all.len(), expected.len(), "{:?}", all.keys());
    for (key, source, runs) in expected {
        let group = &all[&key];
        assert_eq!(group["source"], source, "{key}");
        assert_eq!(group["runs"], runs, "{key}");
        assert_eq!(group["card"], Value::Null, "{key}");
        assert!(group["project"]["id"].is_i64(), "{key}");
    }
}

#[tokio::test]
async fn the_status_filter_marks_groups_and_leaves_their_figures_whole() {
    let w = world().await;
    revenue_history(&w).await;
    let orders = Entry {
        project: w.beta,
        widget: Some(w.orders.id),
        ..w.run(10)
    };
    w.log(orders).await;

    let all = groups(&w, "?status=timeout").await;
    let revenue = &all[&format!("w{}", w.revenue.id)];
    assert_eq!(revenue["matches_status"], true);
    assert_eq!(revenue["runs"], 6);
    assert_eq!(revenue["strip"].as_array().unwrap().len(), 6);
    let orders = &all[&format!("w{}", w.orders.id)];
    assert_eq!(orders["matches_status"], false);
    assert_eq!(orders["runs"], 1);
}

#[tokio::test]
async fn every_other_filter_narrows_the_figures() {
    let w = world().await;
    revenue_history(&w).await;
    w.log(w.revenue_run(10 * DAY)).await;
    let browse = Entry {
        source: "explorer",
        project: w.beta,
        ..w.run(10)
    };
    w.log(browse).await;
    let key = format!("w{}", w.revenue.id);

    let cases = [
        (String::new(), 6),
        ("?period=30d".to_owned(), 7),
        ("?source=export,drill".to_owned(), 2),
        (format!("?user={}", w.sara.id), 2),
        (format!("?project={}", w.alpha), 6),
        (format!("?group={key}"), 6),
    ];
    for (query, runs) in cases {
        let all = groups(&w, &query).await;
        assert_eq!(all[&key]["runs"], runs, "{query}");
        let strip = all[&key]["strip"].as_array().unwrap();
        assert_eq!(strip.len() as i64, runs, "{query}");
    }
    assert_eq!(groups(&w, "").await.len(), 2);
    assert_eq!(groups(&w, &format!("?group={key}")).await.len(), 1);
    assert!(groups(&w, "?source=editor").await.is_empty());
}

#[tokio::test]
async fn the_strip_is_the_last_forty_runs() {
    let w = world().await;
    let mut ids = Vec::new();
    for ago in (1..=45).rev() {
        ids.push(w.log(w.revenue_run(ago)).await);
    }
    let all = groups(&w, "").await;
    let group = &all[&format!("w{}", w.revenue.id)];
    assert_eq!(group["runs"], 45);
    let strip = group["strip"].as_array().unwrap();
    let drawn: Vec<i64> = strip.iter().map(|tick| tick[0].as_i64().unwrap()).collect();
    assert_eq!(drawn, ids[5..]);
}

#[tokio::test]
async fn a_streak_longer_than_the_strip_is_counted_whole() {
    let w = world().await;
    let failed = Entry {
        status: "error",
        code: Some("query_failed"),
        ..w.revenue_run(0)
    };
    // 45 failures since the last success, and another before it.
    w.log(Entry {
        ago: HOUR,
        ..failed
    })
    .await;
    w.log(w.revenue_run(HOUR - 1)).await;
    for ago in 1..=45 {
        w.log(Entry { ago, ..failed }).await;
    }
    // A card that never succeeded, with more runs than the strip holds.
    let orders = Entry {
        project: w.beta,
        widget: Some(w.orders.id),
        ..failed
    };
    for ago in 1..=42 {
        w.log(Entry { ago, ..orders }).await;
    }
    let all = groups(&w, "").await;

    let revenue = &all[&format!("w{}", w.revenue.id)];
    assert_eq!(revenue["streak"], 45);
    assert_eq!(revenue["streak_started_at"], at(&w, 45));
    let orders = &all[&format!("w{}", w.orders.id)];
    assert_eq!(orders["streak"], 42);
    assert_eq!(orders["streak_started_at"], at(&w, 42));
}

#[tokio::test]
async fn the_groups_take_the_list_filters_and_no_page() {
    let w = world().await;
    for query in [
        "?sort=time",
        "?limit=10",
        "?cursor=1.1",
        "?status=done",
        "?period=all",
        "?group=nope",
        "?page=1",
    ] {
        let sent = w.get(&format!("/groups{query}")).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{query}");
    }
    let empty = w.ok("/groups").await;
    assert_eq!(empty["groups"], json!([]));
    assert_eq!(empty["facets"]["user"], json!([]));
}
