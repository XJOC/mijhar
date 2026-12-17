//! Questions on dashboards: adding one, saving a card as one, and what a
//! change or a deletion does to the boards.

use axum::http::{Method, StatusCode};
use bi_store::repos::tabs;
use serde_json::{Value, json};

use super::*;
use crate::query::cache::Owner;
use crate::query::filters::FilterValues;
use crate::test_support::counting::Counted;
use crate::test_support::locks::alert_on;

const WIDGETS: &str = "/api/v1/admin/widgets";

fn names(filters: &[bi_store::json_fields::DashboardFilter]) -> Vec<(&str, Option<&str>)> {
    filters
        .iter()
        .map(|f| (f.name.as_str(), f.range_to.as_deref()))
        .collect()
}

fn date(name: &str, range_to: Option<&str>) -> Value {
    let mut one = filter(name);
    one["kind"] = json!("date");
    if let Some(to) = range_to {
        one["range_to"] = json!(to);
    }
    one
}

#[tokio::test]
async fn one_question_on_two_dashboards_changes_both_and_drops_their_cache() {
    let world = world().await;
    let mut body = world.body("Orders", "SELECT 1");
    let id = world.make(body.clone()).await;
    let cards = [
        (world.a, world.place(world.a, id).await),
        (world.b, world.place(world.b, id).await),
    ];
    let mut warmed = Vec::with_capacity(cards.len());
    for (dashboard, card) in cards {
        let owner = Owner {
            widget_id: card,
            dashboard_id: dashboard,
            project_id: world.sales,
        };
        let output = bi_engine::limits::Output {
            chunks: vec![b"{}".to_vec()],
            rows: 0,
            truncated: false,
        };
        let (revision, key) =
            crate::test_support::warm_widget(&world.state, owner, FilterValues::new(), output)
                .await;
        warmed.push((dashboard, card, revision, key));
    }
    for (_, card, revision, key) in &warmed {
        assert!(world.state.cache.get_at(*revision, *card, key).is_some());
    }

    body["title"] = json!("All orders");
    body["sql_query"] = json!("SELECT 2");
    world.change(id, body).await;
    for (dashboard, card, revision, key) in warmed {
        assert!(world.state.cache.get_at(revision, card, &key).is_none());
        let read = world.get(&format!("/api/v1/dashboards/{dashboard}")).await;
        let shown = &read["widgets"][0];
        assert_eq!(
            (&shown["id"], &shown["title"], &shown["sql_query"]),
            (&json!(card), &json!("All orders"), &json!("SELECT 2"))
        );
        assert_eq!(shown["question"], json!({ "id": id, "open": true }));
    }
    // The viewer of the boards is told there is a page they may not open.
    let uri = format!("/api/v1/dashboards/{}", world.a);
    let sent = world.send(&world.viewer, Method::GET, &uri, None).await;
    let shown = &sent.body["widgets"][0];
    assert_eq!(shown["question"], json!({ "id": id, "open": false }));
    assert!(shown.get("sql_query").is_none());
}

#[tokio::test]
async fn adding_a_question_copies_the_filters_the_dashboard_lacks() {
    let world = world().await;
    let mut own = fixtures::text_filter("city");
    own.label = "المدينة".to_owned();
    world.give_filters(world.a, vec![own.clone()]).await;
    let mut body = world.body("Orders", "SELECT 1");
    body["filters"] = json!([filter("city"), date("from", Some("to")), date("to", None)]);
    let id = world.make(body).await;
    world.place(world.a, id).await;
    let filters = world.filters_of(world.a).await;
    assert_eq!(
        names(&filters),
        [("city", None), ("from", Some("to")), ("to", None)]
    );
    // The dashboard's definition of a name it had stays.
    assert_eq!(filters[0], own);
    // A second card of it changes nothing.
    world.place(world.a, id).await;
    assert_eq!(world.filters_of(world.a).await, filters);

    // A dashboard with a period of its own takes the dates without theirs.
    let mut start = fixtures::date_filter("start");
    start.range_to = Some("end".to_owned());
    world
        .give_filters(world.b, vec![start, fixtures::date_filter("end")])
        .await;
    world.place(world.b, id).await;
    assert_eq!(
        names(&world.filters_of(world.b).await),
        [
            ("start", Some("end")),
            ("end", None),
            ("city", None),
            ("from", None),
            ("to", None)
        ]
    );
}

