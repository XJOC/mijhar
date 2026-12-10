//! `GET /admin/query-logs`: a page of runs, its filters, orders and cursor.

use axum::http::StatusCode;
use serde_json::{Value, json};

use super::test_data::{DAY, Entry, HOUR, World, ids, world};
use crate::dates;

/// The ids of the runs `query` answers with, newest first unless it says.
async fn listed(world: &World, query: &str) -> Vec<i64> {
    ids(&world.ok(query).await["runs"])
}

fn sorted(mut ids: Vec<i64>) -> Vec<i64> {
    ids.sort_unstable();
    ids
}

#[tokio::test]
async fn a_row_carries_its_user_database_and_card() {
    let w = world().await;
    let named = Entry {
        user: Some(w.sara.id),
        status: "error",
        code: Some("query_failed"),
        ms: 120,
        ..w.revenue_run(60)
    };
    let card_run = w.log(named).await;
    let public = Entry {
        source: "explorer",
        project: w.beta,
        ..w.run(120)
    };
    let loose_run = w.log(public).await;

    let body = w.ok("").await;
    assert_eq!(body["total"], 2);
    assert_eq!(body["next_cursor"], Value::Null);
    assert_eq!(ids(&body["runs"]), [card_run, loose_run]);
    let first = &body["runs"][0];
    let at = dates::timestamp(dates::plus_seconds(w.now, -60));
    assert_eq!(first["created_at"], json!(at));
    assert_eq!(first["status"], "error");
    assert_eq!(first["error_code"], "query_failed");
    assert_eq!(first["source"], "dashboard");
    assert_eq!(first["duration_ms"], 120);
    assert_eq!(first["row_count"], 7);
    assert_eq!(
        first["user"],
        json!({ "id": w.sara.id, "name": "Test", "email": "sara@x.com" })
    );
    assert_eq!(
        first["project"],
        json!({ "id": w.alpha, "name": "alpha", "query_timeout_ms": 10_000 })
    );
    let updated = dates::timestamp(w.revenue.updated_at);
    assert_eq!(
        first["card"],
        json!({
            "id": w.revenue.id, "title": "Revenue", "chart_type": "table",
            "dashboard_id": w.dashboard, "dashboard_title": "Month",
            "folder_name": "Sales", "updated_at": updated,
        })
    );
    let second = &body["runs"][1];
    assert_eq!(
        (&second["user"], &second["card"], &second["error_code"]),
        (&Value::Null, &Value::Null, &Value::Null)
    );
    assert_eq!(second["project"]["name"], "beta");
}

#[tokio::test]
async fn the_period_is_seven_days_unless_asked() {
    let w = world().await;
    let hour = w.log(w.run(HOUR)).await;
    let three_days = w.log(w.run(3 * DAY)).await;
    let ten_days = w.log(w.run(10 * DAY)).await;
    let forty_days = w.log(w.run(40 * DAY)).await;
    w.log(w.run(91 * DAY)).await;

    assert_eq!(listed(&w, "").await, [hour, three_days]);
    assert_eq!(listed(&w, "?period=24h").await, [hour]);
    assert_eq!(listed(&w, "?period=7d").await, [hour, three_days]);
    assert_eq!(
        listed(&w, "?period=30d").await,
        [hour, three_days, ten_days]
    );
    assert_eq!(
        listed(&w, "?period=90d").await,
        [hour, three_days, ten_days, forty_days]
    );
    assert_eq!(w.ok("?period=24h").await["total"], 1);
}

#[tokio::test]
async fn status_and_source_take_comma_lists() {
    let w = world().await;
    let ok = w.log(w.run(1)).await;
    let timeout = w
        .log(Entry {
            status: "timeout",
            source: "export",
            ..w.run(2)
        })
        .await;
    let blocked = w
        .log(Entry {
            status: "blocked",
            source: "editor",
            ..w.run(3)
        })
        .await;

    assert_eq!(listed(&w, "?status=timeout").await, [timeout]);
    assert_eq!(
        listed(&w, "?status=timeout,blocked").await,
        [timeout, blocked]
    );
    assert_eq!(listed(&w, "?source=dashboard,editor").await, [ok, blocked]);
    assert_eq!(
        listed(&w, "?source=export&status=timeout,ok").await,
        [timeout]
    );
    assert_eq!(listed(&w, "?status=&source=").await, [ok, timeout, blocked]);
}

#[tokio::test]
async fn every_source_can_be_filtered() {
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
        let id = w
            .log(Entry {
                source,
                ..w.run(ago)
            })
            .await;
        assert_eq!(listed(&w, &format!("?source={source}")).await, [id]);
    }
}

#[tokio::test]
async fn user_zero_is_the_deleted_users_and_nobody_else() {
    let w = world().await;
    let sara = Entry {
        user: Some(w.sara.id),
        ..w.run(1)
    };
    let hers = w.log(sara).await;
    let omars = w
        .log(Entry {
            user: Some(w.omar.id),
            ..w.run(2)
        })
        .await;
    // Runs nobody signed in made: they have no user and never had one.
    let nobody = ["public", "schedule", "alert"];
    for (ago, source) in (3..).zip(nobody) {
        w.log(Entry {
            source,
            ..w.run(ago)
        })
        .await;
    }
    sqlx::query("DELETE FROM users WHERE id = ?")
        .bind(w.omar.id)
        .execute(&w.state.pool)
        .await
        .unwrap();

    assert_eq!(listed(&w, &format!("?user={}", w.sara.id)).await, [hers]);
    assert_eq!(listed(&w, "?user=0").await, [omars]);
    let body = w.ok("").await;
    let users: Vec<_> = body["runs"].as_array().unwrap().iter().skip(1).collect();
    assert!(users.iter().all(|run| run["user"].is_null()), "{body}");
}

