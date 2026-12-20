use axum::http::{Method, StatusCode, header};
use bi_store::models::{ChartType, Dashboard, Role};
use bi_store::repos::{catalog, questions, trash, widgets};
use serde_json::{Value, json};
use sqlx::SqlitePool;
use tower::ServiceExt;

use super::{NewPlacement, Publication, card_input, insert};
use crate::state::AppState;
use crate::test_support::{self, api_request, call, cards, counting::Counted, fixtures, roles};

#[tokio::test]
async fn only_linked_cards_get_the_marker_and_never_authoring_fields() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let page = Page::new(pool).await;
    let project = page.published.model.project_id;
    let mut ordinary = card_input(&page.draft, project, "riyal", 0).unwrap();
    ordinary.sql_query = "SELECT 42 AS net_sales".into();
    widgets::create(pool, page.board.id, &ordinary)
        .await
        .unwrap();
    cards::widget_of(pool, page.board.id, project, ChartType::Text).await;
    let id = page.place(pool).await;
    let (viewer, cookie) = page.viewer(pool).await;
    let folders = [(page.board.folder_id, true)];
    let role = roles::role(pool, "Editor", &folders, &[project]).await;
    let (_, builder) = roles::holder(pool, "b@example.test", role).await;

    for (reader, sql, locked) in [
        (&cookie, false, None),
        (&builder, true, Some(false)),
        (&page.admin, true, None),
    ] {
        let body = page.read(&state, reader).await;
        let cards = body["widgets"].as_array().unwrap();
        assert_eq!(cards.len(), 3);
        assert!(cards[..2].iter().all(|c| c.get("shared_metric").is_none()));
        assert_eq!(cards[0]["project_id"], project);
        assert_eq!(cards[0].get("sql_query").is_some(), sql);
        let shared = &cards[2];
        assert_eq!(shared["id"], id);
        assert_eq!(shared["visual_config"], cards[0]["visual_config"]);
        assert_private(shared);
        assert_eq!(shared.get("locked").and_then(Value::as_bool), locked);
    }
    fixtures::revoke_folder(pool, viewer, page.board.folder_id).await;
    let denied = call(&state, Method::GET, &page.uri(), &cookie, None)
        .await
        .unwrap();
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    assert_eq!(denied.body, json!({"code":"forbidden"}));
}

fn assert_private(card: &Value) {
    assert_eq!(card["shared_metric"], true);
    assert_eq!(card["rows"], false);
    assert_eq!(card.get("project_id"), Some(&Value::Null));
    assert_eq!(card.get("question"), Some(&Value::Null));
    assert!(card["visual_config"].get("board_link").is_none());
    let allowed = [
        "id",
        "dashboard_id",
        "tab_id",
        "title",
        "chart_type",
        "shared_metric",
        "body",
        "visual_config",
        "rows",
        "position",
        "width",
        "height",
        "col",
        "row",
        "project_id",
        "question",
        "locked",
        "alerts",
    ];
    for key in card.as_object().unwrap().keys() {
        assert!(allowed.contains(&key.as_str()), "{key}");
    }
    let text = card.to_string();
    for hidden in ["private_branch", "private_metric", "private_source"] {
        assert!(!text.contains(hidden), "{hidden}");
    }
}

#[tokio::test]
async fn the_marker_does_not_bypass_source_protection_even_in_peek() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let page = Page::new(pool).await;
    page.place(pool).await;
    let (_, cookie) = page.viewer(pool).await;
    assert_private(&page.read(&state, &cookie).await["widgets"][0]);
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(page.published.model.project_id)
        .execute(pool)
        .await
        .unwrap();
    for uri in [page.uri(), format!("{}?peek=1", page.uri())] {
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
}

