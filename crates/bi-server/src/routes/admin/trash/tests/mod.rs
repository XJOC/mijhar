//! The trash (plan 2.37). `gone` walks every route of a dashboard that is
//! moved there and brought back; here are the list, who may restore and delete
//! for good, and what a saved question does.

mod board;
mod gone;
mod holds;
mod questions;

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::trash::{self, Kind};
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, locks, roles, signed_in};

const URI: &str = "/api/v1/admin/trash";

fn forbidden() -> Value {
    json!({ "code": "forbidden" })
}

fn not_found() -> Value {
    json!({ "code": "not_found" })
}

fn locked() -> Value {
    json!({ "code": "edit_locked" })
}

async fn send(state: &AppState, method: Method, uri: &str, cookie: &str) -> Sent {
    call(state, method, uri, cookie, None).await.unwrap()
}

fn restore_uri(kind: &str, id: i64) -> String {
    format!("{URI}/{kind}/{id}/restore")
}

fn purge_uri(kind: &str, id: i64) -> String {
    format!("{URI}/{kind}/{id}")
}

/// The titles in the answer to `GET /admin/trash`, in its order.
async fn listed(state: &AppState, cookie: &str) -> Vec<String> {
    let sent = send(state, Method::GET, URI, cookie).await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    let items = sent.body["items"].as_array().unwrap();
    items
        .iter()
        .map(|item| item["title"].as_str().unwrap().to_owned())
        .collect()
}

/// Folders "Mine" and "Theirs" of one project each, an admin, and a builder of
/// "Mine" alone.
struct World {
    _dir: tempfile::TempDir,
    state: AppState,
    admin: i64,
    admin_cookie: String,
    builder: String,
    mine: i64,
    theirs: i64,
    database: i64,
}

async fn world() -> World {
    let (dir, state) = test_support::state().await.unwrap();
    let (admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let database = fixtures::project(&state.pool, "sales", true).await.id;
    let mine = fixtures::folder(&state.pool, "Mine", 0).await.id;
    let theirs = fixtures::folder(&state.pool, "Theirs", 1).await.id;
    let role = roles::role(&state.pool, "Builders", &[(mine, true)], &[database]).await;
    let (_user, builder) = roles::holder(&state.pool, "b@x.com", role).await;
    World {
        _dir: dir,
        state,
        admin: admin.id,
        admin_cookie,
        builder,
        mine,
        theirs,
        database,
    }
}

impl World {
    /// A dashboard in `folder` with one card.
    async fn board(&self, folder: i64, title: &str) -> (i64, i64) {
        let pool = &self.state.pool;
        let dashboard = fixtures::dashboard(pool, folder, title).await.id;
        let card = fixtures::widget(pool, dashboard, self.database, "n", 0).await;
        (dashboard, card.id)
    }

    async fn trash(&self, dashboard: i64) {
        trash::trash_dashboard(&self.state.pool, dashboard)
            .await
            .unwrap();
    }
}

#[tokio::test]
async fn the_list_holds_the_folders_a_builder_builds_in_the_newest_first() {
    let w = world().await;
    let (first, _) = w.board(w.mine, "first").await;
    let (second, _) = w.board(w.mine, "second").await;
    let (other, _) = w.board(w.theirs, "other").await;
    for id in [first, second, other] {
        w.trash(id).await;
    }
    sqlx::query("UPDATE dashboards_all SET trashed_at = '2026-12-01 08:00:00' WHERE id = ?")
        .bind(first)
        .execute(&w.state.pool)
        .await
        .unwrap();

    let sent = send(&w.state, Method::GET, URI, &w.builder).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["truncated"], json!(false));
    assert_eq!(
        sent.body["items"][1],
        json!({
            "kind": "dashboard", "id": first, "folder_id": w.mine, "title": "first",
            "trashed_at": "2026-12-01 08:00:00", "delete_lock": null,
        })
    );
    assert_eq!(listed(&w.state, &w.builder).await, ["second", "first"]);
    let all = listed(&w.state, &w.admin_cookie).await;
    assert_eq!(all.len(), 3);
    assert_eq!(all[2], "first");
}

#[tokio::test]
async fn the_list_stops_at_500_and_says_so() {
    let w = world().await;
    sqlx::query(
        "INSERT INTO dashboards_all (folder_id, title, trashed_at) \
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500) \
         SELECT ?, 'd' || i, datetime('now') FROM n",
    )
    .bind(w.mine)
    .execute(&w.state.pool)
    .await
    .unwrap();
    let read = async || {
        let request = test_support::api_request(Method::GET, URI, Some(&w.admin_cookie), None);
        let response = tower::ServiceExt::oneshot(crate::routes::router(w.state.clone()), request)
            .await
            .unwrap();
        // Past the size `send` reads.
        let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap();
        let body: Value = serde_json::from_slice(&bytes).unwrap();
        (
            body["items"].as_array().unwrap().len(),
            body["truncated"].clone(),
        )
    };
    assert_eq!(read().await, (500, json!(false)));
    let (one_more, _) = w.board(w.mine, "one more").await;
    w.trash(one_more).await;
    assert_eq!(read().await, (500, json!(true)));
}

