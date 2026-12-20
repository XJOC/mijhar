use axum::body::to_bytes;
use axum::http::{Method, StatusCode, header};
use bi_engine::limits::Output;
use bi_store::json_fields::{BoardLink, DashboardFilter, ValuesQuery};
use bi_store::models::{ChartType, Dashboard, Role, User};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::{trash, users, widgets};
use serde_json::{Value, json};
use tower::ServiceExt;

use super::Route;
use super::tests::single;
use crate::error::AppError;
use crate::query::cache::{self, LinkedValues, ValuesOwner};
use crate::query::filters::FilterValues;
use crate::routes::widgets::Target;
use crate::state::AppState;
use crate::test_support::{self, Sent, api_request, call, fixtures, signed_in};

struct Boards {
    user: User,
    cookie: String,
    widget: i64,
    destination: Dashboard,
}

impl Boards {
    async fn new(state: &AppState) -> Self {
        let pool = &state.pool;
        let root = fixtures::folder(pool, "Shop", 0).await;
        let orders = fixtures::subfolder(pool, root.id, "Orders", 0).await;
        let shipping = fixtures::subfolder(pool, root.id, "Shipping", 1).await;
        let (viewer, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
            .await
            .unwrap();
        fixtures::grant_folder(pool, viewer.id, orders.id).await;
        fixtures::grant_folder(pool, viewer.id, shipping.id).await;
        let user = users::get(pool, viewer.id).await.unwrap();
        let database = fixtures::project(pool, "orders", true).await;
        let source = fixtures::dashboard(pool, orders.id, "Overview").await;
        let mut month = single("month");
        month.default_values = vec!["2026-11".into()];
        let fields = vec![single("delivery_city"), month];
        let destination = fixtures::dashboard_with_filters(pool, shipping.id, fields).await;
        let sql = "SELECT 'Jeddah' AS city, 900 AS n";
        let widget = fixtures::sql_widget(pool, source.id, database.id, sql).await;
        let id = widget.id;
        let mut input = fixtures::input_of(widget);
        input.chart_type = ChartType::Bar;
        input.visual_config.x = Some("city".into());
        input.visual_config.y = vec!["n".into()];
        input.visual_config.board_link = Some(BoardLink {
            dashboard_id: destination.id,
            column: "city".into(),
            target: "delivery_city".into(),
            filters: vec![],
        });
        widgets::update(pool, id, &input).await.unwrap();
        Self {
            user,
            cookie,
            widget: id,
            destination,
        }
    }

    fn uri(&self) -> String {
        format!("/api/v1/widgets/{}/board-link", self.widget)
    }

    async fn warm(&self, state: &AppState) {
        let target = Target::open(state, &self.user, self.widget).await.unwrap();
        let key = target.signed_key(&self.user, &FilterValues::new()).unwrap();
        let result = r#"{"columns":["city","n"],"rows":[["Jeddah",900]],"truncated":false}"#;
        let output = Output {
            chunks: vec![result.as_bytes().to_vec()],
            rows: 1,
            truncated: false,
        };
        let revision = cache::generation(&state.pool).await.unwrap();
        state.cache.keep_at(revision, target.owner(), key, output);
    }

    async fn post(&self, state: &AppState, body: Value) -> Sent {
        call(state, Method::POST, &self.uri(), &self.cookie, Some(body))
            .await
            .unwrap()
    }

    async fn replace_fields(&self, state: &AppState, filters: Vec<DashboardFilter>) -> Dashboard {
        let board = &self.destination;
        let input = DashboardInput {
            title: board.title.clone(),
            description: board.description.clone(),
            filters,
        };
        dashboards::update(&state.pool, board.id, board.folder_id, &input)
            .await
            .unwrap()
    }
}

fn body() -> Value {
    json!({"column":"city","value":"Jeddah","filters":{}})
}

#[tokio::test]
async fn a_warm_widget_proves_the_raw_mark_but_never_grants_access() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    boards.warm(&state).await;
    let sent = boards.post(&state, body()).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(
        sent.body,
        json!({"dashboard_id":boards.destination.id,"filters":{"delivery_city":["Jeddah"]}})
    );
    for bad in [
        json!({"column":"city","value":"Other","filters":{}}),
        json!({"column":"n","value":"900","filters":{}}),
        json!({"column":"city","value":"Jeddah","filters":{"month":["2026-11"]}}),
    ] {
        let sent = boards.post(&state, bad).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({"code":"invalid_input"}));
    }

    fixtures::revoke_folder(&state.pool, boards.user.id, boards.destination.folder_id).await;
    boards.warm(&state).await;
    let sent = boards.post(&state, body()).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({"code":"not_found"}));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_changed_default_invalidates_the_initial_check_even_without_protected_sources() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let (route, _, _) = Route::load(&state, &boards.user, boards.widget)
        .await
        .unwrap();
    let mut filters = boards.destination.filters.clone();
    filters[1].default_values = vec!["2026-10".into()];
    boards.replace_fields(&state, filters).await;
    assert!(matches!(
        route.recheck(&state, &boards.user).await,
        Err(AppError::Conflict)
    ));
}