#[tokio::test]
async fn a_neighboring_board_link_keeps_its_own_access_check() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let page = Page::new(pool).await;
    let (_, cookie) = page.viewer(pool).await;
    let filters = vec![fixtures::text_filter("delivery_city")];
    let dest = fixtures::dashboard_with_filters(pool, page.board.folder_id, filters).await;
    let link = json!({
        "dashboard_id": dest.id, "column":"city", "target":"delivery_city", "filters":[]
    });
    let mut input = card_input(&page.draft, page.published.model.project_id, "riyal", 0).unwrap();
    input.chart_type = ChartType::Bar;
    input.sql_query = "SELECT 'East' AS city, 1 AS n".into();
    input.visual_config = serde_json::from_value(json!({
        "x":"city", "y":["n"], "board_link":link
    }))
    .unwrap();
    widgets::create(pool, page.board.id, &input).await.unwrap();
    page.place(pool).await;
    let shown = page.read(&state, &cookie).await;
    assert_eq!(shown["widgets"][0]["visual_config"]["board_link"], link);
    assert_private(&shown["widgets"][1]);

    trash::trash_dashboard(pool, dest.id).await.unwrap();
    let hidden = page.read(&state, &cookie).await;
    assert!(!hidden.to_string().contains("delivery_city"));
    assert_private(&hidden["widgets"][1]);
}

#[tokio::test]
async fn an_empty_query_without_a_reference_is_not_a_metric_or_editable_sql() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let page = Page::new(pool).await;
    let input = card_input(&page.draft, page.published.model.project_id, "riyal", 0).unwrap();
    widgets::create(pool, page.board.id, &input).await.unwrap();
    let sent = call(&state, Method::GET, &page.uri(), &page.admin, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({"code":"conflict"}));
}

#[tokio::test]
async fn a_changed_placement_invalidates_pending_json_and_withdrawal_keeps_the_marker() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let page = Page::new(pool).await;
    let uri = format!("{}?peek=1", page.uri());
    let request = api_request(Method::GET, &uri, Some(&page.admin), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    page.place(pool).await;
    assert!(
        axum::body::to_bytes(response.into_body(), 64 * 1024)
            .await
            .is_err()
    );

    let metric = &page.published.metric;
    let mut tx = pool.begin().await.unwrap();
    catalog::stop_metric_in(&mut tx, metric.id, metric.revision)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    let fresh = call(&state, Method::GET, &uri, &page.admin, None)
        .await
        .unwrap();
    assert_eq!(fresh.status, StatusCode::OK);
    assert_private(&fresh.body["widgets"][0]);
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn reading_more_placements_costs_no_extra_statements() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let page = Page::new(pool).await;
    page.place(pool).await;
    let counted = Counted::new(&state, "metric-page-count").await;
    let uri = format!("{}?peek=1", page.uri());
    counted.statements(&uri, &page.admin).await;
    let one = counted.statements(&uri, &page.admin).await;
    assert!(one > 0);
    for _ in 0..6 {
        page.place(pool).await;
    }
    assert_eq!(counted.statements(&uri, &page.admin).await, one);
    let body = page.read(&state, &page.admin).await;
    let cards = body["widgets"].as_array().unwrap();
    assert_eq!(cards.len(), 7);
    for card in cards {
        assert_private(card);
    }
}

#[tokio::test]
async fn a_preexisting_public_link_cannot_reveal_a_metric_board() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let page = Page::new(pool).await;
    let project = page.published.model.project_id;
    fixtures::widget(pool, page.board.id, project, "Other", 0).await;
    let path = format!("/api/v1/admin/dashboards/{}/public-links", page.board.id);
    let filters = json!({"filters":{}});
    let link = call(&state, Method::POST, &path, &page.admin, Some(filters))
        .await
        .unwrap();
    assert_eq!(link.status, StatusCode::CREATED);
    let uri = format!("/api/v1/public/{}", link.body["token"].as_str().unwrap());
    let open = || test_support::send(&state, api_request(Method::GET, &uri, None, None));
    let before = open().await.unwrap();
    assert_eq!(before.status, StatusCode::OK);
    assert!(before.body["widgets"][0].get("shared_metric").is_none());

    // Seed a stale link below the route that rejects placements on pinned boards.
    page.place(pool).await;
    let denied = open().await.unwrap();
    assert_eq!(denied.status, StatusCode::NOT_FOUND);
    assert_eq!(denied.body, json!({"code":"public_link_not_found"}));

    let folders = [(page.board.folder_id, true)];
    let role = roles::role(pool, "Editor", &folders, &[]).await;
    let (_, editor) = roles::holder(pool, "e@example.test", role).await;
    let signed = page.read(&state, &editor).await;
    assert_eq!(signed["lock"], "public_link");
    assert_eq!(signed["delete_lock"], "public_link");
    assert_private(&signed["widgets"][1]);
}

