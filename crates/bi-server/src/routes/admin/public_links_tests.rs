//! The admin side of public links: who may make and cancel them, what a link
//! must hold, the limits, and where the token appears.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::public_links;
use serde_json::{Value, json};

use crate::auth::stored_id;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

/// A dashboard with a `city` filter that allows two cities, and a card, in
/// folder "Sales" of project "alpha". Returns the dashboard id.
async fn board(state: &AppState) -> i64 {
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let root = fixtures::folder(&state.pool, "Retail", 0).await;
    let folder = fixtures::subfolder(&state.pool, root.id, "Sales", 0).await;
    let mut city = fixtures::text_filter("city");
    city.allowed_values = vec!["Riyadh".to_owned(), "Jeddah".to_owned()];
    let dashboard = fixtures::dashboard_with_filters(&state.pool, folder.id, vec![city]).await;
    fixtures::sql_widget(&state.pool, dashboard.id, project.id, "SELECT 1").await;
    dashboard.id
}

async fn admin(state: &AppState) -> String {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    cookie
}

async fn create(state: &AppState, cookie: &str, dashboard: i64, filters: Value) -> Sent {
    let uri = format!("/api/v1/admin/dashboards/{dashboard}/public-links");
    let body = json!({ "filters": filters });
    call(state, Method::POST, &uri, cookie, Some(body))
        .await
        .unwrap()
}

async fn list(state: &AppState, cookie: &str, query: &str) -> Sent {
    let uri = format!("/api/v1/admin/public-links{query}");
    call(state, Method::GET, &uri, cookie, None).await.unwrap()
}

#[tokio::test]
async fn the_token_is_in_the_reply_that_creates_the_link_and_nowhere_else() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let dashboard = board(&state).await;

    let sent = create(&state, &cookie, dashboard, json!({ "city": ["Riyadh"] })).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    let token = sent.body["token"].as_str().unwrap().to_owned();
    assert_eq!(token.len(), 64);
    assert!(
        token
            .bytes()
            .all(|c| matches!(c, b'0'..=b'9' | b'a'..=b'f'))
    );
    assert_eq!(sent.body["filters"], json!({ "city": ["Riyadh"] }));
    assert_eq!(sent.body["dashboard_title"], json!("Filtered"));
    assert_eq!(
        (
            sent.body["folder_name"].as_str(),
            sent.body["project_name"].as_str()
        ),
        (Some("Sales"), Some("Retail"))
    );
    assert_eq!(sent.body["last_opened_at"], Value::Null);

    for query in ["", "?dashboard_id=1"] {
        let listed = list(&state, &cookie, query).await;
        assert_eq!(listed.status, StatusCode::OK);
        let text = listed.body.to_string();
        assert!(!text.contains(&token), "{text}");
        assert!(!text.contains(&stored_id(&token)), "{text}");
        assert_eq!(listed.body[0]["id"], sent.body["id"]);
        assert!(listed.body[0].get("token").is_none());
    }
    let stored = public_links::find_by_hash(&state.pool, &stored_id(&token))
        .await
        .unwrap();
    assert!(stored.is_some());
    assert_ne!(stored.unwrap().token_hash, token);
}

#[tokio::test]
async fn a_viewer_makes_and_cancels_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let admin = admin(&state).await;
    let dashboard = board(&state).await;
    let made = create(&state, &admin, dashboard, json!({})).await;
    let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let sent = create(&state, &cookie, dashboard, json!({})).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(
        list(&state, &cookie, "").await.status,
        StatusCode::FORBIDDEN
    );
    let uri = format!("/api/v1/admin/public-links/{}", made.body["id"]);
    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    assert_eq!(
        list(&state, &admin, "")
            .await
            .body
            .as_array()
            .unwrap()
            .len(),
        1
    );
}

#[tokio::test]
async fn filters_follow_the_rules_of_a_run() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let dashboard = board(&state).await;
    for filters in [
        json!({ "country": ["SA"] }),
        json!({ "city": ["Dammam"] }),
        json!({ "city": "Riyadh" }),
        json!(["Riyadh"]),
    ] {
        let sent = create(&state, &cookie, dashboard, filters.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{filters}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
    let uri = format!("/api/v1/admin/dashboards/{dashboard}/public-links");
    let extra = json!({ "filters": {}, "token": "x" });
    let sent = call(&state, Method::POST, &uri, &cookie, Some(extra))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(
        list(&state, &cookie, "")
            .await
            .body
            .as_array()
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn a_dashboard_without_a_query_card_or_a_missing_one_has_no_link() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let empty = fixtures::dashboard(&state.pool, folder.id, "Empty").await;
    let sent = create(&state, &cookie, empty.id, json!({})).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));

    let sent = create(&state, &cookie, 999, json!({})).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({ "code": "not_found" }));
}

#[tokio::test]
async fn the_twenty_first_link_of_a_dashboard_is_a_conflict() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let dashboard = board(&state).await;
    for n in 0..20 {
        let sent = create(&state, &cookie, dashboard, json!({})).await;
        assert_eq!(sent.status, StatusCode::CREATED, "link {n}");
    }
    let sent = create(&state, &cookie, dashboard, json!({})).await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "public_link_limit" }));
}

#[tokio::test]
async fn cancelling_a_link_deletes_it_and_a_missing_one_is_not_found() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let dashboard = board(&state).await;
    let made = create(&state, &cookie, dashboard, json!({})).await;
    let uri = format!("/api/v1/admin/public-links/{}", made.body["id"]);
    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({ "code": "not_found" }));
    assert!(
        list(&state, &cookie, "")
            .await
            .body
            .as_array()
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn disabling_the_maker_leaves_the_link_working() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (maker, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let dashboard = board(&state).await;
    let made = create(&state, &cookie, dashboard, json!({})).await;
    let token = made.body["token"].as_str().unwrap();
    sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
        .bind(maker.id)
        .execute(&state.pool)
        .await
        .unwrap();
    let uri = format!("/api/v1/public/{token}");
    let request = test_support::api_request(Method::GET, &uri, None, None);
    let sent = test_support::send(&state, request).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
}

#[tokio::test]
async fn a_protected_filter_hides_links_and_blocks_creation_before_validation() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let pool = &state.pool;
    let source = fixtures::project(pool, "cards", true).await;
    let other = fixtures::project(pool, "values", true).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    let filter = fixtures::values_filter("city", other.id, "SELECT 1");
    let dashboard = fixtures::dashboard_with_filters(pool, folder.id, vec![filter])
        .await
        .id;
    fixtures::sql_widget(pool, dashboard, source.id, "SELECT 1").await;
    let made = create(&state, &cookie, dashboard, json!({})).await;
    assert_eq!(made.status, StatusCode::CREATED);
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other.id)
        .execute(pool)
        .await
        .unwrap();

    for filters in [json!({}), json!({"unknown": ["x"]})] {
        let sent = create(&state, &cookie, dashboard, filters).await;
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
        assert_eq!(sent.body, json!({"code":"not_found"}));
    }
    let all = list(&state, &cookie, "").await;
    assert_eq!(all.body, json!([]));
    let scoped = list(&state, &cookie, &format!("?dashboard_id={dashboard}")).await;
    assert_eq!(scoped.status, StatusCode::NOT_FOUND);
    assert_eq!(scoped.body, json!({"code":"not_found"}));
    let uri = format!("/api/v1/admin/public-links/{}", made.body["id"]);
    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({"code":"not_found"}));
}

mod authorization;
