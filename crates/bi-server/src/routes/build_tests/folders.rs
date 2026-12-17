//! Folders under the ones a role builds in are its to make, name, order, move
//! and delete. The granted folder itself is named, moved and deleted by
//! whoever builds in the folder above it, and a project by the admin alone.

use axum::http::{Method, StatusCode};
use bi_store::repos::{folders, widgets};
use serde_json::{Value, json};

use super::*;
use crate::test_support::locks::{alert_on, public_link, schedule_on};
use crate::test_support::roles;

const FOLDERS: &str = "/api/v1/admin/folders";

fn folder_uri(id: i64) -> String {
    format!("{FOLDERS}/{id}")
}

fn fields(parent: Option<i64>, name: &str) -> Value {
    json!({ "parent_id": parent, "name": name, "sort_order": 0 })
}

async fn tree_shape(world: &World) -> Vec<(i64, Option<i64>, String, i64)> {
    folders::list(&world.state.pool)
        .await
        .unwrap()
        .into_iter()
        .map(|f| (f.id, f.parent_id, f.name, f.sort_order))
        .collect()
}

async fn assert_refused(world: &World, method: Method, uri: &str, body: Option<Value>, code: &str) {
    let sent = world.builds(method.clone(), uri, body.clone()).await;
    assert_eq!(
        sent.status,
        StatusCode::FORBIDDEN,
        "{method} {uri} {body:?}"
    );
    assert_eq!(
        sent.body,
        json!({ "code": code }),
        "{method} {uri} {body:?}"
    );
}

#[tokio::test]
async fn folders_are_listed_and_changed_by_a_build_grant_alone() {
    let world = world().await;
    let before = tree_shape(&world).await;
    for cookie in [&world.viewer, &world.reader] {
        for (method, uri, body) in [
            (Method::GET, FOLDERS.to_owned(), None),
            (
                Method::POST,
                FOLDERS.to_owned(),
                Some(fields(Some(world.sales_folder), "New")),
            ),
            (
                Method::PUT,
                folder_uri(world.shops),
                Some(fields(Some(world.sales_folder), "Renamed")),
            ),
            (Method::DELETE, folder_uri(world.shops), None),
        ] {
            let sent = world.send(cookie, method.clone(), &uri, body).await;
            assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri}");
            assert_eq!(sent.body, json!({ "code": "forbidden" }), "{method} {uri}");
        }
    }
    assert_eq!(tree_shape(&world).await, before);
}

#[tokio::test]
async fn a_builder_makes_renames_moves_and_deletes_folders_under_theirs() {
    let world = world().await;
    let mut made = Vec::new();
    for parent in [world.sales_folder, world.shops] {
        let sent = world
            .builds(Method::POST, FOLDERS, Some(fields(Some(parent), "New")))
            .await;
        assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
        made.push(sent.body["id"].as_i64().unwrap());
    }
    let (first, second) = (made[0], made[1]);
    let renamed = json!({ "parent_id": world.shops, "name": "Moved", "sort_order": 7 });
    let sent = world
        .builds(Method::PUT, &folder_uri(first), Some(renamed))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(
        sent.body,
        json!({ "id": first, "parent_id": world.shops, "name": "Moved", "sort_order": 7 })
    );
    for id in [first, second] {
        let sent = world.builds(Method::DELETE, &folder_uri(id), None).await;
        assert_eq!(sent.status, StatusCode::NO_CONTENT, "{sent:?}");
    }
    // "Shops" holds a dashboard.
    let sent = world
        .builds(Method::DELETE, &folder_uri(world.shops), None)
        .await;
    assert_eq!(sent.body, json!({ "code": "not_empty" }));
    // A bad body is judged once the folder is found to be theirs.
    let sent = world
        .builds(Method::POST, FOLDERS, Some(fields(Some(world.shops), " ")))
        .await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
}