#[tokio::test]
async fn saving_a_card_copies_the_filters_its_sql_names_and_keeps_its_alerts() {
    let world = world().await;
    let mut start = fixtures::date_filter("from");
    start.range_to = Some("to".to_owned());
    let filters = vec![
        fixtures::text_filter("city"),
        fixtures::text_filter("unread"),
        start,
        fixtures::date_filter("to"),
        fixtures::text_filter("branch"),
    ];
    world.give_filters(world.a, filters.clone()).await;
    let pool = &world.state.pool;
    let card = fixtures::rows_widget(
        pool,
        world.a,
        world.sales,
        "SELECT 1 [[WHERE city = {{ city }}]] [[AND d >= {{from}}]]",
        "SELECT 2 [[WHERE branch = {{branch}}]]",
    )
    .await;
    alert_on(pool, card.id, world.admin_id).await;
    let uri = format!("{WIDGETS}/{}/question", card.id);
    let save = async |folder: i64| {
        let body = json!({ "folder_id": folder });
        world
            .send(&world.admin, Method::POST, &uri, Some(body))
            .await
    };
    let sent = save(999).await;
    let status = StatusCode::UNPROCESSABLE_ENTITY;
    assert_code(&sent, status, "invalid_input", "no such folder");

    let sent = save(world.library).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(sent.body["id"], json!(card.id));
    assert_eq!(sent.body["alerts"], Value::Null);
    let id = sent.body["question"]["id"].as_i64().unwrap();
    let read = world.get(&format!("/api/v1/questions/{id}")).await;
    let copied: Vec<_> = read["filters"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| (f["name"].clone(), f.get("range_to").cloned()))
        .collect();
    // "to" is not named, so "from" is no start of a period.
    assert_eq!(
        copied,
        [
            (json!("city"), None),
            (json!("from"), None),
            (json!("branch"), None)
        ]
    );
    // The dashboard's own filters are as they were.
    assert_eq!(world.filters_of(world.a).await, filters);
    let board = world.get(&format!("/api/v1/dashboards/{}", world.a)).await;
    assert_eq!(board["widgets"][0]["alerts"]["count"], json!(1));
    assert_eq!(read["title"], json!(card.title));

    let sent = save(world.library).await;
    assert_code(&sent, StatusCode::CONFLICT, "conflict", "saved already");
}

#[tokio::test]
async fn a_text_card_or_no_card_is_not_saved_as_a_question() {
    let world = world().await;
    let kind = bi_store::models::ChartType::Text;
    let pool = &world.state.pool;
    let text = test_support::cards::widget_of(pool, world.a, world.sales, kind).await;
    let body = json!({ "folder_id": world.library });
    for (card, status, code) in [
        (text.id, StatusCode::UNPROCESSABLE_ENTITY, "invalid_input"),
        (999, StatusCode::NOT_FOUND, "not_found"),
    ] {
        let uri = format!("{WIDGETS}/{card}/question");
        let sent = world
            .send(&world.admin, Method::POST, &uri, Some(body.clone()))
            .await;
        assert_code(&sent, status, code, &uri);
    }
}

#[tokio::test]
async fn a_card_keeps_its_shape() {
    let world = world().await;
    let id = world.make(world.body("Orders", "SELECT 1")).await;
    let other = world.make(world.body("Other", "SELECT 1")).await;
    let saved = world.place(world.a, id).await;
    let own = world.card(world.a, "SELECT 1").await.id;
    let place = |question: i64, width: i64| json!({ "question_id": question, "tab_id": null, "position": 4, "width": width, "height": 1 });
    let content = json!({
        "title": "Orders", "chart_type": "table", "sql_query": "SELECT 9",
        "visual_config": { "x": null, "y": [] }, "position": 0, "width": 2, "height": 2,
        "project_id": world.sales
    });
    let mut both = content.clone();
    both["question_id"] = json!(id);
    let status = StatusCode::UNPROCESSABLE_ENTITY;
    for (card, body) in [
        (saved, content.clone()),
        (saved, both.clone()),
        (saved, place(other, 2)),
        (saved, place(id, 25)),
        (own, place(id, 2)),
    ] {
        let uri = format!("{WIDGETS}/{card}");
        let sent = world
            .send(&world.admin, Method::PUT, &uri, Some(body.clone()))
            .await;
        assert_code(&sent, status, "invalid_input", &body.to_string());
    }

    // The place alone moves.
    let uri = format!("{WIDGETS}/{saved}");
    let sent = world
        .send(&world.admin, Method::PUT, &uri, Some(place(id, 3)))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(
        (&sent.body["width"], &sent.body["position"]),
        (&json!(3), &json!(4))
    );
    assert_eq!(sent.body["title"], json!("Orders"));
    assert_eq!(sent.body["sql_query"], json!("SELECT 1"));

    let mut extra = placing(world.a, id);
    extra["title"] = json!("Mine");
    let own_question = world.questions().await.into_iter().max().unwrap();
    for body in [placing(world.a, 999), placing(world.a, own_question), extra] {
        let sent = world
            .send(&world.admin, Method::POST, WIDGETS, Some(body.clone()))
            .await;
        assert_code(&sent, status, "invalid_input", &body.to_string());
    }
}