#[tokio::test]
async fn revocation_after_headers_stops_the_destination_id_and_values() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    boards.warm(&state).await;
    let request = api_request(
        Method::POST,
        &boards.uri(),
        Some(&boards.cookie),
        Some(body()),
    );
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );
    fixtures::revoke_folder(&state.pool, boards.user.id, boards.destination.folder_id).await;
    assert!(to_bytes(response.into_body(), 1024).await.is_err());
}

#[tokio::test]
async fn deleting_an_unprotected_destination_stops_a_pending_response() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    boards.warm(&state).await;
    let revision = cache::generation(&state.pool).await.unwrap();
    let request = api_request(
        Method::POST,
        &boards.uri(),
        Some(&boards.cookie),
        Some(body()),
    );
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    trash::trash_dashboard(&state.pool, boards.destination.id)
        .await
        .unwrap();
    assert_eq!(cache::generation(&state.pool).await.unwrap(), revision);
    assert!(to_bytes(response.into_body(), 1024).await.is_err());
}

#[tokio::test]
async fn hidden_filter_dependencies_block_even_a_warm_click() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let pool = &state.pool;
    let database = fixtures::project(pool, "restricted", true).await;
    let mut filters = boards.destination.filters.clone();
    filters.push(fixtures::values_filter(
        "zone",
        database.id,
        "SELECT zone FROM areas",
    ));
    boards.replace_fields(&state, filters).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(database.id)
        .execute(pool)
        .await
        .unwrap();
    boards.warm(&state).await;
    let sent = boards.post(&state, body()).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({"code":"not_found"}));
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn the_unmapped_default_needs_a_complete_list_and_the_exact_key() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let pool = &state.pool;
    let database = fixtures::project(pool, "months", true).await;
    let mut filters = boards.destination.filters.clone();
    filters[1].values_query = Some(ValuesQuery {
        project_id: database.id,
        sql: "SELECT id, label FROM months".into(),
    });
    let board = boards.replace_fields(&state, filters).await;
    boards.warm(&state).await;
    let owner = ValuesOwner {
        dashboard_id: board.id,
        project_id: database.id,
    };
    let revision = cache::generation(pool).await.unwrap();
    let definition = cache::definition(&database, &board.filters).unwrap();
    for (key, truncated, status) in [
        ("2026-11", false, StatusCode::OK),
        ("2026-10", false, StatusCode::UNPROCESSABLE_ENTITY),
        ("2026-11", true, StatusCode::UNPROCESSABLE_ENTITY),
    ] {
        let data = json!({
            "columns":["id","label"],"rows":[[key,"2026-11"]],"truncated":truncated
        });
        let output = Output {
            chunks: vec![serde_json::to_vec(&data).unwrap()],
            rows: 1,
            truncated,
        };
        state
            .cache
            .keep_values_at(revision, definition, owner, "month", output);
        let sent = boards.post(&state, body()).await;
        assert_eq!(sent.status, status, "{sent:?}");
        assert!(sent.body["filters"].get("month").is_none());
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
}

fn one_key(column: &str, key: &str) -> Output {
    let data = json!({"columns":[column],"rows":[[key]],"truncated":false});
    Output {
        chunks: vec![serde_json::to_vec(&data).unwrap()],
        rows: 1,
        truncated: false,
    }
}

#[tokio::test]
async fn a_mark_for_a_child_must_belong_to_the_default_parent() {
    let (_dir, state) = test_support::state().await.unwrap();
    let boards = Boards::new(&state).await;
    let pool = &state.pool;
    let database = fixtures::project(pool, "locations", true).await;
    let list = |name, key| {
        let sql =
            format!("SELECT DISTINCT {key} FROM branches WHERE {key} IS NOT NULL ORDER BY {key}");
        let mut filter = fixtures::values_filter(name, database.id, &sql);
        filter.multiple = false;
        filter
    };
    let mut region = list("region", "region_id");
    region.default_values = vec!["west".into()];
    let mut city = list("delivery_city", "city_id");
    city.depends_on = Some("region".into());
    let board = boards.replace_fields(&state, vec![city, region]).await;
    boards.warm(&state).await;
    let parent = LinkedValues {
        owner: ValuesOwner {
            dashboard_id: board.id,
            project_id: database.id,
        },
        user_id: boards.user.id,
        revision: cache::generation(pool).await.unwrap(),
        definition: cache::definition(
            &database,
            (
                &board.filters,
                board.updated_at.to_string(),
                boards.user.role_id,
            ),
        )
        .unwrap(),
        filter: "region",
        parent: None,
    };
    let hit = state
        .cache
        .keep_linked_at(parent, one_key("region_id", "west"))
        .unwrap();
    let child = LinkedValues {
        filter: "delivery_city",
        parent: Some(("region", "west", hit.expires_at)),
        ..parent
    };
    for (key, status) in [
        ("Khobar", StatusCode::UNPROCESSABLE_ENTITY),
        ("Jeddah", StatusCode::OK),
    ] {
        state
            .cache
            .keep_linked_at(child, one_key("city_id", key))
            .unwrap();
        let sent = boards.post(&state, body()).await;
        assert_eq!(sent.status, status, "{sent:?}");
        assert!(sent.body["filters"].get("region").is_none());
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
}