#[tokio::test]
async fn the_granted_folder_the_folders_beside_it_and_projects_are_not_theirs() {
    let world = world().await;
    let (root, sales, shops, people) = (world.root, world.sales_folder, world.shops, world.people);
    let before = tree_shape(&world).await;
    for (method, uri, body) in [
        // A project, and a folder beside or above the granted one.
        (Method::POST, FOLDERS.to_owned(), Some(fields(None, "New"))),
        (
            Method::POST,
            FOLDERS.to_owned(),
            Some(fields(Some(root), "New")),
        ),
        (
            Method::POST,
            FOLDERS.to_owned(),
            Some(fields(Some(people), "New")),
        ),
        (
            Method::POST,
            FOLDERS.to_owned(),
            Some(fields(Some(999), "New")),
        ),
        // The granted folder itself.
        (
            Method::PUT,
            folder_uri(sales),
            Some(fields(Some(root), "Renamed")),
        ),
        (
            Method::PUT,
            folder_uri(sales),
            Some(fields(Some(shops), "Sales")),
        ),
        (Method::DELETE, folder_uri(sales), None),
        (Method::PUT, folder_uri(root), Some(fields(None, "Renamed"))),
        (Method::DELETE, folder_uri(root), None),
        (
            Method::PUT,
            folder_uri(people),
            Some(fields(Some(sales), "People")),
        ),
        // Out of what they build in.
        (
            Method::PUT,
            folder_uri(shops),
            Some(fields(Some(people), "Shops")),
        ),
        (
            Method::PUT,
            folder_uri(shops),
            Some(fields(Some(root), "Shops")),
        ),
        (Method::PUT, folder_uri(shops), Some(fields(None, "Shops"))),
    ] {
        assert_refused(&world, method, &uri, body, "forbidden").await;
    }
    assert_eq!(tree_shape(&world).await, before);
    for (method, body) in [
        (Method::PUT, Some(fields(Some(sales), "x"))),
        (Method::DELETE, None),
    ] {
        let sent = world.builds(method, &folder_uri(999), body).await;
        assert_eq!(sent.body, json!({ "code": "not_found" }));
    }
}

/// What a builder lists is their tree: what they see, and the way to it.
#[tokio::test]
async fn a_builder_lists_the_folders_of_their_tree() {
    let world = world().await;
    let role = roles::role(
        &world.state.pool,
        "Shopkeepers",
        &[(world.shops, true)],
        &[],
    )
    .await;
    let (_, cookie) = roles::holder(&world.state.pool, "s@x.com", role).await;
    let listed = async |cookie: &str| -> Vec<i64> {
        let sent = world.send(cookie, Method::GET, FOLDERS, None).await;
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        let folders = sent.body.as_array().unwrap();
        let mut ids: Vec<i64> = folders.iter().map(|f| f["id"].as_i64().unwrap()).collect();
        ids.sort_unstable();
        ids
    };
    assert_eq!(
        listed(&cookie).await,
        [world.root, world.sales_folder, world.shops]
    );
    let all = [world.root, world.sales_folder, world.shops, world.people];
    assert_eq!(listed(&world.builder).await, all);
    assert_eq!(listed(&world.admin).await, all);
}

/// What is set on a dashboard deep in the folder that is moved.
#[derive(Debug, Clone, Copy)]
enum Standing {
    PublicLink,
    Alert,
    Schedule,
    SqlCard,
    RowsSource,
}

/// A folder of "Sales" holding "Inner", whose dashboard has `standing`, and
/// another folder of "Sales" to move it to. Returns (moved, target).
async fn nest(world: &World, standing: Option<Standing>) -> (i64, i64) {
    let pool = &world.state.pool;
    let moved = fixtures::subfolder(pool, world.sales_folder, "Moved", 1)
        .await
        .id;
    let target = fixtures::subfolder(pool, world.sales_folder, "Target", 2)
        .await
        .id;
    let inner = fixtures::subfolder(pool, moved, "Inner", 0).await.id;
    let board = fixtures::dashboard(pool, inner, "Deep").await.id;
    let card = world.plain_card(board, world.sales).await.id;
    match standing {
        None => {}
        Some(Standing::PublicLink) => public_link(pool, board, world.admin_id).await,
        Some(Standing::Alert) => alert_on(pool, card, world.admin_id).await,
        Some(Standing::Schedule) => schedule_on(pool, board, world.admin_id).await,
        Some(Standing::SqlCard) => {
            world.sql_card(board).await;
        }
        Some(Standing::RowsSource) => {
            world.question_card(board, world.hr, question()).await;
        }
    }
    assert!(widgets::get(pool, card).await.is_ok());
    (moved, target)
}