/// One run or two in each kind of group of alpha, a card of beta and a
/// browse of beta. The ids of each kind, in the order they are listed.
async fn every_kind_of_group(w: &World) -> [Vec<i64>; 6] {
    let browse = Entry {
        source: "explorer",
        ..w.run(4)
    };
    let revenue = vec![
        w.log(w.revenue_run(1)).await,
        w.log(Entry {
            source: "export",
            ..w.revenue_run(2)
        })
        .await,
    ];
    let orders = Entry {
        project: w.beta,
        widget: Some(w.orders.id),
        ..w.run(3)
    };
    let orders = w.log(orders).await;
    let mut own = Vec::new();
    for (ago, source) in (4..).zip(["explorer", "export", "editor"]) {
        own.push(vec![
            w.log(Entry {
                source,
                ..w.run(ago)
            })
            .await,
        ]);
    }
    // Runs whose card is gone, and a filter's list of values: no card.
    let mut deleted = Vec::new();
    for (ago, source) in (7..).zip(["dashboard", "drill", "public", "schedule", "alert"]) {
        deleted.push(
            w.log(Entry {
                source,
                ..w.run(ago)
            })
            .await,
        );
    }
    let elsewhere = Entry {
        project: w.beta,
        ago: 20,
        ..browse
    };
    let beta = vec![orders, w.log(elsewhere).await];
    let [explorer, export, editor] = [own[0].clone(), own[1].clone(), own[2].clone()];
    [revenue, explorer, export, editor, deleted, beta]
}

#[tokio::test]
async fn the_database_and_the_group_narrow_the_list() {
    let w = world().await;
    let [revenue, explorer, export, editor, deleted, beta] = every_kind_of_group(&w).await;

    assert_eq!(listed(&w, &format!("?project={}", w.beta)).await, beta);
    let alpha = w.alpha;
    let groups = [
        (format!("w{}", w.revenue.id), revenue),
        (format!("explorer:{alpha}"), explorer),
        (format!("export:{alpha}"), export),
        (format!("editor:{alpha}"), editor),
        (format!("deleted:{alpha}"), deleted),
    ];
    for (key, expected) in groups {
        assert_eq!(
            listed(&w, &format!("?group={key}")).await,
            expected,
            "{key}"
        );
    }
    let both = format!("?group=explorer:{alpha}&project={}", w.beta);
    assert!(listed(&w, &both).await.is_empty());
}

#[tokio::test]
async fn duration_order_is_longest_first() {
    let w = world().await;
    let quick = w.log(Entry { ms: 5, ..w.run(1) }).await;
    let long = w
        .log(Entry {
            ms: 900,
            ..w.run(2)
        })
        .await;
    let middle = w.log(Entry { ms: 50, ..w.run(3) }).await;

    assert_eq!(listed(&w, "?sort=time").await, [quick, long, middle]);
    assert_eq!(listed(&w, "?sort=duration").await, [long, middle, quick]);
}

/// Follows the cursor until it runs out.
async fn pages(world: &World, query: &str) -> Vec<Vec<i64>> {
    let mut pages = Vec::new();
    let mut cursor = String::new();
    loop {
        let body = world.ok(&format!("{query}{cursor}")).await;
        assert_eq!(body["total"], 7);
        pages.push(ids(&body["runs"]));
        match body["next_cursor"].as_str() {
            Some(next) => cursor = format!("&cursor={next}"),
            None => return pages,
        }
    }
}

#[tokio::test]
async fn the_cursor_walks_every_run_once() {
    let w = world().await;
    // Several runs share a second and a duration, so only the id orders them.
    let mut all = Vec::new();
    for (ago, ms) in [
        (5, 20),
        (5, 20),
        (5, 10),
        (5, 20),
        (9, 20),
        (1, 10),
        (1, 10),
    ] {
        all.push(w.log(Entry { ms, ..w.run(ago) }).await);
    }
    let [a, b, c, d, e, f, g] = all[..] else {
        unreachable!()
    };

    let by_time = pages(&w, "?limit=2").await;
    assert_eq!(by_time, [vec![g, f], vec![d, c], vec![b, a], vec![e]]);
    let by_duration = pages(&w, "?sort=duration&limit=3").await;
    assert_eq!(by_duration, [vec![d, b, a], vec![e, g, f], vec![c]]);
}

#[tokio::test]
async fn the_limit_is_fifty_and_at_most_two_hundred() {
    let w = world().await;
    for ago in 0..60 {
        w.log(w.run(ago)).await;
    }
    assert_eq!(listed(&w, "").await.len(), 50);
    assert_eq!(listed(&w, "?limit=200").await.len(), 60);
    assert_eq!(sorted(listed(&w, "?limit=1").await).len(), 1);
}

#[tokio::test]
async fn bad_input_is_refused() {
    let w = world().await;
    let queries = [
        "?period=1y",
        "?status=done",
        "?source=nowhere",
        "?user=-1",
        "?user=sara",
        "?project=one",
        "?group=w",
        "?group=wx",
        "?group=tables:1",
        "?group=explorer",
        "?sort=up",
        "?limit=0",
        "?limit=201",
        "?cursor=abc",
        "?cursor=1.2.3.4",
        // A cursor of one order means nothing in the other.
        "?sort=duration&cursor=100.1",
        "?sort=time&cursor=5.100.1",
        "?colour=red",
    ];
    for query in queries {
        let sent = w.get(query).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{query}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{query}");
    }
}
