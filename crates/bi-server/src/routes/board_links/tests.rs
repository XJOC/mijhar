use axum::http::{Method, StatusCode};
use bi_store::json_fields::{DashboardFilter, FilterKind};
use bi_store::models::{Dashboard, Role};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::{trash, widgets};
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, roles, signed_in};

const CARDS: &str = "/api/v1/admin/widgets";

fn month(name: &str) -> DashboardFilter {
    DashboardFilter {
        multiple: false,
        allowed_values: vec!["2026-10".into(), "2026-11".into()],
        ..fixtures::text_filter(name)
    }
}

struct Boards {
    source: Dashboard,
    target: Dashboard,
    database: i64,
    admin: String,
}

impl Boards {
    async fn new(state: &AppState) -> Self {
        let pool = &state.pool;
        let (_, admin) = signed_in(pool, "author@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let database = fixtures::project(pool, "orders", true).await.id;
        let root = fixtures::folder(pool, "Shop", 0).await;
        let a = fixtures::subfolder(pool, root.id, "Orders", 0).await;
        let b = fixtures::subfolder(pool, root.id, "Shipping", 1).await;
        let source = fixtures::dashboard_with_filters(pool, a.id, vec![month("ordered")]).await;
        let fields = vec![fixtures::text_filter("delivery_city"), month("purchased")];
        let target = fixtures::dashboard_with_filters(pool, b.id, fields).await;
        Self {
            source,
            target,
            database,
            admin,
        }
    }

    fn card(&self) -> Value {
        json!({
            "dashboard_id": self.source.id, "project_id": self.database,
            "title": "Orders", "chart_type": "bar", "width": 2, "height": 2, "position": 0,
            "sql_query": "SELECT 'Jeddah' AS city, 1 AS total",
            "visual_config": {"x": "city", "y": ["total"], "board_link": {
                "dashboard_id": self.target.id, "column": "city", "target": "delivery_city",
                "filters": [{"source": "ordered", "target": "purchased"}]
            }}
        })
    }

    fn assert_link(&self, widget: &Value) {
        assert_eq!(
            widget["visual_config"]["board_link"],
            self.card()["visual_config"]["board_link"]
        );
    }

    async fn create(&self, state: &AppState) -> i64 {
        let sent = call(state, Method::POST, CARDS, &self.admin, Some(self.card()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
        self.assert_link(&sent.body);
        sent.body["id"].as_i64().unwrap()
    }

    async fn read(&self, state: &AppState, cookie: &str, suffix: &str) -> Value {
        let uri = format!("/api/v1/dashboards/{}{suffix}", self.source.id);
        let sent = call(state, Method::GET, &uri, cookie, None).await.unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        assert_eq!(sent.body["widgets"][0]["title"], "Orders");
        sent.body
    }

    async fn change_target(&self, state: &AppState, folder: i64, filters: Vec<DashboardFilter>) {
        let input = DashboardInput {
            title: "Shipping details".into(),
            description: String::new(),
            filters,
        };
        dashboards::update(&state.pool, self.target.id, folder, &input)
            .await
            .unwrap();
    }
}

async fn update(state: &AppState, cookie: &str, id: i64, mut card: Value) -> Sent {
    card.as_object_mut().unwrap().remove("dashboard_id");
    let uri = format!("{CARDS}/{id}");
    call(state, Method::PUT, &uri, cookie, Some(card))
        .await
        .unwrap()
}

#[tokio::test]
async fn an_author_cannot_link_to_a_board_they_cannot_read() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let pool = &state.pool;
    let folders = [(boards.source.folder_id, true)];
    let role = roles::role(pool, "Authors", &folders, &[boards.database]).await;
    let (_, cookie) = roles::holder(pool, "builder@example.test", role).await;
    let sent = call(&state, Method::POST, CARDS, &cookie, Some(boards.card()))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({"code": "not_found"}));
    let cards = widgets::list(pool, boards.source.id).await.unwrap();
    assert!(cards.is_empty());

    let id = boards.create(&state).await;
    let sent = update(&state, &cookie, id, boards.card()).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    let folders = [
        (boards.source.folder_id, true),
        (boards.target.folder_id, false),
    ];
    let role = roles::role(pool, "Both", &folders, &[boards.database]).await;
    let (_, cookie) = roles::holder(pool, "other@example.test", role).await;
    let sent = update(&state, &cookie, id, boards.card()).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    boards.assert_link(&sent.body);
}

fn assert_redacted(page: &Value) {
    let encoded = page.to_string();
    for hidden in [
        "board_link",
        "delivery_city",
        "purchased",
        "Shipping details",
    ] {
        assert!(!encoded.contains(hidden), "{hidden}");
    }
    assert_eq!(page["widgets"][0]["visual_config"]["x"], "city");
}

#[tokio::test]
async fn losing_the_target_keeps_the_source_but_no_mapping_even_in_peek() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    boards.create(&state).await;
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, user.id, boards.source.folder_id).await;
    fixtures::grant_folder(pool, user.id, boards.target.folder_id).await;
    let page = boards.read(&state, &cookie, "").await;
    boards.assert_link(&page["widgets"][0]);
    assert!(page["widgets"][0].get("sql_query").is_none());

    fixtures::revoke_folder(pool, user.id, boards.target.folder_id).await;
    for suffix in ["", "?peek=1"] {
        assert_redacted(&boards.read(&state, &cookie, suffix).await);
    }
    trash::trash_dashboard(pool, boards.target.id)
        .await
        .unwrap();
    assert_redacted(&boards.read(&state, &boards.admin, "").await);
}

