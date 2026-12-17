use axum::http::Method;
use bi_store::models::Role;
use bi_store::repos::dashboards::{self, DashboardInput};

use super::{
    FilterValues, Owner, StatusCode, board, cached, fixtures, json, open, run, test_support,
};
use crate::state::AppState;

#[tokio::test]
async fn removing_a_protected_values_query_never_revives_the_second_token() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = test_support::signed_in(pool, "links@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (project_id, dashboard_id, widget_id) = board(&state).await;
    let owner = Owner {
        project_id,
        dashboard_id,
        widget_id,
    };
    let source = fixtures::project(pool, "values", true).await;
    let board = dashboards::get(pool, dashboard_id).await.unwrap();
    let mut input = DashboardInput {
        title: board.title,
        description: board.description,
        filters: board.filters,
    };
    let dependency = fixtures::values_filter("region", source.id, "SELECT 1");
    input.filters.push(dependency);
    dashboards::update(pool, dashboard_id, board.folder_id, &input)
        .await
        .unwrap();
    let first = working_link(&state, &cookie, owner).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(source.id)
        .execute(pool)
        .await
        .unwrap();
    denied(&state, owner, &first).await;

    let dependency = input.filters.pop().unwrap();
    dashboards::update(pool, dashboard_id, board.folder_id, &input)
        .await
        .unwrap();
    let second = working_link(&state, &cookie, owner).await;
    assert!(first != second);

    input.filters.push(dependency);
    dashboards::update(pool, dashboard_id, board.folder_id, &input)
        .await
        .unwrap();
    denied(&state, owner, &second).await;

    input.filters.pop().unwrap();
    dashboards::update(pool, dashboard_id, board.folder_id, &input)
        .await
        .unwrap();
    denied(&state, owner, &second).await;
    let fresh = working_link(&state, &cookie, owner).await;
    assert!(fresh != second);
    denied(&state, owner, &second).await;
}

async fn working_link(state: &AppState, cookie: &str, owner: Owner) -> String {
    let uri = format!(
        "/api/v1/admin/dashboards/{}/public-links",
        owner.dashboard_id
    );
    let body = json!({"filters": {}});
    let sent = test_support::call(state, Method::POST, &uri, cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED);
    let token = sent.body["token"].as_str().unwrap();
    cached(owner, FilterValues::new(), state).await;
    assert_eq!(open(state, token).await.status, StatusCode::OK);
    let hit = run(state, token, owner.widget_id).await;
    assert_eq!(hit.status, StatusCode::OK);
    assert_eq!(hit.body["rows"], json!([[7]]));
    token.to_owned()
}

async fn denied(state: &AppState, owner: Owner, token: &str) {
    // A revision change alone must not explain the missing result.
    let (revision, key) = cached(owner, FilterValues::new(), state).await;
    assert!(
        state
            .cache
            .get_at(revision, owner.widget_id, &key)
            .is_some()
    );
    for sent in [
        open(state, token).await,
        run(state, token, owner.widget_id).await,
    ] {
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
        assert_eq!(sent.body, json!({"code":"public_link_not_found"}));
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
    let trace: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM public_links WHERE token_hash = ?) OR EXISTS(SELECT 1 FROM recent_views)"
    )
    .bind(crate::auth::stored_id(token))
    .fetch_one(&state.pool)
    .await
    .unwrap();
    assert!(!trace);
}
