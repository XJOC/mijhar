//! `GET /search/index` over a store of two projects: who finds which names.

use axum::body::to_bytes;
use axum::http::{Method, StatusCode};
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Role};
use bi_store::repos::widgets::{self, WidgetInput};
use serde_json::{Value, json};
use sqlx::SqlitePool;
use tower::ServiceExt;

use crate::state::AppState;
use crate::test_support::counting::Counted;
use crate::test_support::{self, api_request, call, fixtures, roles, signed_in};

pub(super) const URI: &str = "/api/v1/search/index";

/// Project "alpha" holds folder "A" (dashboard "Revenue"), which holds "A1"
/// (dashboard "Deep"), and folder "B" (dashboard "Beside"). Project "beta"
/// holds "C" (dashboard "Other"). Every dashboard has query cards; "Revenue"
/// has a heading and a text card too.
struct Seed {
    alpha: i64,
    a: i64,
    a1: i64,
    b: i64,
    beta: i64,
    c: i64,
    revenue: i64,
    deep: i64,
    beside: i64,
    other: i64,
    /// The cards of "Revenue", "Deep", "Beside" and "Other" that run a query.
    total: i64,
    by_day: i64,
    deep_card: i64,
    beside_card: i64,
    other_card: i64,
    sales: i64,
}

async fn card(
    pool: &SqlitePool,
    dashboard_id: i64,
    database: i64,
    title: &str,
    chart_type: ChartType,
    position: i64,
) -> i64 {
    let text = chart_type.is_text();
    let input = WidgetInput {
        builder: None,
        tab_id: None,
        title: if text {
            String::new()
        } else {
            title.to_owned()
        },
        chart_type,
        sql_query: if text {
            String::new()
        } else {
            "SELECT secret_column FROM hidden_table".to_owned()
        },
        body: text.then(|| title.to_owned()),
        visual_config: VisualConfig::default(),
        position,
        width: if text { 4 } else { 2 },
        height: if text { 1 } else { 2 },
        project_id: (!text).then_some(database),
        rows_sql: None,
    };
    widgets::create(pool, dashboard_id, &input)
        .await
        .unwrap()
        .id
}

async fn seed(pool: &SqlitePool) -> Seed {
    let alpha = fixtures::folder(pool, "alpha", 0).await.id;
    let beta = fixtures::folder(pool, "beta", 1).await.id;
    let a = fixtures::subfolder(pool, alpha, "A", 0).await.id;
    let a1 = fixtures::subfolder(pool, a, "A1", 0).await.id;
    let b = fixtures::subfolder(pool, alpha, "B", 1).await.id;
    let c = fixtures::subfolder(pool, beta, "C", 0).await.id;
    let revenue = fixtures::dashboard(pool, a, "Revenue").await.id;
    let deep = fixtures::dashboard(pool, a1, "Deep").await.id;
    let beside = fixtures::dashboard(pool, b, "Beside").await.id;
    let other = fixtures::dashboard(pool, c, "Other").await.id;
    let sales = fixtures::project(pool, "sales", true).await.id;
    card(pool, revenue, sales, "A heading", ChartType::Heading, 0).await;
    // Added out of order: the index follows the cards' positions.
    let by_day = card(pool, revenue, sales, "By day", ChartType::Line, 2).await;
    let total = card(pool, revenue, sales, "Total", ChartType::Kpi, 1).await;
    card(pool, revenue, sales, "A private note", ChartType::Text, 3).await;
    let deep_card = card(pool, deep, sales, "Deep rows", ChartType::Table, 0).await;
    let beside_card = card(pool, beside, sales, "Costs", ChartType::Bar, 0).await;
    let other_card = card(pool, other, sales, "Beta count", ChartType::Pie, 0).await;
    Seed {
        alpha,
        a,
        a1,
        b,
        beta,
        c,
        revenue,
        deep,
        beside,
        other,
        total,
        by_day,
        deep_card,
        beside_card,
        other_card,
        sales,
    }
}

