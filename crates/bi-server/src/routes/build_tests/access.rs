//! Who the build routes answer at all, and where.

use axum::http::{Method, StatusCode};
use bi_store::repos::{dashboards, tabs, widgets};
use serde_json::{Value, json};

use super::*;
use crate::test_support::roles;

/// Every build route with a body that would pass, aimed at a dashboard and its
/// tab and card.
fn build_requests(
    world: &World,
    folder: i64,
    dashboard: i64,
    tab: i64,
    card: i64,
) -> Vec<(Method, String, Option<Value>)> {
    let board = board_uri(dashboard);
    let one_tab = format!("/api/v1/admin/tabs/{tab}");
    let mut moved = card_body(world.sales, question());
    moved["tab_id"] = json!(tab);
    let mut new = new_card(dashboard, world.sales, question());
    new["tab_id"] = json!(tab);
    vec![
        (
            Method::POST,
            BOARDS.to_owned(),
            Some(board_body(folder, json!([]))),
        ),
        (
            Method::PUT,
            board.clone(),
            Some(board_body(folder, json!([]))),
        ),
        (Method::DELETE, board.clone(), None),
        (
            Method::POST,
            format!("{board}/tabs"),
            Some(json!({ "name": "Three" })),
        ),
        (
            Method::PUT,
            one_tab.clone(),
            Some(json!({ "name": "x", "position": 0 })),
        ),
        (Method::DELETE, one_tab, None),
        // While the tab holds `card` alone.
        (
            Method::PUT,
            arrangement_uri(dashboard),
            Some(places(tab, card)),
        ),
        (Method::POST, WIDGETS.to_owned(), Some(new)),
        (Method::PUT, widget_uri(card), Some(moved)),
        (Method::DELETE, widget_uri(card), None),
    ]
}

/// A dashboard with two tabs and a builder card in the first. Returns
/// `(tab, card)`.
async fn furnished(world: &World, dashboard: i64) -> (i64, i64) {
    let card = world
        .question_card(dashboard, world.sales, question())
        .await;
    tabs::add(&world.state.pool, dashboard, "Two", Some("One"))
        .await
        .unwrap();
    let first = tabs::list(&world.state.pool, dashboard).await.unwrap()[0].id;
    (first, card.id)
}

/// What a refused request must leave as it was.
async fn snapshot(world: &World, dashboard: i64) -> String {
    let pool = &world.state.pool;
    let board = dashboards::get(pool, dashboard).await.unwrap();
    let cards = widgets::list_with_builder(pool, dashboard).await.unwrap();
    let tabs = tabs::list(pool, dashboard).await.unwrap();
    format!("{board:?}{cards:?}{tabs:?}")
}

async fn assert_forbidden(
    world: &World,
    cookie: &str,
    requests: Vec<(Method, String, Option<Value>)>,
) {
    for (method, uri, body) in requests {
        let sent = world.send(cookie, method.clone(), &uri, body).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri}");
        assert_eq!(sent.body, json!({ "code": "forbidden" }), "{method} {uri}");
    }
}

#[tokio::test]
async fn without_a_build_grant_every_build_route_is_forbidden() {
    let world = world().await;
    let (tab, card) = furnished(&world, world.on_sales).await;
    let before = snapshot(&world, world.on_sales).await;
    let mut requests = build_requests(&world, world.sales_folder, world.on_sales, tab, card);
    requests.push((
        Method::POST,
        preview_uri(world.sales),
        Some(preview_body(question())),
    ));
    // The refusal comes before the body is read.
    let empty: Vec<_> = requests
        .iter()
        .map(|(method, uri, _)| (method.clone(), uri.clone(), None))
        .collect();
    // Using the database builds nothing either.
    let grants = [(world.root, false)];
    let role = roles::role(&world.state.pool, "Analysts", &grants, &[world.sales]).await;
    let (_, analyst) = roles::holder(&world.state.pool, "n@x.com", role).await;
    for cookie in [&world.viewer, &world.reader, &analyst] {
        assert_forbidden(&world, cookie, requests.clone()).await;
        assert_forbidden(&world, cookie, empty.clone()).await;
    }
    assert_eq!(snapshot(&world, world.on_sales).await, before);
    assert!(fixtures::query_logs(&world.state.pool).await.is_empty());
}