#[tokio::test]
async fn a_folder_holding_a_dashboard_that_does_not_move_stays() {
    for standing in [
        Standing::PublicLink,
        Standing::Alert,
        Standing::Schedule,
        Standing::SqlCard,
        Standing::RowsSource,
    ] {
        let world = world().await;
        let (moved, target) = nest(&world, Some(standing)).await;
        let uri = folder_uri(moved);
        let move_it = fields(Some(target), "Moved");
        let sent = world.builds(Method::PUT, &uri, Some(move_it.clone())).await;
        assert_eq!(
            sent.body,
            json!({ "code": "edit_locked" }),
            "{standing:?}: {sent:?}"
        );
        // Named and ordered where it is, and moved by the admin.
        let named = fields(Some(world.sales_folder), "Still here");
        let sent = world.builds(Method::PUT, &uri, Some(named)).await;
        assert_eq!(sent.status, StatusCode::OK, "{standing:?}: {sent:?}");
        let sent = world
            .send(&world.admin, Method::PUT, &uri, Some(move_it))
            .await;
        assert_eq!(sent.status, StatusCode::OK, "{standing:?}: {sent:?}");
    }
}

#[tokio::test]
async fn a_folder_with_nothing_to_hold_it_moves() {
    let world = world().await;
    let (moved, target) = nest(&world, None).await;
    let uri = folder_uri(moved);
    let sent = world
        .builds(Method::PUT, &uri, Some(fields(Some(target), "Moved")))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");

    // SQL of a database they use holds nothing.
    let world = super::world().await;
    let (moved, target) = nest(&world, Some(Standing::SqlCard)).await;
    world.browses_hr().await;
    let uri = folder_uri(moved);
    let sent = world
        .builds(Method::PUT, &uri, Some(fields(Some(target), "Moved")))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
}

#[tokio::test]
async fn changing_a_parent_checks_nested_content_and_external_placements() {
    for case in ["dashboard", "question", "placement", "trash"] {
        let w = world().await;
        let pool = &w.state.pool;
        let inner = fixtures::subfolder(pool, w.shops, "Inner", 0).await.id;
        match case {
            "question" => {
                let mut body = questions::question_body(inner, w.hr, QUESTION_SQL);
                body["builder"] = question();
                questions::made(&w, body).await;
            }
            "placement" => {
                let body = questions::question_body(inner, w.sales, "SELECT 1");
                let id = questions::made(&w, body).await;
                questions::placed(&w, w.on_shops, id).await;
                questions::placed(&w, w.on_sales, id).await;
                w.queried_filter(w.on_sales).await;
            }
            _ => {
                let board = fixtures::dashboard(pool, inner, "Deep").await.id;
                w.plain_card(board, w.sales).await;
                w.plain_card(board, w.hr).await;
                if case == "trash" {
                    bi_store::repos::trash::trash_dashboard(pool, board)
                        .await
                        .unwrap();
                }
            }
        }
        field_access::protect(&w, w.hr).await;
        let target = fixtures::subfolder(pool, w.sales_folder, "Target", 1)
            .await
            .id;
        let before = tree_shape(&w).await;
        let body = fields(Some(target), "Moved");
        assert_refused(
            &w,
            Method::PUT,
            &folder_uri(w.shops),
            Some(body),
            "forbidden",
        )
        .await;
        assert_eq!(tree_shape(&w).await, before, "{case}");
    }
}
