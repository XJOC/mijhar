//! Making, reading, changing, listing and deleting saved questions.

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};

use super::*;
use crate::test_support::counting::Counted;

const QUESTIONS: &str = "/api/v1/questions";
const ADMIN: &str = "/api/v1/admin/questions";

#[tokio::test]
async fn a_question_is_made_read_changed_and_deleted() {
    let world = world().await;
    let body = world.body("Orders", "SELECT 1");
    let sent = world
        .send(&world.admin, Method::POST, ADMIN, Some(body.clone()))
        .await;
    assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
    let id = sent.body["id"].as_i64().unwrap();
    let expected = json!({
        "id": id, "folder_id": world.library, "title": "Orders", "chart_type": "table",
        "project_id": world.sales, "sql_query": "SELECT 1", "rows_sql": null, "builder": null,
        "visual_config": { "x": null, "y": [], "money": [] }, "filters": [],
        "can_build": true, "lock": null, "dashboards": [], "hidden_dashboards": 0,
        "trashed_dashboards": 0
    });
    assert_eq!(sent.body, expected);
    let uri = format!("{QUESTIONS}/{id}");
    assert_eq!(world.get(&uri).await, expected);

    let mut changed = body;
    changed["title"] = json!("All orders");
    changed["chart_type"] = json!("bar");
    changed["rows_sql"] = json!("SELECT 2");
    changed["folder_id"] = json!(world.boards);
    world.change(id, changed).await;
    let read = world.get(&uri).await;
    assert_eq!(
        (&read["title"], &read["chart_type"], &read["rows_sql"]),
        (&json!("All orders"), &json!("bar"), &json!("SELECT 2"))
    );
    assert_eq!(read["folder_id"], json!(world.boards));

    let uri = format!("{ADMIN}/{id}");
    let sent = world.send(&world.admin, Method::DELETE, &uri, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let sent = world.send(&world.admin, Method::DELETE, &uri, None).await;
    assert_code(&sent, StatusCode::NOT_FOUND, "not_found", "deleted twice");
    assert!(world.questions().await.is_empty());
}

/// The question of a card is the card's: no question route knows it.
#[tokio::test]
async fn a_cards_own_question_is_not_found() {
    let world = world().await;
    world.card(world.a, "SELECT 1").await;
    let own = world.questions().await[0];
    let body = world.body("Mine", "SELECT 2");
    let no_filters = json!({ "filters": {} });
    for (method, uri, body) in [
        (Method::GET, format!("{QUESTIONS}/{own}"), None),
        (
            Method::POST,
            format!("{QUESTIONS}/{own}/run"),
            Some(no_filters),
        ),
        (
            Method::GET,
            format!("{QUESTIONS}/{own}/filters/city/values"),
            None,
        ),
        (Method::PUT, format!("{ADMIN}/{own}"), Some(body)),
        (Method::DELETE, format!("{ADMIN}/{own}"), None),
        (Method::GET, format!("{QUESTIONS}/999"), None),
    ] {
        let sent = world.send(&world.admin, method, &uri, body).await;
        assert_code(&sent, StatusCode::NOT_FOUND, "not_found", &uri);
    }
    assert_eq!(world.get(QUESTIONS).await, json!([]));
    assert_eq!(world.questions().await, [own]);
}

#[tokio::test]
async fn what_a_card_may_not_hold_a_question_may_not_either() {
    let world = world().await;
    let with = |field: &str, value: Value| {
        let mut body = world.body("Orders", "SELECT 1");
        body[field] = value;
        body
    };
    let queried = |project: i64| {
        let mut one = filter("city");
        one["values_query"] = json!({ "project_id": project, "sql": "SELECT 1" });
        one
    };
    let mut paired = filter("from");
    paired["range_to"] = json!("to");
    let bad = [
        with("chart_type", json!("text")),
        with("chart_type", json!("heading")),
        with("title", json!(" ")),
        with("sql_query", json!("")),
        with("rows_sql", json!("  ")),
        with(
            "visual_config",
            json!({ "x": null, "y": [], "goal": { "value": "1" } }),
        ),
        with("folder_id", json!(999)),
        with("project_id", json!(999)),
        with("filters", json!([filter("tab")])),
        with("filters", json!([filter("city"), filter("city")])),
        with("filters", json!([paired])),
        with("filters", json!([queried(999)])),
        with("position", json!(1)),
    ];
    for body in bad {
        let sent = world
            .send(&world.admin, Method::POST, ADMIN, Some(body.clone()))
            .await;
        let status = StatusCode::UNPROCESSABLE_ENTITY;
        assert_code(&sent, status, "invalid_input", &body.to_string());
    }
    assert!(world.questions().await.is_empty());
}

#[tokio::test]
async fn the_five_thousand_and_first_question_is_refused() {
    let world = world().await;
    sqlx::query(
        "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < 5000) \
         INSERT INTO questions_all (folder_id, project_id, title, chart_type, sql_query) \
         SELECT ?, ?, 'q', 'table', 'SELECT 1' FROM n",
    )
    .bind(world.library)
    .bind(world.sales)
    .execute(&world.state.pool)
    .await
    .unwrap();
    let body = world.body("One more", "SELECT 1");
    let sent = world
        .send(&world.admin, Method::POST, ADMIN, Some(body))
        .await;
    assert_code(&sent, StatusCode::CONFLICT, "conflict", "create");

    let card = world.card(world.a, "SELECT 1").await;
    let uri = format!("/api/v1/admin/widgets/{}/question", card.id);
    let body = json!({ "folder_id": world.library });
    let sent = world
        .send(&world.admin, Method::POST, &uri, Some(body))
        .await;
    assert_code(&sent, StatusCode::CONFLICT, "conflict", "save a card");
}

#[tokio::test]
async fn a_question_a_dashboard_shows_is_not_deleted() {
    let world = world().await;
    let id = world.make(world.body("Orders", "SELECT 1")).await;
    let card = world.place(world.a, id).await;
    let uri = format!("{ADMIN}/{id}");
    let sent = world.send(&world.admin, Method::DELETE, &uri, None).await;
    assert_code(&sent, StatusCode::CONFLICT, "question_in_use", "in use");

    let read = world.get(&format!("{QUESTIONS}/{id}")).await;
    assert_eq!(
        read["dashboards"],
        json!([{ "id": world.a, "folder_id": world.boards, "title": "A" }])
    );
    assert_eq!(read["hidden_dashboards"], json!(0));

    // Gone with its card, the question stays and may be deleted.
    let card = format!("/api/v1/admin/widgets/{card}");
    let sent = world.send(&world.admin, Method::DELETE, &card, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    assert_eq!(world.questions().await, [id]);
    let sent = world.send(&world.admin, Method::DELETE, &uri, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn the_list_holds_the_folders_seen_by_title_with_each_dashboard_counted() {
    let world = world().await;
    let beta = world.make(world.body("beta", "SELECT 1")).await;
    let alpha = world.make(world.body("alpha", "SELECT 1")).await;
    let mut body = world.body("gamma", "SELECT 1");
    body["folder_id"] = json!(world.boards);
    let gamma = world.make(body).await;
    // Twice on one dashboard counts it once.
    world.place(world.a, alpha).await;
    world.place(world.a, alpha).await;
    world.place(world.b, alpha).await;

    let listed = world.get(QUESTIONS).await;
    let seen: Vec<_> = listed
        .as_array()
        .unwrap()
        .iter()
        .map(|q| (q["id"].as_i64().unwrap(), q["dashboard_count"].clone()))
        .collect();
    assert_eq!(
        seen,
        [(alpha, json!(2)), (beta, json!(0)), (gamma, json!(0))]
    );
    let first = listed[0].as_object().unwrap();
    let mut keys: Vec<_> = first.keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(
        keys,
        [
            "chart_type",
            "dashboard_count",
            "folder_id",
            "id",
            "project_id",
            "title",
            "updated_at"
        ]
    );

    // The viewer sees "Boards" alone.
    let sent = world
        .send(&world.viewer, Method::GET, QUESTIONS, None)
        .await;
    assert_eq!(sent.body.as_array().unwrap().len(), 1);
    assert_eq!(sent.body[0]["id"], json!(gamma));
    let one = format!("{QUESTIONS}?folder_id={}", world.boards);
    let sent = world.send(&world.viewer, Method::GET, &one, None).await;
    assert_eq!(sent.body[0]["id"], json!(gamma));
    for (folder, status, code) in [
        (
            world.library.to_string(),
            StatusCode::FORBIDDEN,
            "forbidden",
        ),
        ("999".to_owned(), StatusCode::NOT_FOUND, "not_found"),
        (
            "x".to_owned(),
            StatusCode::UNPROCESSABLE_ENTITY,
            "invalid_input",
        ),
    ] {
        let uri = format!("{QUESTIONS}?folder_id={folder}");
        let sent = world.send(&world.viewer, Method::GET, &uri, None).await;
        assert_code(&sent, status, code, &uri);
    }
}

#[tokio::test]
async fn the_tree_counts_questions_and_the_search_names_each_once() {
    let world = world().await;
    let id = world.make(world.body("Orders", "SELECT 1")).await;
    let placed = world.place(world.a, id).await;
    let own = world.card(world.a, "SELECT 1").await.id;

    let tree = world.get("/api/v1/workspace/tree").await;
    let folders = &tree["projects"][0]["folders"];
    assert_eq!(tree["projects"][0]["question_count"], json!(0));
    assert_eq!(folders[0]["question_count"], json!(0));
    assert_eq!(folders[1]["question_count"], json!(1));
    // A dashboard card of a saved question counts as any query card.
    assert_eq!(folders[0]["dashboards"][0]["card_count"], json!(2));

    let ids = |found: &Value, key: &str| -> Vec<i64> {
        let listed = found[key].as_array().unwrap();
        listed.iter().map(|v| v["id"].as_i64().unwrap()).collect()
    };
    let found = world.get("/api/v1/search/index").await;
    assert_eq!(
        found["questions"],
        json!([{ "id": id, "folder_id": world.library, "title": "Orders", "chart_type": "table" }])
    );
    assert_eq!(ids(&found, "cards"), [own]);
    // Who does not see the question's folder finds its card.
    let sent = world
        .send(&world.viewer, Method::GET, "/api/v1/search/index", None)
        .await;
    assert_eq!(sent.body["questions"], json!([]));
    let mut cards = ids(&sent.body, "cards");
    cards.sort_unstable();
    assert_eq!(cards, [placed, own]);
}

#[tokio::test]
async fn counting_questions_takes_no_query_for_each() {
    let world = world().await;
    let first = world.make(world.body("one", "SELECT 1")).await;
    world.place(world.a, first).await;
    let counted = Counted::new(&world.state, "question-count").await;
    let tree = "/api/v1/workspace/tree";
    // The first request on a new pool also opens connections.
    counted.statements(tree, &world.viewer).await;
    let few_tree = counted.statements(tree, &world.viewer).await;
    let few_list = counted.statements(QUESTIONS, &world.admin).await;
    assert!(few_tree > 0 && few_list > 0, "the capture saw no statement");

    for n in 0..10 {
        let folder = fixtures::subfolder(&world.state.pool, world.boards, &format!("in{n}"), 0)
            .await
            .id;
        let mut body = world.body("more", "SELECT 1");
        body["folder_id"] = json!(folder);
        let id = world.make(body).await;
        world.place(world.b, id).await;
    }
    assert_eq!(counted.statements(tree, &world.viewer).await, few_tree);
    assert_eq!(counted.statements(QUESTIONS, &world.admin).await, few_list);
}
