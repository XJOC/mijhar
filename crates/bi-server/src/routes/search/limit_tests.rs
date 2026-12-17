//! The limits of `GET /search/index`: how many cards an answer holds, and how
//! many statements it takes to build one.

use axum::body::to_bytes;
use axum::http::{Method, StatusCode, header};
use bi_store::models::{ChartType, Role};
use serde_json::{Value, json};
use sqlx::SqlitePool;
use tower::ServiceExt;

use super::tests::{URI, card, index, seed};
use crate::state::AppState;
use crate::test_support::counting::Counted;
use crate::test_support::{self, api_request, fixtures, signed_in};

/// Query cards on one dashboard, written in one statement.
async fn many_cards(pool: &SqlitePool, dashboard_id: i64, database: i64, count: i64) {
    // Question x and the card x that shows it, on a database with neither.
    sqlx::query(
        "WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < ?2) \
         INSERT INTO questions_all (id, project_id, title, chart_type, sql_query) \
         SELECT x, ?1, 'card ' || x, 'table', 'SELECT 1' FROM n",
    )
    .bind(database)
    .bind(count)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO widgets (dashboard_id, question_id, position) SELECT ?, id, id FROM questions",
    )
    .bind(dashboard_id)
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
    assert_eq!(counted.statements(URI, &cookie).await, few);

    // Each catalog slot requires exactly one fresh session lookup.
    // Warm both SQLite connections before the concurrent reads.
    let first = counted.state.pool.acquire().await.unwrap();
    let second = counted.state.pool.acquire().await.unwrap();
    drop((first, second));
    for n in 0..5 {
        let database = fixtures::project(&state.pool, &format!("db{n}"), true).await;
        fixtures::grant_database(&state.pool, viewer.id, database.id).await;
    }
    assert_eq!(counted.statements(URI, &cookie).await, few + 5);
    let found = index(&counted.state, &cookie).await;
    assert_eq!(found["dashboards"].as_array().unwrap().len(), 33);
    assert_eq!(found["cards"].as_array().unwrap().len(), 94);
}

#[tokio::test]
async fn a_hidden_board_before_a_full_page_does_not_truncate_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "alpha", 0).await.id;
    fixtures::grant_folder(pool, viewer.id, folder).await;
    let primary = fixtures::project(pool, "primary", true).await.id;
    let secondary = fixtures::project(pool, "secondary", true).await.id;
    let visible = fixtures::dashboard(pool, folder, "Wide").await.id;
    many_cards(pool, visible, primary, 20_000).await;
    let filters = serde_json::from_value(json!([{
        "name":"city", "label":"City", "kind":"text", "multiple":false,
        "allowed_values":[], "values_query":{"project_id":secondary,"sql":"SELECT 2"}
    }]))
    .unwrap();
    let hidden = fixtures::dashboard_with_filters(pool, folder, filters).await;
    card(
        pool,
        hidden.id,
        primary,
        "hidden sibling",
        ChartType::Table,
        0,
    )
    .await;
    sqlx::query(
        "INSERT INTO questions_all (folder_id, project_id, title, chart_type, sql_query)
                 VALUES (?1, ?2, 'hidden question', 'table', 'SELECT 2'),
                        (?1, ?3, 'visible question', 'table', 'SELECT 1')",
    )
    .bind(folder)
    .bind(secondary)
    .bind(primary)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(secondary)
        .execute(pool)
        .await
        .unwrap();

    let found = large_index(&state, &cookie).await;
    assert_eq!(found["dashboards"].as_array().unwrap().len(), 1);
    assert_eq!(found["dashboards"][0]["id"], visible);
    assert_eq!(found["questions"].as_array().unwrap().len(), 1);
    assert_eq!(found["questions"][0]["title"], "visible question");
    let cards = found["cards"].as_array().unwrap();
    assert_eq!(cards.len(), 20_000);
    assert!(cards.iter().all(|c| c["dashboard_id"] == visible));
    assert_eq!(found["truncated"], false);
}

#[tokio::test]
async fn index_body_is_withheld_after_revocation_even_if_restored() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "viewer@example.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "alpha", 0).await.id;
    fixtures::grant_folder(pool, viewer.id, folder).await;
    fixtures::dashboard(pool, folder, "Restricted").await;
    let request = api_request(Method::GET, URI, Some(&cookie), None);
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "private, no-store"
    );

    fixtures::revoke_folder(pool, viewer.id, folder).await;
    fixtures::grant_folder(pool, viewer.id, folder).await;
    assert!(to_bytes(response.into_body(), usize::MAX).await.is_err());
}

#[tokio::test]
async fn restoring_a_database_grant_while_waiting_does_not_allow_a_catalog_read() {
    use crate::auth::BrowserAccess;
    use crate::error::AppError;
    use axum::extract::FromRequestParts;
    use bi_store::repos::roles::{self, RoleInput};

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let database = fixtures::project(pool, "catalogtest", true).await;
    let role = test_support::roles::role(pool, "Readers", &[], &[database.id]).await;
    let (_, cookie) = test_support::roles::holder(pool, "viewer@example.com", role).await;
    let request = api_request(Method::GET, URI, Some(&cookie), None);
    let browser = BrowserAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let mut held = Vec::new();
    for _ in 0..state.config.max_concurrent_queries {
        held.push(state.limiter.acquire().await.unwrap());
    }
    let read = super::tables::read_all(&state, &browser, vec![(database, false)]);
    tokio::pin!(read);
    tokio::select! {
        biased;
        _ = &mut read => panic!("catalog did not wait for a slot"),
        _ = std::future::ready(()) => {}
    }
    let original = roles::get(pool, role).await.unwrap();
    for grants in [Default::default(), original.grants] {
        let input = RoleInput {
            name: original.name.clone(),
            grants,
        };
        roles::update(pool, role, &input).await.unwrap();
    }
    drop(held);
    assert!(matches!(read.await, Err(AppError::Forbidden)));
}
