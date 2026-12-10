//! The three locks, each on its own: what a public link, an alert and a
//! scheduled report hold against a builder, and never against an admin.

use axum::http::{Method, StatusCode};
use bi_store::repos::{dashboards, tabs, widgets};
use serde_json::{Value, json};

use super::*;
use crate::test_support::locks::{alert_on, public_link, schedule_on};

/// A dashboard with two tabs, a builder card in each. Returns the tabs and
/// the cards.
async fn furnished(world: &World) -> ([i64; 2], [i64; 2]) {
    let first = world
        .question_card(world.on_sales, world.sales, question())
        .await
        .id;
    tabs::add(&world.state.pool, world.on_sales, "Two", Some("One"))
        .await
        .unwrap();
    let found = tabs::list(&world.state.pool, world.on_sales).await.unwrap();
    let tabs_of = [found[0].id, found[1].id];
    let mut second = world.stored(first).await;
    second.tab_id = Some(tabs_of[1]);
    let input = crate::test_support::fixtures::input_of(second);
    let second = widgets::create(&world.state.pool, world.on_sales, &input)
        .await
        .unwrap()
        .id;
    (tabs_of, [first, second])
}

/// A change of each kind, but no deletion of the dashboard.
fn changes(world: &World, tab: i64, card: i64) -> Vec<(Method, String, Option<Value>)> {
    let board = board_uri(world.on_sales);
    let one_tab = format!("/api/v1/admin/tabs/{tab}");
    let mut edited = card_body(world.sales, question());
    edited["tab_id"] = json!(tab);
    let mut new = new_card(world.on_sales, world.sales, question());
    new["tab_id"] = json!(tab);
    vec![
        (
            Method::PUT,
            board.clone(),
            Some(board_body(world.sales_folder, json!([]))),
        ),
        (
            Method::PUT,
            board.clone(),
            Some(board_body(world.shops, json!([]))),
        ),
        (
            Method::POST,
            format!("{board}/tabs"),
            Some(json!({ "name": "Three" })),
        ),
        (
            Method::PUT,
            one_tab.clone(),
            Some(json!({ "name": "x", "position": 1 })),
        ),
        (
            Method::PUT,
            arrangement_uri(world.on_sales),
            Some(places(tab, card)),
        ),
        (Method::POST, WIDGETS.to_owned(), Some(new)),
        (Method::PUT, widget_uri(card), Some(edited)),
        (Method::DELETE, widget_uri(card), None),
        (Method::DELETE, one_tab, None),
    ]
}

async fn assert_locked(world: &World, method: Method, uri: &str, body: Option<Value>) {
    let sent = world.builds(method.clone(), uri, body).await;
    assert_eq!(
        sent.status,
        StatusCode::FORBIDDEN,
        "{method} {uri}: {sent:?}"
    );
    assert_eq!(
        sent.body,
        json!({ "code": "edit_locked" }),
        "{method} {uri}"
    );
}

async fn snapshot(world: &World) -> String {
    let pool = &world.state.pool;
    let board = dashboards::get(pool, world.on_sales).await.unwrap();
    let cards = widgets::list_with_builder(pool, world.on_sales)
        .await
        .unwrap();
    let tabs = tabs::list(pool, world.on_sales).await.unwrap();
    format!("{board:?}{cards:?}{tabs:?}")
}

#[tokio::test]
async fn a_public_link_locks_the_dashboard_and_everything_on_it() {
    let world = world().await;
    let (tabs_of, cards) = furnished(&world).await;
    public_link(&world.state.pool, world.on_sales, world.admin_id).await;
    let before = snapshot(&world).await;
    for (method, uri, body) in changes(&world, tabs_of[0], cards[0]) {
        assert_locked(&world, method, &uri, body).await;
    }
    assert_locked(&world, Method::DELETE, &board_uri(world.on_sales), None).await;
    assert_eq!(snapshot(&world).await, before);
}

#[tokio::test]
async fn an_alert_locks_its_card_the_tab_with_it_and_deleting_the_dashboard() {
    let world = world().await;
    let (tabs_of, cards) = furnished(&world).await;
    alert_on(&world.state.pool, cards[0], world.admin_id).await;
    let before = snapshot(&world).await;
    let one_tab = format!("/api/v1/admin/tabs/{}", tabs_of[0]);
    let mut edited = card_body(world.sales, question());
    edited["tab_id"] = json!(tabs_of[0]);
    for (method, uri, body) in [
        (Method::PUT, widget_uri(cards[0]), Some(edited)),
        (Method::DELETE, widget_uri(cards[0]), None),
        (Method::DELETE, one_tab.clone(), None),
        (Method::DELETE, board_uri(world.on_sales), None),
    ] {
        assert_locked(&world, method, &uri, body).await;
    }
    assert_eq!(snapshot(&world).await, before);

    // The rest stays open: the other card, the dashboard itself, the places of
    // the cards (arranging follows the dashboard's lock alone), and the tab
    // when its cards move rather than go.
    let mut edited = card_body(world.sales, question());
    edited["tab_id"] = json!(tabs_of[1]);
    let renamed = board_body(world.sales_folder, json!([]));
    for (method, uri, body) in [
        (Method::PUT, widget_uri(cards[1]), Some(edited)),
        (Method::PUT, board_uri(world.on_sales), Some(renamed)),
        (
            Method::PUT,
            arrangement_uri(world.on_sales),
            Some(places(tabs_of[0], cards[0])),
        ),
        (
            Method::DELETE,
            format!("{one_tab}?move_to={}", tabs_of[1]),
            None,
        ),
    ] {
        let sent = world.builds(method.clone(), &uri, body).await;
        assert!(sent.status.is_success(), "{method} {uri}: {sent:?}");
    }
    assert!(widgets::get(&world.state.pool, cards[0]).await.is_ok());
}

#[tokio::test]
async fn a_scheduled_report_locks_deleting_the_dashboard_only() {
    let world = world().await;
    let (tabs_of, cards) = furnished(&world).await;
    schedule_on(&world.state.pool, world.on_sales, world.admin_id).await;
    assert_locked(&world, Method::DELETE, &board_uri(world.on_sales), None).await;
    for (method, uri, body) in changes(&world, tabs_of[1], cards[1]) {
        // The move to another folder is tried from where it is.
        if body
            .as_ref()
            .is_some_and(|b| b["folder_id"] == json!(world.shops))
        {
            continue;
        }
        let sent = world.builds(method.clone(), &uri, body).await;
        assert!(sent.status.is_success(), "{method} {uri}: {sent:?}");
    }
}

/// Each lock is the builder's: the admin who set it works as before.
#[tokio::test]
async fn an_admin_is_never_locked() {
    let world = world().await;
    let (tabs_of, cards) = furnished(&world).await;
    public_link(&world.state.pool, world.on_sales, world.admin_id).await;
    alert_on(&world.state.pool, cards[0], world.admin_id).await;
    schedule_on(&world.state.pool, world.on_sales, world.admin_id).await;
    let mut edited = card_body(world.sales, question());
    edited["tab_id"] = json!(tabs_of[0]);
    edited["sql_query"] = json!("SELECT 1");
    for (method, uri, body) in [
        (Method::PUT, widget_uri(cards[0]), Some(edited)),
        (
            Method::DELETE,
            format!("/api/v1/admin/tabs/{}", tabs_of[0]),
            None,
        ),
        (Method::DELETE, board_uri(world.on_sales), None),
    ] {
        let sent = world.send(&world.admin, method.clone(), &uri, body).await;
        assert!(sent.status.is_success(), "{method} {uri}: {sent:?}");
    }
}