#[tokio::test]
async fn a_moved_or_protected_destination_disappears_without_hiding_the_source() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    boards.create(&state).await;
    let pool = &state.pool;
    let other = fixtures::folder(pool, "Other project", 1).await;
    boards
        .change_target(&state, other.id, boards.target.filters.clone())
        .await;
    assert_redacted(&boards.read(&state, &boards.admin, "").await);
    let sent = call(
        &state,
        Method::POST,
        CARDS,
        &boards.admin,
        Some(boards.card()),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);

    boards
        .change_target(
            &state,
            boards.target.folder_id,
            boards.target.filters.clone(),
        )
        .await;
    let private = fixtures::project(pool, "private", true).await;
    fixtures::widget(pool, boards.target.id, private.id, "Delivery", 0).await;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, user.id, boards.source.folder_id).await;
    fixtures::grant_folder(pool, user.id, boards.target.folder_id).await;
    let page = boards.read(&state, &cookie, "").await;
    boards.assert_link(&page["widgets"][0]);
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(private.id)
        .execute(pool)
        .await
        .unwrap();
    assert_redacted(&boards.read(&state, &cookie, "?peek=1").await);
}

#[tokio::test]
async fn direct_writes_reject_untrusted_mark_fields_and_duplicate_targets() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let id = boards.create(&state).await;
    for (path, bad) in [
        ("/board_link/dashboard_id", json!(boards.source.id)),
        ("/board_link/dashboard_id", json!("https://example.test")),
        ("/board_link/column", json!("total")),
        ("/x", Value::Null),
        ("/board_link/target", json!("absent")),
        ("/board_link/filters/0/target", json!("delivery_city")),
        ("/board_link/filters/0/source", json!("absent")),
    ] {
        let mut card = boards.card();
        *card["visual_config"].pointer_mut(path).unwrap() = bad;
        let sent = update(&state, &boards.admin, id, card).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{path}");
    }
    for key in ["url", "path", "title"] {
        let mut card = boards.card();
        card["visual_config"]["board_link"][key] = json!("external");
        let sent = update(&state, &boards.admin, id, card).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    let mut card = boards.card();
    card["chart_type"] = json!("kpi");
    let sent = update(&state, &boards.admin, id, card).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    let page = boards.read(&state, &boards.admin, "").await;
    boards.assert_link(&page["widgets"][0]);
}

#[tokio::test]
async fn a_stale_pair_fails_as_a_whole_until_the_author_removes_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let id = boards.create(&state).await;
    let mut changed = month("purchased");
    changed.kind = FilterKind::Number;
    changed.allowed_values.clear();
    let mut limited = month("purchased");
    limited.allowed_values.pop();
    for field in [changed, fixtures::text_filter("purchased"), limited] {
        let filters = vec![fixtures::text_filter("delivery_city"), field];
        boards
            .change_target(&state, boards.target.folder_id, filters)
            .await;
        assert_redacted(&boards.read(&state, &boards.admin, "").await);
        let sent = update(&state, &boards.admin, id, boards.card()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    }

    let mut card = boards.card();
    card["visual_config"]["board_link"]["filters"] = json!([]);
    let sent = update(&state, &boards.admin, id, card).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body["visual_config"]["board_link"]["filters"],
        json!([])
    );
}

#[tokio::test]
async fn appearance_only_cannot_replace_or_remove_the_link() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let id = boards.create(&state).await;
    let pool = &state.pool;
    let folders = [
        (boards.source.folder_id, true),
        (boards.target.folder_id, false),
    ];
    let role = roles::role(pool, "Designers", &folders, &[]).await;
    let (_, cookie) = roles::holder(pool, "looks@example.test", role).await;
    let mut card = boards.card();
    card["sql_query"] = json!("");
    card["visual_config"]["board_link"]["filters"] = json!([]);
    let sent = update(&state, &cookie, id, card.clone()).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);

    card["visual_config"]
        .as_object_mut()
        .unwrap()
        .remove("board_link");
    card["title"] = json!("Orders by city");
    let sent = update(&state, &cookie, id, card).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert!(sent.body.get("sql_query").is_none());
    boards.assert_link(&sent.body);
}

#[tokio::test]
async fn a_board_link_cannot_be_published_as_a_shared_question() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let id = boards.create(&state).await;
    let uri = format!("{CARDS}/{id}/question");
    let body = json!({"folder_id": boards.source.folder_id});
    let sent = call(&state, Method::POST, &uri, &boards.admin, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    let saved = widgets::get(&state.pool, id).await.unwrap();
    assert!(saved.widget.question.is_none());
    let mut question = boards.card();
    for key in ["dashboard_id", "position", "height", "width"] {
        question.as_object_mut().unwrap().remove(key);
    }
    question["folder_id"] = json!(boards.source.folder_id);
    question["filters"] = json!([]);
    let sent = call(
        &state,
        Method::POST,
        "/api/v1/admin/questions",
        &boards.admin,
        Some(question),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn deletion_before_delivery_blocks_even_an_unprotected_link() {
    use tower::ServiceExt;

    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    boards.create(&state).await;
    let uri = format!("/api/v1/dashboards/{}?peek=1", boards.source.id);
    let request = test_support::api_request(Method::GET, &uri, Some(&boards.admin), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    trash::trash_dashboard(&state.pool, boards.target.id)
        .await
        .unwrap();
    assert!(
        axum::body::to_bytes(response.into_body(), 64 * 1024)
            .await
            .is_err()
    );
}