struct Page {
    board: Dashboard,
    published: Publication,
    draft: NewPlacement,
    admin: String,
}

impl Page {
    async fn new(pool: &SqlitePool) -> Self {
        let published = publish(pool).await;
        let folder = fixtures::folder(pool, "Dashboards", 1).await;
        let board = fixtures::dashboard(pool, folder.id, "Daily").await;
        let draft = serde_json::from_value(json!({
            "dashboard_id": board.id, "title": "Sales",
            "metric_id": published.metric.id, "revision": published.metric.revision,
            "bindings": {"branch_field":"branch","branch_value":"private_branch"}
        }))
        .unwrap();
        let (_, admin) = test_support::signed_in(pool, "a@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        Self {
            board,
            published,
            draft,
            admin,
        }
    }

    async fn place(&self, pool: &SqlitePool) -> i64 {
        let mut tx = pool.begin().await.unwrap();
        let placed = insert(&mut tx, &self.board, &self.draft, &self.published)
            .await
            .unwrap();
        tx.commit().await.unwrap();
        placed.widget_id
    }

    fn uri(&self) -> String {
        format!("/api/v1/dashboards/{}", self.board.id)
    }

    async fn viewer(&self, pool: &SqlitePool) -> (i64, String) {
        let (user, cookie) = test_support::signed_in(pool, "v@example.test", Role::Viewer, 3600)
            .await
            .unwrap();
        fixtures::grant_folder(pool, user.id, self.board.folder_id).await;
        (user.id, cookie)
    }

    async fn read(&self, state: &AppState, cookie: &str) -> Value {
        let result = call(state, Method::GET, &self.uri(), cookie, None)
            .await
            .unwrap();
        assert_eq!(result.status, StatusCode::OK, "{result:?}");
        result.body
    }
}

async fn publish(pool: &SqlitePool) -> Publication {
    let folder = fixtures::folder(pool, "Source", 0).await;
    let project = fixtures::project(pool, "sales", true).await;
    let def = serde_json::from_value(json!({
        "version":1, "table":"private_source", "joins":[], "computed":[], "conditions":[],
        "columns":[], "measures":[], "breakdowns":[], "sort":[], "limit":null
    }))
    .unwrap();
    let question = questions::QuestionInput {
        folder_id: folder.id,
        project_id: project.id,
        title: "Source".into(),
        chart_type: ChartType::Table,
        sql_query: bi_store::builder::generate_sql(&def).unwrap(),
        builder: Some(def),
        rows_sql: None,
        visual_config: Default::default(),
        filters: vec![],
    };
    let source = questions::create(pool, &question).await.unwrap();
    let fields = ["gross", "refund", "branch"].map(|key| {
        let money = key != "branch";
        json!({
            "key":key, "column":key, "label":key, "description":"", "stamp":"approved",
            "data_type": if money { "decimal" } else { "varchar" },
            "meaning": if money { "money" } else { "dimension" },
            "unit":money.then_some("riyal")
        })
    });
    let definition = serde_json::from_value(json!({
        "name":"Source", "grain":"Receipt", "description":"", "row_stamp":"rows", "fields":fields
    }))
    .unwrap();
    let mut tx = pool.begin().await.unwrap();
    let model = catalog::save_model_in(&mut tx, source.id, project.id, 0, &definition)
        .await
        .unwrap();
    let draft = serde_json::from_value(json!({
        "id":0, "revision":0, "model_id":model.id, "name":"private_metric",
        "formula":{"unit":"riyal", "gross":"gross", "returns":"refund"}
    }))
    .unwrap();
    let metric = catalog::save_metric_in(&mut tx, &draft, model.revision)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    Publication { model, metric }
}