async fn index(state: &AppState, cookie: &str) -> Value {
    let sent = call(state, Method::GET, URI, cookie, None).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    sent.body
}

fn names<'a>(index: &'a Value, list: &str, key: &str) -> Vec<&'a str> {
    let items = index[list].as_array().unwrap();
    items.iter().map(|i| i[key].as_str().unwrap()).collect()
}

#[tokio::test]
async fn a_viewer_finds_what_their_tree_shows_and_nothing_else() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let s = seed(&state.pool).await;
    fixtures::grant_folder(&state.pool, viewer.id, s.alpha).await;

    // Names only: no SQL, no text of a card, no value, nothing of "beta".
    assert_eq!(
        index(&state, &cookie).await,
        json!({
            "folders": [
                { "id": s.alpha, "parent_id": null, "name": "alpha" },
                { "id": s.a, "parent_id": s.alpha, "name": "A" },
                { "id": s.a1, "parent_id": s.a, "name": "A1" },
                { "id": s.b, "parent_id": s.alpha, "name": "B" },
            ],
            "dashboards": [
                { "id": s.beside, "folder_id": s.b, "title": "Beside" },
                { "id": s.deep, "folder_id": s.a1, "title": "Deep" },
                { "id": s.revenue, "folder_id": s.a, "title": "Revenue" },
            ],
            "cards": [
                { "id": s.beside_card, "dashboard_id": s.beside, "title": "Costs", "chart_type": "bar" },
                { "id": s.deep_card, "dashboard_id": s.deep, "title": "Deep rows", "chart_type": "table" },
                { "id": s.total, "dashboard_id": s.revenue, "title": "Total", "chart_type": "kpi" },
                { "id": s.by_day, "dashboard_id": s.revenue, "title": "By day", "chart_type": "line" },
            ],
            "databases": [],
            "truncated": false,
        })
    );
}

#[tokio::test]
async fn a_grant_on_a_deep_folder_names_the_folders_above_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let s = seed(&state.pool).await;
    fixtures::grant_folder(&state.pool, viewer.id, s.a1).await;

    let found = index(&state, &cookie).await;
    assert_eq!(
        found["folders"],
        json!([
            { "id": s.alpha, "parent_id": null, "name": "alpha" },
            { "id": s.a, "parent_id": s.alpha, "name": "A" },
            { "id": s.a1, "parent_id": s.a, "name": "A1" },
        ])
    );
    // The dashboard of "A", above the grant, is not to be found, nor a card on it.
    assert_eq!(names(&found, "dashboards", "title"), ["Deep"]);
    assert_eq!(names(&found, "cards", "title"), ["Deep rows"]);
}

#[tokio::test]
async fn a_role_holder_finds_what_their_role_shows() {
    let (_dir, state) = test_support::state().await.unwrap();
    let s = seed(&state.pool).await;
    let role = roles::role(&state.pool, "analysts", &[(s.c, true)], &[]).await;
    let (_holder, cookie) = roles::holder(&state.pool, "r@x.com", role).await;

    let found = index(&state, &cookie).await;
    assert_eq!(
        found["folders"],
        json!([
            { "id": s.beta, "parent_id": null, "name": "beta" },
            { "id": s.c, "parent_id": s.beta, "name": "C" },
        ])
    );
    assert_eq!(
        found["dashboards"],
        json!([{ "id": s.other, "folder_id": s.c, "title": "Other" }])
    );
    assert_eq!(
        found["cards"],
        json!([{ "id": s.other_card, "dashboard_id": s.other, "title": "Beta count", "chart_type": "pie" }])
    );
}

#[tokio::test]
async fn an_admin_finds_everything() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    seed(&state.pool).await;

    let found = index(&state, &cookie).await;
    assert_eq!(
        names(&found, "folders", "name"),
        ["alpha", "A", "A1", "B", "beta", "C"]
    );
    assert_eq!(
        names(&found, "dashboards", "title"),
        ["Beside", "Deep", "Other", "Revenue"]
    );
    assert_eq!(found["cards"].as_array().unwrap().len(), 5);
}

