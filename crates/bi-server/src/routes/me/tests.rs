use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::{favorites, recent_views, trash};
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, api_request, call, fixtures, send, signed_in};

const RECENT: &str = "/api/v1/me/recent";

fn favorite_uri(dashboard: i64) -> String {
    format!("/api/v1/me/favorites/{dashboard}")
}

async fn open(state: &AppState, cookie: &str, dashboard: i64) -> Sent {
    let uri = format!("/api/v1/dashboards/{dashboard}");
    call(state, Method::GET, &uri, cookie, None).await.unwrap()
}

async fn recent(state: &AppState, cookie: &str) -> Value {
    let sent = call(state, Method::GET, RECENT, cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    sent.body
}

/// `count` dashboards in folder "A" of project "alpha". Returns
/// (project, folder, dashboard ids).
async fn boards(state: &AppState, count: usize) -> (i64, i64, Vec<i64>) {
    let project = fixtures::folder(&state.pool, "alpha", 0).await;
    let folder = fixtures::subfolder(&state.pool, project.id, "A", 0).await;
    let mut ids = Vec::new();
    for n in 0..count {
        let title = format!("Board {n}");
        ids.push(fixtures::dashboard(&state.pool, folder.id, &title).await.id);
    }
    (project.id, folder.id, ids)
}

#[tokio::test]
async fn a_favorite_is_added_twice_without_error_and_removed_twice_too() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (_project, _folder, ids) = boards(&state, 1).await;
    let uri = favorite_uri(ids[0]);

    for _ in 0..2 {
        let sent = call(&state, Method::PUT, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
    }
    assert_eq!(favorites::ids(&state.pool, me.id).await.unwrap().len(), 1);
    for _ in 0..2 {
        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
    }
    assert!(favorites::ids(&state.pool, me.id).await.unwrap().is_empty());
}

#[tokio::test]
async fn only_a_dashboard_the_user_may_open_can_be_a_favorite() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_project, _folder, ids) = boards(&state, 1).await;

    let sent = call(&state, Method::PUT, &favorite_uri(ids[0]), &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(sent.body, json!({ "code": "forbidden" }));
    let sent = call(&state, Method::PUT, &favorite_uri(9999), &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert!(
        favorites::ids(&state.pool, viewer.id)
            .await
            .unwrap()
            .is_empty()
    );

    let sent = send(
        &state,
        api_request(Method::PUT, &favorite_uri(ids[0]), None, None),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn the_fifty_first_favorite_is_invalid_and_a_repeat_at_the_limit_is_not() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (_project, _folder, ids) = boards(&state, 51).await;
    for id in &ids[..50] {
        let sent = call(&state, Method::PUT, &favorite_uri(*id), &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
    }
    let sent = call(&state, Method::PUT, &favorite_uri(ids[50]), &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    let sent = call(&state, Method::PUT, &favorite_uri(ids[0]), &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn opening_dashboards_fills_the_recent_list_newest_first() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    assert_eq!(recent(&state, &cookie).await, json!([]));
    let (_project, folder, ids) = boards(&state, 2).await;

    for id in [ids[0], ids[1], ids[0]] {
        assert_eq!(open(&state, &cookie, id).await.status, StatusCode::OK);
        tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    }
    let list = recent(&state, &cookie).await;
    let list = list.as_array().unwrap();
    assert_eq!(list.len(), 2);
    assert_eq!(
        (list[0]["kind"].as_str(), &list[0]["id"], &list[0]["title"]),
        (Some("dashboard"), &json!(ids[0]), &json!("Board 0"))
    );
    // No database and no project: the place is read from the tree.
    assert_eq!(list[0]["folder_id"], json!(folder));
    assert!(list[0].get("project_id").is_none());
    assert_eq!(list[1]["id"], json!(ids[1]));
    assert!(list[0]["viewed_at"].as_str().unwrap().len() >= 19);
}

#[tokio::test]
async fn peeking_reads_the_dashboard_without_noting_it_and_other_values_are_refused() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (_project, _folder, ids) = boards(&state, 1).await;

    let uri = format!("/api/v1/dashboards/{}?peek=1", ids[0]);
    let peeked = call(&state, Method::GET, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(peeked.status, StatusCode::OK);
    assert_eq!(recent(&state, &cookie).await, json!([]));
    assert_eq!(peeked.body, open(&state, &cookie, ids[0]).await.body);
    assert_eq!(recent(&state, &cookie).await.as_array().unwrap().len(), 1);

    for bad in ["peek=0", "peek=yes", "peek=", "peek=1&x=1"] {
        let uri = format!("/api/v1/dashboards/{}?{bad}", ids[0]);
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{bad}");
    }
}

#[tokio::test]
async fn only_the_last_eight_openings_are_kept() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (_project, _folder, ids) = boards(&state, 10).await;
    for id in &ids {
        open(&state, &cookie, *id).await;
        tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    }
    let list = recent(&state, &cookie).await;
    let seen: Vec<_> = list
        .as_array()
        .unwrap()
        .iter()
        .map(|view| view["id"].as_i64().unwrap())
        .collect();
    let expected: Vec<_> = ids[2..].iter().rev().copied().collect();
    assert_eq!(seen, expected);
}

#[tokio::test]
async fn a_dashboard_the_user_cannot_open_is_not_recorded_and_one_lost_later_drops_out() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (project, folder, ids) = boards(&state, 3).await;
    let other = fixtures::subfolder(&state.pool, project, "B", 1).await;
    let hidden = fixtures::dashboard(&state.pool, other.id, "Hidden").await;
    fixtures::grant_folder(&state.pool, viewer.id, project).await;

    assert_eq!(
        open(&state, &cookie, hidden.id).await.status,
        StatusCode::OK
    );
    assert_eq!(recent(&state, &cookie).await.as_array().unwrap().len(), 1);
    // A viewer with one folder only: the other folder's dashboard is refused.
    let (limited, limited_cookie) = signed_in(&state.pool, "l@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(&state.pool, limited.id, folder).await;
    assert_eq!(
        open(&state, &limited_cookie, hidden.id).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(recent(&state, &limited_cookie).await, json!([]));

    // A row for a dashboard the user lost, or that is gone, is not listed.
    for target in [hidden.id, ids[0]] {
        recent_views::record(
            &state.pool,
            limited.id,
            recent_views::Kind::Dashboard,
            &target.to_string(),
        )
        .await
        .unwrap();
    }
    trash::trash_dashboard(&state.pool, ids[0]).await.unwrap();
    trash::purge(&state.pool, trash::Kind::Dashboard, ids[0])
        .await
        .unwrap();
    assert_eq!(recent(&state, &limited_cookie).await, json!([]));
}

#[tokio::test]
async fn a_table_is_listed_while_its_project_may_still_be_browsed() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let alpha = fixtures::project(&state.pool, "alpha", true).await;
    let beta = fixtures::project(&state.pool, "beta", true).await;
    fixtures::grant_database(&state.pool, viewer.id, alpha.id).await;
    for target in [
        format!("{}/orders", alpha.id),
        format!("{}/secrets", beta.id),
        "999/ghost".to_owned(),
        "not-a-target".to_owned(),
        format!("{}/with/slash", alpha.id),
    ] {
        recent_views::record(&state.pool, viewer.id, recent_views::Kind::Table, &target)
            .await
            .unwrap();
        tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    }
    let list = recent(&state, &cookie).await;
    let seen: Vec<_> = list
        .as_array()
        .unwrap()
        .iter()
        .map(|view| {
            (
                view["kind"].clone(),
                view["project_id"].clone(),
                view["table"].clone(),
            )
        })
        .collect();
    assert_eq!(
        seen,
        [
            (json!("table"), json!(alpha.id), json!("with/slash")),
            (json!("table"), json!(alpha.id), json!("orders")),
        ]
    );
}

#[tokio::test]
async fn a_failed_note_never_fails_the_request() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (_project, _folder, ids) = boards(&state, 1).await;
    sqlx::query("DROP TABLE recent_views")
        .execute(&state.pool)
        .await
        .unwrap();
    assert_eq!(open(&state, &cookie, ids[0]).await.status, StatusCode::OK);
}

async fn protected_board(state: &AppState, count: usize) -> (i64, String, Vec<i64>, i64, i64) {
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "viewer@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_, folder, ids) = boards(state, count).await;
    fixtures::grant_folder(pool, viewer.id, folder).await;
    let source = fixtures::project(pool, "protected", true).await;
    let filter = fixtures::values_filter("city", source.id, "SELECT 1");
    let hidden = fixtures::dashboard_with_filters(pool, folder, vec![filter])
        .await
        .id;
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(source.id)
        .execute(pool)
        .await
        .unwrap();
    (viewer.id, cookie, ids, hidden, source.id)
}

#[tokio::test]
async fn protected_favorites_do_not_consume_visible_slots() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie, ids, hidden, _) = protected_board(&state, 51).await;
    favorites::add(pool, user, hidden).await.unwrap();
    for id in &ids[..49] {
        favorites::add(pool, user, *id).await.unwrap();
    }
    for (id, status) in [
        (hidden, StatusCode::FORBIDDEN),
        (ids[49], StatusCode::NO_CONTENT),
        (ids[50], StatusCode::UNPROCESSABLE_ENTITY),
    ] {
        let sent = call(&state, Method::PUT, &favorite_uri(id), &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, status);
    }
}

#[tokio::test]
async fn protected_visits_neither_update_history_nor_consume_visible_slots() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie, ids, hidden, source) = protected_board(&state, 9).await;
    let kind = recent_views::Kind::Dashboard;
    super::note_view(&state, user, kind, &hidden.to_string()).await;
    super::note_view(
        &state,
        user,
        recent_views::Kind::Table,
        &format!("{source}/private"),
    )
    .await;
    assert!(recent_views::list(pool, user).await.unwrap().is_empty());

    // Simulate older history from a wider grant, with the hidden board newest.
    for id in &ids[..8] {
        recent_views::record(pool, user, kind, &id.to_string())
            .await
            .unwrap();
    }
    sqlx::query("INSERT INTO recent_views VALUES (?, 'dashboard', ?, '2099-01-01 00:00:00')")
        .bind(user)
        .bind(hidden.to_string())
        .execute(pool)
        .await
        .unwrap();
    let list = recent(&state, &cookie).await;
    let rows = list.as_array().unwrap();
    assert_eq!(rows.len(), 8);
    assert!(rows.iter().all(|row| row["id"] != hidden));
    super::note_view(&state, user, kind, &ids[8].to_string()).await;
    let stored = recent_views::list(pool, user).await.unwrap();
    assert_eq!(stored.len(), 8);
    assert!(stored.iter().all(|row| row.target != hidden.to_string()));
    assert!(stored.iter().any(|row| row.target == ids[8].to_string()));
}

#[tokio::test]
async fn eligible_admin_can_favorite_and_revisit_a_protected_dashboard() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, _, _, id, _) = protected_board(&state, 0).await;
    let (admin, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let sent = call(&state, Method::PUT, &favorite_uri(id), &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    super::note_view(
        &state,
        admin.id,
        recent_views::Kind::Dashboard,
        &id.to_string(),
    )
    .await;
    assert_eq!(recent(&state, &cookie).await[0]["id"], id);
}
