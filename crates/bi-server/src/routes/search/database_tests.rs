//! The databases of `GET /search/index`: who finds which, and what an answer
//! holds when one cannot be read. No database server is needed; the tables of
//! one that can be read are in `live_tests`.

use std::time::Duration;

use axum::http::{Method, StatusCode};
use bi_store::models::{Role, User};
use serde_json::{Value, json};
use sqlx::SqlitePool;

use super::tests::URI;
use crate::log_capture::Capture;
use crate::state::AppState;
use crate::test_support::{self, call, fixtures, roles, signed_in};

/// "sales" and "people" are on and their connection variables are not set,
/// so neither can be read; "old" is off.
struct Databases {
    sales: i64,
    people: i64,
    old: i64,
}

async fn seed(pool: &SqlitePool) -> Databases {
    Databases {
        sales: fixtures::project(pool, "sales", true).await.id,
        people: fixtures::project(pool, "people", true).await.id,
        old: fixtures::project(pool, "old", false).await.id,
    }
}

async fn viewer(state: &AppState) -> (User, String) {
    signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap()
}

async fn databases(state: &AppState, cookie: &str) -> Value {
    let sent = call(state, Method::GET, URI, cookie, None).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    sent.body["databases"].clone()
}

fn unread(id: i64, name: &str) -> Value {
    json!({ "id": id, "name": name, "tables": null, "tables_unavailable": true })
}

#[tokio::test]
async fn a_viewer_finds_only_the_databases_they_browse_and_that_are_on() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (me, cookie) = viewer(&state).await;
    let d = seed(&state.pool).await;
    let folder = fixtures::folder(&state.pool, "alpha", 0).await;
    // Seeing a folder gives no database.
    fixtures::grant_folder(&state.pool, me.id, folder.id).await;
    assert_eq!(databases(&state, &cookie).await, json!([]));

    fixtures::grant_database(&state.pool, me.id, d.sales).await;
    fixtures::grant_database(&state.pool, me.id, d.old).await;
    assert_eq!(
        databases(&state, &cookie).await,
        json!([unread(d.sales, "sales")])
    );
}

#[tokio::test]
async fn a_role_holder_finds_the_databases_their_role_browses() {
    let (_dir, state) = test_support::state().await.unwrap();
    let d = seed(&state.pool).await;
    let role = roles::role(&state.pool, "analysts", &[], &[d.people, d.old]).await;
    let (_holder, cookie) = roles::holder(&state.pool, "r@x.com", role).await;
    assert_eq!(
        databases(&state, &cookie).await,
        json!([unread(d.people, "people")])
    );
}

#[tokio::test]
async fn a_database_that_is_off_is_not_in_an_admins_index_either() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let d = seed(&state.pool).await;
    assert_eq!(
        databases(&state, &cookie).await,
        json!([unread(d.people, "people"), unread(d.sales, "sales")])
    );
}

#[tokio::test]
async fn a_database_that_cannot_be_read_costs_its_tables_and_nothing_else() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let d = seed(&state.pool).await;
    // A kind no engine reads, beside the two whose variable is not set.
    sqlx::query("UPDATE projects SET kind = 'sqlite' WHERE id = ?")
        .bind(d.people)
        .execute(&state.pool)
        .await
        .unwrap();
    let folder = fixtures::folder(&state.pool, "alpha", 0).await;
    fixtures::dashboard(&state.pool, folder.id, "Revenue").await;

    let (log, _guard) = Capture::start();
    let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body["databases"],
        json!([unread(d.people, "people"), unread(d.sales, "sales")])
    );
    assert_eq!(sent.body["dashboards"][0]["title"], json!("Revenue"));
    // The log says which database and why, never how it is reached.
    let log = log.text();
    assert!(log.contains("source_not_configured") && log.contains("source_kind_unsupported"));
    assert!(!log.contains("SALES_URL"), "{log}");
}

#[tokio::test]
async fn searching_writes_nothing_to_the_query_log() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    seed(&state.pool).await;
    databases(&state, &cookie).await;
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_database_is_read_only_in_one_of_the_query_slots() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    seed(&state.pool).await;
    let mut taken = Vec::new();
    for _ in 0..state.config.max_concurrent_queries {
        taken.push(state.limiter.acquire().await.unwrap());
    }
    let answer = databases(&state, &cookie);
    tokio::pin!(answer);
    let early = tokio::time::timeout(Duration::from_millis(100), &mut answer).await;
    assert!(early.is_err(), "answered while every slot was taken");

    drop(taken);
    let found = tokio::time::timeout(Duration::from_secs(5), answer).await;
    assert_eq!(found.unwrap().as_array().unwrap().len(), 2);
}