#[tokio::test]
async fn nothing_granted_is_an_empty_index() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let s = seed(&state.pool).await;
    assert!(s.sales > 0);
    assert_eq!(
        index(&state, &cookie).await,
        json!({ "folders": [], "dashboards": [], "cards": [], "databases": [], "truncated": false })
    );
}

#[tokio::test]
async fn a_signed_out_request_finds_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    seed(&state.pool).await;
    let request = api_request(Method::GET, URI, None, None);
    let sent = test_support::send(&state, request).await.unwrap();
    assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
    assert_eq!(sent.body, json!({ "code": "unauthenticated" }));
}

/// Query cards on one dashboard, written in one statement.
async fn many_cards(pool: &SqlitePool, dashboard_id: i64, database: i64, count: i64) {
    sqlx::query(
        "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < ?3) \
         INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, position, project_id) \
         SELECT ?1, 'card ' || x, 'table', 'SELECT 1', x, ?2 FROM n",
    )
    .bind(dashboard_id)
    .bind(database)
    .bind(count)
    .execute(pool)
    .await
    .unwrap();
}

/// The index of a response too large for `call`.
async fn large_index(state: &AppState, cookie: &str) -> Value {
    let request = api_request(Method::GET, URI, Some(cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let bytes = to_bytes(response.into_body(), 4 * 1024 * 1024)
        .await
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

#[tokio::test]
async fn cards_past_twenty_thousand_are_left_out_and_said_to_be() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(&state.pool, "alpha", 0).await.id;
    let database = fixtures::project(&state.pool, "sales", false).await.id;
    let dashboard = fixtures::dashboard(&state.pool, folder, "Wide").await.id;
    many_cards(&state.pool, dashboard, database, 20_000).await;
    let found = large_index(&state, &cookie).await;
    assert_eq!(found["cards"].as_array().unwrap().len(), 20_000);
    assert_eq!(found["truncated"], json!(false));

    card(
        &state.pool,
        dashboard,
        database,
        "one more",
        ChartType::Table,
        20_001,
    )
    .await;
    let found = large_index(&state, &cookie).await;
    let cards = found["cards"].as_array().unwrap();
    assert_eq!(cards.len(), 20_000);
    assert_eq!(cards[19_999]["title"], json!("card 20000"));
    assert_eq!(found["truncated"], json!(true));
}

#[tokio::test]
async fn the_number_of_queries_does_not_grow_with_the_folders_or_dashboards() {
    let (_dir, state) = test_support::state().await.unwrap();
    // A viewer, so that grants and inheritance are on the path measured.
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let s = seed(&state.pool).await;
    fixtures::grant_folder(&state.pool, viewer.id, s.alpha).await;
    let counted = Counted::new(&state, "search-count").await;
    // The first request on a new pool also opens connections.
    counted.statements(URI, &cookie).await;
    let few = counted.statements(URI, &cookie).await;
    assert!(few > 0, "the capture saw no statement");

    let mut inner = s.alpha;
    for n in 0..30 {
        inner = if n % 6 == 0 { s.alpha } else { inner };
        inner = fixtures::subfolder(&state.pool, inner, &format!("in{n}"), 0)
            .await
            .id;
        let dashboard = fixtures::dashboard(&state.pool, inner, &format!("D{n}")).await;
        for position in 0..3 {
            card(
                &state.pool,
                dashboard.id,
                s.sales,
                "one",
                ChartType::Bar,
                position,
            )
            .await;
        }
    }
    // Nor with the databases, whose catalogs are not SQLite statements.
    for n in 0..5 {
        let database = fixtures::project(&state.pool, &format!("db{n}"), true).await;
        fixtures::grant_database(&state.pool, viewer.id, database.id).await;
    }
    assert_eq!(counted.statements(URI, &cookie).await, few);
    let found = index(&counted.state, &cookie).await;
    assert_eq!(found["dashboards"].as_array().unwrap().len(), 33);
    assert_eq!(found["cards"].as_array().unwrap().len(), 94);
}