#[tokio::test]
async fn restoring_and_deleting_take_building_in_the_folder_of_what_is_in_the_trash() {
    let w = world().await;
    let (mine, _) = w.board(w.mine, "mine").await;
    let (theirs, _) = w.board(w.theirs, "theirs").await;
    let (live, _) = w.board(w.mine, "live").await;
    w.trash(mine).await;
    w.trash(theirs).await;
    let state = &w.state;

    for (method, uri) in [
        (Method::POST, restore_uri("dashboard", theirs)),
        (Method::DELETE, purge_uri("dashboard", theirs)),
    ] {
        let sent = send(state, method.clone(), &uri, &w.builder).await;
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::FORBIDDEN, forbidden()),
            "{method} {uri}"
        );
    }
    not_in_the_trash(
        &w,
        &[("dashboard", live), ("dashboard", 999), ("question", mine)],
    )
    .await;
    for uri in [
        restore_uri("folder", mine),
        format!("{URI}/dashboard/x/restore"),
    ] {
        let sent = send(state, Method::POST, &uri, &w.builder).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{uri}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{uri}");
    }
    restores_and_deletes(&w, mine).await;
    assert_eq!(listed(state, &w.admin_cookie).await, ["theirs"]);
}

/// The builder brings their trashed dashboard back, and once it is there again
/// deletes it for good.
async fn restores_and_deletes(w: &World, dashboard: i64) {
    let restore = restore_uri("dashboard", dashboard);
    let back = send(&w.state, Method::POST, &restore, &w.builder).await;
    assert_eq!(
        (back.status, back.body),
        (StatusCode::NO_CONTENT, Value::Null)
    );
    let page = format!("/api/v1/dashboards/{dashboard}");
    let sent = send(&w.state, Method::GET, &page, &w.builder).await;
    assert_eq!(sent.status, StatusCode::OK);
    w.trash(dashboard).await;
    let purge = purge_uri("dashboard", dashboard);
    let gone = send(&w.state, Method::DELETE, &purge, &w.builder).await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT);
}

/// Not in the trash, missing, and of the other kind are all `404`.
async fn not_in_the_trash(w: &World, items: &[(&str, i64)]) {
    for &(kind, id) in items {
        for (method, uri) in [
            (Method::POST, restore_uri(kind, id)),
            (Method::DELETE, purge_uri(kind, id)),
        ] {
            let sent = send(&w.state, method.clone(), &uri, &w.admin_cookie).await;
            assert_eq!(
                (sent.status, sent.body),
                (StatusCode::NOT_FOUND, not_found()),
                "{method} {uri}"
            );
        }
    }
}

/// A link, an alert or a report set before the move holds a builder out of
/// restoring and of deleting for good, and holds no admin.
#[tokio::test]
async fn a_delete_lock_holds_the_restore_and_the_delete_of_a_builder() {
    let w = world().await;
    let pool = &w.state.pool;
    let (linked, _) = w.board(w.mine, "linked").await;
    let (watched, card) = w.board(w.mine, "watched").await;
    let (sent_out, _) = w.board(w.mine, "sent").await;
    locks::public_link(pool, linked, w.admin).await;
    locks::alert_on(pool, card, w.admin).await;
    locks::schedule_on(pool, sent_out, w.admin).await;
    for id in [linked, watched, sent_out] {
        w.trash(id).await;
    }

    let held = [
        (linked, "public_link"),
        (watched, "alerts"),
        (sent_out, "schedules"),
    ];
    let builders = send(&w.state, Method::GET, URI, &w.builder).await;
    let admins = send(&w.state, Method::GET, URI, &w.admin_cookie).await;
    let lock_of = |body: &Value, id: i64| {
        let items = body["items"].as_array().unwrap();
        let item = items.iter().find(|item| item["id"] == id).unwrap();
        item["delete_lock"].clone()
    };
    for (id, lock) in held {
        assert_eq!(lock_of(&builders.body, id), json!(lock));
        assert_eq!(lock_of(&admins.body, id), Value::Null);
        for (method, uri) in [
            (Method::POST, restore_uri("dashboard", id)),
            (Method::DELETE, purge_uri("dashboard", id)),
        ] {
            let refused = send(&w.state, method.clone(), &uri, &w.builder).await;
            assert_eq!(
                (refused.status, refused.body),
                (StatusCode::FORBIDDEN, locked()),
                "{method} {uri}"
            );
        }
    }
    assert_eq!(listed(&w.state, &w.builder).await.len(), 3);

    for (id, uri) in [
        (linked, restore_uri("dashboard", linked)),
        (watched, restore_uri("dashboard", watched)),
        (sent_out, purge_uri("dashboard", sent_out)),
    ] {
        let method = if id == sent_out {
            Method::DELETE
        } else {
            Method::POST
        };
        let done = send(&w.state, method, &uri, &w.admin_cookie).await;
        assert_eq!(done.status, StatusCode::NO_CONTENT, "{uri}");
    }
    assert!(
        trash::folder_of(pool, Kind::Dashboard, linked)
            .await
            .is_err()
    );
    assert!(listed(&w.state, &w.admin_cookie).await.is_empty());
}

#[tokio::test]
async fn who_builds_nowhere_has_no_trash() {
    let w = world().await;
    let (mine, _) = w.board(w.mine, "mine").await;
    w.trash(mine).await;
    let role = roles::role(&w.state.pool, "Readers", &[(w.mine, false)], &[]).await;
    let (_user, reader) = roles::holder(&w.state.pool, "r@x.com", role).await;
    for (method, uri) in [
        (Method::GET, URI.to_owned()),
        (Method::POST, restore_uri("dashboard", mine)),
        (Method::DELETE, purge_uri("dashboard", mine)),
    ] {
        let sent = send(&w.state, method.clone(), &uri, &reader).await;
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::FORBIDDEN, forbidden()),
            "{method} {uri}"
        );
    }
    assert_eq!(listed(&w.state, &w.admin_cookie).await, ["mine"]);
}