#[tokio::test]
async fn the_public_page_of_a_saved_card_holds_no_question_and_no_sql() {
    let world = world().await;
    let id = world.make(world.body("Orders", "SELECT secret")).await;
    world.place(world.a, id).await;
    let uri = format!("/api/v1/admin/dashboards/{}/public-links", world.a);
    let sent = world
        .send(
            &world.admin,
            Method::POST,
            &uri,
            Some(json!({ "filters": {} })),
        )
        .await;
    let token = sent.body["token"].as_str().unwrap();
    let page = world.get(&format!("/api/v1/public/{token}")).await;
    let card = page["widgets"][0].as_object().unwrap();
    assert_eq!(card["title"], json!("Orders"));
    for key in ["question", "sql_query", "rows_sql", "builder", "project_id"] {
        assert!(!card.contains_key(key), "{key}");
    }
    assert!(!page.to_string().contains("secret"));
}

#[tokio::test]
async fn deleting_a_dashboard_or_a_tab_deletes_the_private_questions_alone() {
    let world = world().await;
    let pool = &world.state.pool;
    let saved = world.make(world.body("Orders", "SELECT 1")).await;
    world.card(world.a, "SELECT 1").await;
    tabs::add(pool, world.a, "Second", Some("First"))
        .await
        .unwrap();
    let second: i64 = sqlx::query_scalar("SELECT id FROM dashboard_tabs WHERE name = 'Second'")
        .fetch_one(pool)
        .await
        .unwrap();
    let mut body = placing(world.a, saved);
    body["tab_id"] = json!(second);
    let sent = world
        .send(&world.admin, Method::POST, WIDGETS, Some(body))
        .await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    fixtures::widget(pool, world.b, world.sales, "b", 0).await;
    assert_eq!(world.questions().await.len(), 3);

    // The tab takes its card; the saved question stays.
    let uri = format!("/api/v1/admin/tabs/{second}");
    let sent = world.send(&world.admin, Method::DELETE, &uri, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT, "{sent:?}");
    assert_eq!(world.questions().await.len(), 3);

    // Moved to the trash their questions stay, and deleted for good they go.
    for root in ["admin/dashboards", "admin/trash/dashboard"] {
        assert_eq!(world.questions().await.len(), 3);
        for dashboard in [world.a, world.b] {
            let uri = format!("/api/v1/{root}/{dashboard}");
            let sent = world.send(&world.admin, Method::DELETE, &uri, None).await;
            assert_eq!(sent.status, StatusCode::NO_CONTENT);
        }
    }
    assert_eq!(world.questions().await, [saved]);
}

#[tokio::test]
async fn a_dashboard_reads_with_no_query_for_each_saved_card() {
    let world = world().await;
    let id = world.make(world.body("Orders", "SELECT 1")).await;
    world.place(world.a, id).await;
    let counted = Counted::new(&world.state, "board-count").await;
    let uri = format!("/api/v1/dashboards/{}", world.a);
    // The first request on a new pool also opens connections.
    counted.statements(&uri, &world.admin).await;
    let few = counted.statements(&uri, &world.admin).await;
    assert!(few > 0, "the capture saw no statement");
    for _ in 0..6 {
        world.place(world.a, id).await;
    }
    assert_eq!(counted.statements(&uri, &world.admin).await, few);
}
