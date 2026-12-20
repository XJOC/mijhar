use axum::http::{Method, StatusCode};
use bi_store::json_fields::DashboardFilter;
use bi_store::models::Role;
use bi_store::repos::{dashboards, questions};
use futures_util::StreamExt;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::state::AppState;
use crate::test_support::{self, Sent, api_request, call, fixtures, locks, roles, signed_in};

const BOARDS: &str = "/api/v1/admin/dashboards";
const QUESTIONS: &str = "/api/v1/admin/questions";

fn pair(project: i64) -> [DashboardFilter; 2] {
    let list = |name: &str| {
        let sql = format!(
            "SELECT DISTINCT {name}_id FROM branches WHERE {name}_id IS NOT NULL ORDER BY {name}_id"
        );
        let mut filter = fixtures::values_filter(name, project, &sql);
        filter.multiple = false;
        filter
    };
    let mut city = list("city");
    city.depends_on = Some("region".into());
    [list("region"), city]
}

fn body(folder: i64, filters: &[DashboardFilter]) -> Value {
    json!({"folder_id": folder, "title": "Updated", "description": "", "filters": filters})
}

async fn put(state: &AppState, cookie: &str, id: i64, body: Value) -> Sent {
    let uri = format!("{BOARDS}/{id}");
    call(state, Method::PUT, &uri, cookie, Some(body))
        .await
        .unwrap()
}

#[tokio::test]
async fn removing_the_parent_or_changing_the_query_cannot_break_a_saved_pair() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "sales", true).await.id;
    let folder = fixtures::folder(pool, "Sales", 0).await.id;
    let board = fixtures::dashboard_with_filters(pool, folder, pair(project).into()).await;
    let mut changed = pair(project);
    let query = changed[1].values_query.as_mut().unwrap();
    query.sql = query.sql.replace("ORDER BY", "AND orders > 0 ORDER BY");
    for filters in [&board.filters[1..], changed.as_slice()] {
        let sent = put(&state, &cookie, board.id, body(folder, filters)).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({"code": "invalid_input"}));
        let kept = dashboards::get(pool, board.id).await.unwrap();
        assert_eq!(kept.filters, board.filters);
        assert_eq!(kept.title, board.title);
    }

    let mut independent = pair(project);
    independent[1].depends_on = None;
    let sent = put(&state, &cookie, board.id, body(folder, &independent)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["filters"], json!(independent));
}

#[tokio::test]
async fn a_missing_parent_is_rejected_on_create_even_without_a_query_in_a_draft() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(&state.pool, "Sales", 0).await.id;
    let project = fixtures::project(&state.pool, "sales", true).await.id;
    let [_, mut city] = pair(project);
    let input = body(folder, std::slice::from_ref(&city));
    let sent = call(&state, Method::POST, BOARDS, &cookie, Some(input))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    let saved = dashboards::list(&state.pool, folder).await.unwrap();
    assert!(saved.is_empty());
    city.values_query = None;
    assert!(super::validate("Draft".into(), String::new(), vec![city]).is_err());
}

#[tokio::test]
async fn questions_refuse_a_whole_pair_and_a_copied_child() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Sales", 0).await.id;
    let project = fixtures::project(pool, "sales", true).await.id;
    let filters = pair(project);
    let mut input = json!({
        "folder_id": folder, "title": "Sales", "chart_type": "table", "project_id": project,
        "sql_query": "SELECT 1", "visual_config": {"x": null, "y": []}, "filters": []
    });
    let saved = call(
        &state,
        Method::POST,
        QUESTIONS,
        &cookie,
        Some(input.clone()),
    )
    .await
    .unwrap();
    assert_eq!(saved.status, StatusCode::CREATED);
    let id = saved.body["id"].as_i64().unwrap();
    let uri = format!("{QUESTIONS}/{id}");
    for proposed in [&filters[..], &filters[1..]] {
        input["filters"] = json!(proposed);
        for (method, path) in [(Method::POST, QUESTIONS), (Method::PUT, uri.as_str())] {
            let sent = call(&state, method, path, &cookie, Some(input.clone()))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        }
    }
    assert!(questions::get(pool, id).await.unwrap().filters.is_empty());
    assert_eq!(questions::list(pool, &[folder]).await.unwrap().len(), 1);
}

#[tokio::test]
async fn even_an_admin_cannot_link_a_pinned_dashboard() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Sales", 0).await.id;
    let project = fixtures::project(pool, "sales", true).await.id;
    let public = fixtures::dashboard(pool, folder, "Public").await.id;
    let report = fixtures::dashboard(pool, folder, "Report").await.id;
    let watched = fixtures::dashboard(pool, folder, "Watched").await.id;
    let card = fixtures::sql_widget(pool, watched, project, "SELECT 1").await;
    locks::public_link(pool, public, admin.id).await;
    locks::schedule_on(pool, report, admin.id).await;
    locks::alert_on(pool, card.id, admin.id).await;
    for id in [public, report, watched] {
        let sent = put(&state, &cookie, id, body(folder, &pair(project))).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({"code": "edit_locked"}));
        assert!(dashboards::get(pool, id).await.unwrap().filters.is_empty());
    }
}

