//! The locks on saved questions: a public link or an alert on any card of one,
//! the dashboard's own locks on its cards, and SQL on a database the builder
//! does not use, on the filters it names and the folder it is in.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::DashboardFilter;
use bi_store::repos::questions::get as get_question;
use serde_json::{Value, json};

use super::questions::{
    assert_refused_as, made, placed, placing, question_body, question_uri, unseen,
};
use super::*;
use crate::test_support::locks::{alert_on, public_link};

async fn refused(world: &World, call: (Method, String), body: Option<Value>, code: &str) {
    assert_refused_as(world, &world.builder, call, body, code).await;
}

#[tokio::test]
async fn a_public_link_or_an_alert_locks_a_question_wherever_its_card_is() {
    for lock in ["public_link", "alerts"] {
        let world = world().await;
        let (_, hidden) = unseen(&world).await;
        let body = question_body(world.sales_folder, world.sales, "SELECT 1");
        let id = made(&world, body.clone()).await;
        let card = placed(&world, hidden, id).await;
        let sent = world
            .builds(Method::PUT, &question_uri(id), Some(body.clone()))
            .await;
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");

        match lock {
            "public_link" => public_link(&world.state.pool, hidden, world.admin_id).await,
            _ => alert_on(&world.state.pool, card, world.admin_id).await,
        }
        let call = (Method::PUT, question_uri(id));
        let mut renamed = body.clone();
        renamed["title"] = json!("Other");
        refused(&world, call, Some(renamed.clone()), "edit_locked").await;
        let uri = format!("/api/v1/questions/{id}");
        let read = world.builds(Method::GET, &uri, None).await.body;
        assert_eq!(read["lock"], json!(lock));
        assert_eq!(
            (&read["dashboards"], &read["hidden_dashboards"]),
            (&json!([]), &json!(1))
        );
        // In use, so it is not deleted, and nothing of it is the builder's to
        // lock out of the admin.
        let sent = world.builds(Method::DELETE, &question_uri(id), None).await;
        assert_eq!(sent.body, json!({ "code": "question_in_use" }));
        let sent = world
            .send(&world.admin, Method::PUT, &question_uri(id), Some(renamed))
            .await;
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        let read = world.send(&world.admin, Method::GET, &uri, None).await.body;
        assert_eq!(read["lock"], Value::Null);
    }
}

#[tokio::test]
async fn the_locks_of_a_board_and_a_card_hold_adding_moving_and_saving() {
    let world = world().await;
    let body = question_body(world.sales_folder, world.sales, "SELECT 1");
    let id = made(&world, body).await;
    let watched = placed(&world, world.on_sales, id).await;
    let own = world.plain_card(world.on_sales, world.sales).await.id;
    alert_on(&world.state.pool, watched, world.admin_id).await;
    alert_on(&world.state.pool, own, world.admin_id).await;
    let place = json!({ "question_id": id, "position": 1, "width": 1, "height": 1 });
    let folder = json!({ "folder_id": world.sales_folder });
    let save = (Method::POST, format!("{WIDGETS}/{own}/question"));
    refused(
        &world,
        (Method::PUT, widget_uri(watched)),
        Some(place.clone()),
        "edit_locked",
    )
    .await;
    refused(
        &world,
        (Method::DELETE, widget_uri(watched)),
        None,
        "edit_locked",
    )
    .await;
    refused(&world, save.clone(), Some(folder.clone()), "edit_locked").await;

    public_link(&world.state.pool, world.on_sales, world.admin_id).await;
    let add = (Method::POST, WIDGETS.to_owned());
    refused(
        &world,
        add,
        Some(placing(world.on_sales, id)),
        "edit_locked",
    )
    .await;
    let other = placed(&world, world.on_sales, id).await;
    refused(
        &world,
        (Method::PUT, widget_uri(other)),
        Some(place),
        "edit_locked",
    )
    .await;
    let plain = world.plain_card(world.on_sales, world.sales).await.id;
    let save = (Method::POST, format!("{WIDGETS}/{plain}/question"));
    refused(&world, save, Some(folder), "edit_locked").await;
}