#[tokio::test]
async fn building_stops_at_the_folder_beside_and_the_folder_above() {
    let world = world().await;
    for (folder, dashboard) in [(world.people, world.on_people), (world.root, world.on_root)] {
        let (tab, card) = furnished(&world, dashboard).await;
        let before = snapshot(&world, dashboard).await;
        let requests = build_requests(&world, folder, dashboard, tab, card);
        assert_forbidden(&world, &world.builder, requests).await;
        assert_eq!(snapshot(&world, dashboard).await, before, "folder {folder}");
        assert_eq!(
            dashboards::list(&world.state.pool, folder)
                .await
                .unwrap()
                .len(),
            1
        );
    }
}

#[tokio::test]
async fn building_reaches_the_folder_and_what_is_under_it() {
    let world = world().await;
    for (folder, dashboard) in [
        (world.sales_folder, world.on_sales),
        (world.shops, world.on_shops),
    ] {
        let (tab, card) = furnished(&world, dashboard).await;
        for (method, uri, body) in build_requests(&world, folder, dashboard, tab, card) {
            // The deletions come last, once the rest has used what they take.
            if method == Method::DELETE {
                continue;
            }
            let sent = world.builds(method.clone(), &uri, body).await;
            assert!(sent.status.is_success(), "{method} {uri}: {sent:?}");
        }
        for uri in [
            widget_uri(card),
            format!("/api/v1/admin/tabs/{tab}"),
            board_uri(dashboard),
        ] {
            let sent = world.builds(Method::DELETE, &uri, None).await;
            assert_eq!(sent.status, StatusCode::NO_CONTENT, "{uri}: {sent:?}");
        }
    }
}

/// A folder the builder makes after the grant is under it all the same.
#[tokio::test]
async fn a_folder_made_later_is_built_in_too() {
    let world = world().await;
    let later = fixtures::subfolder(&world.state.pool, world.shops, "Later", 0).await;
    let sent = world
        .builds(Method::POST, BOARDS, Some(board_body(later.id, json!([]))))
        .await;
    assert_eq!(sent.status, StatusCode::CREATED);
}

/// A grant taken from the role takes the building with it at the next request.
#[tokio::test]
async fn a_grant_taken_back_ends_building_at_once() {
    let world = world().await;
    let body = board_body(world.sales_folder, json!([]));
    let uri = board_uri(world.on_sales);
    let sent = world.builds(Method::PUT, &uri, Some(body.clone())).await;
    assert_eq!(sent.status, StatusCode::OK);
    let role = json!({
        "name": "Builders",
        "folders": [{ "folder_id": world.root, "can_build": false }],
        "databases": [{ "project_id": world.sales }],
    });
    let sent = world
        .send(
            &world.admin,
            Method::PUT,
            &format!("/api/v1/admin/roles/{}", world.builder_role),
            Some(role),
        )
        .await;
    assert_eq!(sent.status, StatusCode::OK);
    let sent = world.builds(Method::PUT, &uri, Some(body)).await;
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn a_dashboard_moves_only_between_folders_the_builder_builds_in() {
    let world = world().await;
    let uri = board_uri(world.on_sales);
    for folder in [world.people, world.root, 999] {
        let sent = world
            .builds(Method::PUT, &uri, Some(board_body(folder, json!([]))))
            .await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "folder {folder}");
        assert_eq!(sent.body, json!({ "code": "forbidden" }));
    }
    let stored = dashboards::get(&world.state.pool, world.on_sales)
        .await
        .unwrap();
    assert_eq!(
        (stored.folder_id, stored.title.as_str()),
        (world.sales_folder, "Board")
    );
    let sent = world
        .builds(Method::PUT, &uri, Some(board_body(world.shops, json!([]))))
        .await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["folder_id"], json!(world.shops));
}