#[tokio::test]
async fn a_redacted_parent_cannot_be_borrowed_for_a_new_link() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let folder = fixtures::folder(pool, "Sales", 0).await.id;
    let project = fixtures::project(pool, "sales", true).await.id;
    let own = fixtures::project(pool, "own", true).await.id;
    let role = roles::role(pool, "Designers", &[(folder, true)], &[own]).await;
    let (_, cookie) = roles::holder(pool, "editor@example.test", role).await;
    let [parent, _] = pair(project);
    let board = fixtures::dashboard_with_filters(pool, folder, vec![parent]).await;
    let mut proposed = pair(own);
    proposed[0].values_query = None;
    let sent = put(&state, &cookie, board.id, body(folder, &proposed)).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(sent.body, json!({"code": "sql_not_allowed"}));
    let kept = dashboards::get(pool, board.id).await.unwrap();
    assert_eq!(kept.filters, board.filters);
}

#[tokio::test]
async fn reading_a_pair_does_not_grant_sql_or_the_right_to_unlink_or_delete_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let folder = fixtures::folder(pool, "Sales", 0).await.id;
    let project = fixtures::project(pool, "sales", true).await.id;
    let board = fixtures::dashboard_with_filters(pool, folder, pair(project).into()).await;
    let role = roles::role(pool, "Designers", &[(folder, true)], &[]).await;
    let (_, cookie) = roles::holder(pool, "editor@example.test", role).await;
    let uri = format!("/api/v1/dashboards/{}?peek=1", board.id);
    let sent = call(&state, Method::GET, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    let filters = &sent.body["filters"];
    assert!(filters[0].get("depends_on").is_none());
    assert_eq!(filters[1]["depends_on"], "region");
    for filter in filters.as_array().unwrap() {
        assert_eq!(filter["values_query"], json!({"project_id": project}));
    }
    let mut independent = pair(project);
    independent[1].depends_on = None;
    for filter in &mut independent {
        filter.values_query = None;
    }
    for filters in [&independent[..], &independent[1..], &independent[..1]] {
        let sent = put(&state, &cookie, board.id, body(folder, filters)).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        let kept = dashboards::get(pool, board.id).await.unwrap();
        assert_eq!(kept.filters, board.filters);
    }
}

#[tokio::test]
async fn protected_filters_and_cards_preclude_linking_but_allow_unlinking() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Sales", 0).await.id;
    let project = fixtures::project(pool, "sales", true).await.id;
    let protected = fixtures::project(pool, "restricted", true).await.id;
    let board = fixtures::dashboard_with_filters(pool, folder, pair(project).into()).await;
    fixtures::sql_widget(pool, board.id, protected, "SELECT 1").await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(protected)
        .execute(pool)
        .await
        .unwrap();
    let input = body(folder, &pair(protected));
    let sent = call(&state, Method::POST, BOARDS, &cookie, Some(input))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    let sent = put(&state, &cookie, board.id, body(folder, &board.filters)).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    let mut independent = pair(project);
    independent[1].depends_on = None;
    let sent = put(&state, &cookie, board.id, body(folder, &independent)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["filters"], json!(independent));
}

#[tokio::test]
async fn an_inactive_project_cannot_prove_a_link_even_for_an_admin() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Sales", 0).await.id;
    let inactive = fixtures::project(pool, "sales", false).await.id;
    let input = body(folder, &pair(inactive));
    let sent = call(&state, Method::POST, BOARDS, &cookie, Some(input))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({"code": "project_inactive"}));
    assert!(dashboards::list(pool, folder).await.unwrap().is_empty());
}

#[tokio::test]
async fn revoking_access_after_unlinking_prevents_delivery_of_the_saved_sql() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Sales", 0).await.id;
    let project = fixtures::project(pool, "sales", true).await.id;
    let board = fixtures::dashboard_with_filters(pool, folder, pair(project).into()).await;
    let mut independent = pair(project);
    independent[1].depends_on = None;
    let uri = format!("{BOARDS}/{}", board.id);
    let input = body(folder, &independent);
    let request = api_request(Method::PUT, &uri, Some(&cookie), Some(input));
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    sqlx::query("DELETE FROM sessions")
        .execute(pool)
        .await
        .unwrap();
    let mut stream = response.into_body().into_data_stream();
    assert!(stream.next().await.unwrap().is_err());
    let kept = dashboards::get(pool, board.id).await.unwrap();
    assert_eq!(kept.filters, independent);
}