/// The names that SQL on a database they do not use reads.
#[tokio::test]
async fn a_question_filter_that_sql_not_theirs_names_is_not_copied() {
    let world = world().await;
    let pool = &world.state.pool;
    let sql = "SELECT secret FROM salaries [[WHERE r = {{region}}]]";
    fixtures::sql_widget(pool, world.on_sales, world.hr, sql).await;
    let mut body = question_body(world.sales_folder, world.sales, "SELECT 1");
    body["filters"] = json!([filter("region")]);
    let id = made(&world, body).await;
    let add = (Method::POST, WIDGETS.to_owned());
    refused(
        &world,
        add,
        Some(placing(world.on_sales, id)),
        "edit_locked",
    )
    .await;
    let board = dashboards::get(pool, world.on_sales).await.unwrap();
    assert_eq!(board.filters, Vec::<DashboardFilter>::new());
    placed(&world, world.on_sales, id).await;
}

/// A saved question's SQL is the board's as much as a card's: its filters and
/// its folder are held by it.
#[tokio::test]
async fn the_sql_of_a_question_holds_the_filters_and_the_folders_around_it() {
    let world = world().await;
    let pool = &world.state.pool;
    let mut body = question_body(world.sales_folder, world.hr, "SELECT secret");
    body["filters"] = json!([filter("city")]);
    let id = made(&world, body).await;
    placed(&world, world.on_sales, id).await;
    let board = board_uri(world.on_sales);
    for sent in [
        board_body(world.sales_folder, json!([])),
        board_body(world.shops, json!([filter("city")])),
    ] {
        refused(
            &world,
            (Method::PUT, board.clone()),
            Some(sent),
            "edit_locked",
        )
        .await;
    }

    let inner = fixtures::subfolder(pool, world.sales_folder, "Inner", 1)
        .await
        .id;
    let outer = fixtures::subfolder(pool, world.sales_folder, "Outer", 2)
        .await
        .id;
    let moved = made(&world, question_body(inner, world.hr, "SELECT 1")).await;
    let folder = (Method::PUT, format!("/api/v1/admin/folders/{inner}"));
    let into = json!({ "parent_id": outer, "name": "Inner", "sort_order": 0 });
    refused(&world, folder.clone(), Some(into.clone()), "edit_locked").await;
    // A builder question without a rows source holds nothing.
    let mut asked = question_body(inner, world.hr, "SELECT 1");
    asked["builder"] = question();
    let sent = world
        .send(&world.admin, Method::PUT, &question_uri(moved), Some(asked))
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let sent = world.builds(folder.0, &folder.1, Some(into)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
}

#[tokio::test]
async fn a_filter_on_another_placement_blocks_writes_even_in_the_trash() {
    let world = world().await;
    let pool = &world.state.pool;
    let (_, hidden) = unseen(&world).await;
    let mut body = question_body(world.sales_folder, world.sales, "SELECT 1");
    let id = made(&world, body.clone()).await;
    placed(&world, world.on_sales, id).await;
    placed(&world, hidden, id).await;
    world.queried_filter(hidden).await;
    super::question_writes::protect_hr(&world).await;

    let before = get_question(pool, id).await.unwrap();
    body["title"] = json!("Changed");
    for trashed in [false, true] {
        if trashed {
            bi_store::repos::trash::trash_dashboard(pool, hidden)
                .await
                .unwrap();
        }
        for folder in [world.sales_folder, world.shops] {
            body["folder_id"] = json!(folder);
            refused(
                &world,
                (Method::PUT, question_uri(id)),
                Some(body.clone()),
                "forbidden",
            )
            .await;
        }
        refused(
            &world,
            (Method::DELETE, question_uri(id)),
            None,
            "forbidden",
        )
        .await;
        assert_eq!(get_question(pool, id).await.unwrap(), before);
    }
    let sent = world
        .send(
            &world.admin,
            Method::PUT,
            &question_uri(id),
            Some(body.clone()),
        )
        .await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    sqlx::query("UPDATE field_sources SET suspended = 1 WHERE project_id = ?")
        .bind(world.hr)
        .execute(pool)
        .await
        .unwrap();
    assert_refused_as(
        &world,
        &world.admin,
        (Method::PUT, question_uri(id)),
        Some(body),
        "forbidden",
    )
    .await;
}
