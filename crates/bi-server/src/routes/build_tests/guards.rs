//! What the admin's settings and the SQL of a database the builder does not
//! use depend on (rule 16 of section 7): the folder of a dashboard, its saved
//! filters and the names that SQL reads, and the database of a card.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::DashboardFilter;
use bi_store::repos::dashboards::{self, DashboardInput};
use serde_json::{Value, json};

use super::*;
use crate::test_support::locks::{alert_on, schedule_on};

/// The one thing that stands on the "Sales" dashboard of a case, beside a
/// question of the builder's own.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Standing {
    Nothing,
    /// A SQL card on the database the builder does not use.
    SqlCard,
    /// A question there with a rows source.
    RowsSource,
    Alert,
    Schedule,
}

/// The dashboard of "Sales" holding `standing` and the filters `saved`.
async fn standing_world(standing: Standing, saved: Vec<DashboardFilter>) -> World {
    let world = world().await;
    let card = world.plain_card(world.on_sales, world.sales).await;
    save_filters(&world, saved).await;
    match standing {
        Standing::Nothing => {}
        Standing::SqlCard => {
            world.sql_card(world.on_sales).await;
        }
        Standing::RowsSource => {
            world
                .question_card(world.on_sales, world.hr, question())
                .await;
        }
        Standing::Alert => alert_on(&world.state.pool, card.id, world.admin_id).await,
        Standing::Schedule => {
            schedule_on(&world.state.pool, world.on_sales, world.admin_id).await;
        }
    }
    world
}

async fn save_filters(world: &World, filters: Vec<DashboardFilter>) {
    let input = DashboardInput {
        title: "Board".to_owned(),
        description: String::new(),
        filters,
    };
    dashboards::update(
        &world.state.pool,
        world.on_sales,
        world.sales_folder,
        &input,
    )
    .await
    .unwrap();
}

async fn stored(world: &World) -> (i64, Vec<DashboardFilter>) {
    let board = dashboards::get(&world.state.pool, world.on_sales)
        .await
        .unwrap();
    (board.folder_id, board.filters)
}

fn city() -> DashboardFilter {
    fixtures::text_filter("city")
}

async fn put(world: &World, cookie: &str, folder: i64, filters: Value) -> Sent {
    let body = Some(board_body(folder, filters));
    world
        .send(cookie, Method::PUT, &board_uri(world.on_sales), body)
        .await
}

fn assert_edit_locked(sent: &Sent, what: &str) {
    assert_eq!(sent.status, StatusCode::FORBIDDEN, "{what}: {sent:?}");
    assert_eq!(sent.body, json!({ "code": "edit_locked" }), "{what}");
}

/// `filter("city")` is `city()` as a builder sends it back, with one field
/// changed.
fn changed(field: &str, value: Value) -> Value {
    let mut sent = filter("city");
    sent[field] = value;
    sent
}

/// Who may run the SQL, and who receives what it sends, follows the folder
/// the dashboard is in.
#[tokio::test]
async fn a_dashboard_with_sql_they_do_not_use_an_alert_or_a_report_does_not_move() {
    for standing in [
        Standing::SqlCard,
        Standing::RowsSource,
        Standing::Alert,
        Standing::Schedule,
    ] {
        let world = standing_world(standing, vec![city()]).await;
        let kept = json!([filter("city")]);
        let sent = put(&world, &world.builder, world.shops, kept.clone()).await;
        assert_edit_locked(&sent, "move");
        assert_eq!(stored(&world).await.0, world.sales_folder, "{standing:?}");
        // Renamed where it is, and moved by the admin.
        let sent = put(&world, &world.builder, world.sales_folder, kept.clone()).await;
        assert_eq!(sent.status, StatusCode::OK, "{standing:?}: {sent:?}");
        let sent = put(&world, &world.admin, world.shops, kept).await;
        assert_eq!(sent.status, StatusCode::OK, "{standing:?}: {sent:?}");
    }
    let world = standing_world(Standing::Nothing, vec![city()]).await;
    let sent = put(&world, &world.builder, world.shops, json!([filter("city")])).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
}

/// A new filter whose name SQL on a database they do not use holds would hand
/// that SQL a value the builder chose; one it does not name is theirs to add.
#[tokio::test]
async fn a_new_filter_such_sql_names_is_not_theirs_to_add() {
    let world = standing_world(Standing::Nothing, vec![city()]).await;
    let sql = "SELECT secret FROM salaries [[WHERE region = {{ region }}]]";
    let rows = "SELECT secret_rows FROM salaries WHERE branch IN ({{branch}})";
    let pool = &world.state.pool;
    fixtures::rows_widget(pool, world.on_sales, world.hr, sql, rows).await;
    for name in ["region", "branch"] {
        for filters in [
            json!([filter("city"), filter(name)]),
            json!([filter(name), filter("city")]),
        ] {
            let sent = put(&world, &world.builder, world.sales_folder, filters).await;
            assert_edit_locked(&sent, name);
        }
    }
    assert_eq!(stored(&world).await.1, [city()]);
    let town = json!([filter("city"), filter("town")]);
    let sent = put(&world, &world.builder, world.sales_folder, town).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let all = json!([
        filter("city"),
        filter("town"),
        filter("region"),
        filter("branch")
    ]);
    let sent = put(&world, &world.admin, world.sales_folder, all).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
}

#[tokio::test]
async fn existing_filters_are_locked_by_a_sql_card_an_alert_or_a_report() {
    for standing in [
        Standing::SqlCard,
        Standing::RowsSource,
        Standing::Alert,
        Standing::Schedule,
    ] {
        let world = standing_world(standing, vec![city()]).await;
        let changes = [
            ("label", changed("label", json!("Town"))),
            ("kind", changed("kind", json!("number"))),
            ("multiple", changed("multiple", json!(false))),
            ("allowed_values", changed("allowed_values", json!(["a"]))),
            ("renamed", filter("town")),
        ];
        for (what, sent_filter) in changes {
            let filters = json!([sent_filter]);
            let sent = put(&world, &world.builder, world.sales_folder, filters).await;
            assert_edit_locked(&sent, what);
        }
        let sent = put(&world, &world.builder, world.sales_folder, json!([])).await;
        assert_edit_locked(&sent, "removed");
        assert_eq!(stored(&world).await.1, [city()], "{standing:?}");

        // A new one is added, before or after the old, which stays as it is.
        for filters in [
            json!([filter("city"), filter("town")]),
            json!([filter("town"), filter("city")]),
        ] {
            let sent = put(&world, &world.builder, world.sales_folder, filters).await;
            assert_eq!(sent.status, StatusCode::OK, "{standing:?}: {sent:?}");
        }
        let sent = put(&world, &world.admin, world.sales_folder, json!([])).await;
        assert_eq!(sent.status, StatusCode::OK, "{standing:?}: {sent:?}");
    }
}

/// Joining two dates into a period changes the first of them.
#[tokio::test]
async fn pairing_a_locked_date_filter_is_a_change() {
    let dates = vec![fixtures::date_filter("from"), fixtures::date_filter("to")];
    let world = standing_world(Standing::SqlCard, dates.clone()).await;
    let date = |name: &str| {
        json!({ "name": name, "label": name, "kind": "date", "multiple": false,
                "allowed_values": [] })
    };
    let mut paired = date("from");
    paired["range_to"] = json!("to");
    let filters = json!([paired, date("to")]);
    let sent = put(&world, &world.builder, world.sales_folder, filters).await;
    assert_edit_locked(&sent, "paired");
    assert_eq!(stored(&world).await.1, dates);
}

#[tokio::test]
async fn a_filter_with_a_values_query_is_locked_on_any_dashboard() {
    let world = standing_world(Standing::Nothing, Vec::new()).await;
    world.queried_filter(world.on_sales).await;
    let queried = stored(&world).await.1.remove(0);
    save_filters(&world, vec![queried.clone(), fixtures::text_filter("town")]).await;

    let (city, town) = (filter("city"), filter("town"));
    for (what, filters) in [
        ("changed", json!([changed("label", json!("Town")), town])),
        ("removed", json!([town])),
        ("renamed", json!([filter("other"), town])),
    ] {
        let sent = put(&world, &world.builder, world.sales_folder, filters).await;
        assert_edit_locked(&sent, what);
    }
    assert_eq!(stored(&world).await.1.len(), 2);
    // The filter without a query is theirs, and the queried one keeps its SQL.
    let mut renamed = town.clone();
    renamed["label"] = json!("Region");
    for filters in [json!([city, renamed]), json!([city])] {
        let sent = put(&world, &world.builder, world.sales_folder, filters).await;
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    }
    assert_eq!(stored(&world).await.1, [queried]);
}

#[tokio::test]
async fn filters_are_the_builders_while_nothing_of_the_admins_depends_on_them() {
    let world = standing_world(Standing::Nothing, vec![city()]).await;
    world.text_card(world.on_sales).await;
    for filters in [
        json!([changed("label", json!("Town"))]),
        json!([filter("town")]),
        json!([]),
    ] {
        let sent = put(&world, &world.builder, world.sales_folder, filters).await;
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    }
}

#[tokio::test]
async fn the_dashboard_says_when_its_filters_are_locked() {
    for (standing, locked) in [
        (Standing::Nothing, false),
        (Standing::SqlCard, true),
        (Standing::RowsSource, true),
        (Standing::Alert, true),
        (Standing::Schedule, true),
    ] {
        let world = standing_world(standing, vec![city()]).await;
        let uri = format!("/api/v1/dashboards/{}", world.on_sales);
        for (cookie, expected) in [
            (&world.builder, locked),
            (&world.admin, false),
            (&world.viewer, false),
        ] {
            let sent = world.send(cookie, Method::GET, &uri, None).await;
            assert_eq!(sent.body["filters_locked"], json!(expected), "{standing:?}");
        }
    }
}

/// Moving a card to another database takes using the old and the new, rows
/// source or not.
#[tokio::test]
async fn moving_a_card_takes_both_databases() {
    let world = world().await;
    let card = world
        .question_card(world.on_sales, world.hr, question())
        .await;
    let uri = widget_uri(card.id);
    let mut text = text_body();
    text["title"] = json!("");
    for body in [card_body(world.sales, question()), text] {
        let sent = world.builds(Method::PUT, &uri, Some(body)).await;
        assert_eq!(sent.body, json!({ "code": "forbidden" }), "{sent:?}");
    }
    let kept = world.stored(card.id).await;
    assert_eq!(
        (kept.project_id, kept.rows_sql.as_deref()),
        (Some(world.hr), Some("SELECT admin_rows"))
    );
    world.browses_hr().await;
    let mut moved = card_body(world.sales, question());
    moved["rows_sql"] = json!("SELECT new_rows");
    let sent = world.builds(Method::PUT, &uri, Some(moved)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let kept = world.stored(card.id).await;
    assert_eq!(
        (kept.project_id, kept.rows_sql.as_deref()),
        (Some(world.sales), Some("SELECT new_rows"))
    );
}

/// Using the database of the SQL lifts what that SQL locked.
#[tokio::test]
async fn using_the_database_lifts_the_sql_lock() {
    for standing in [Standing::SqlCard, Standing::RowsSource] {
        let world = standing_world(standing, vec![city()]).await;
        world.browses_hr().await;
        let board = format!("/api/v1/dashboards/{}", world.on_sales);
        let sent = world.send(&world.builder, Method::GET, &board, None).await;
        assert_eq!(sent.body["filters_locked"], json!(false), "{standing:?}");
        let filters = json!([changed("label", json!("Town")), filter("region")]);
        let sent = put(&world, &world.builder, world.shops, filters).await;
        assert_eq!(sent.status, StatusCode::OK, "{standing:?}: {sent:?}");
    }
}

/// A values query on a database they use is theirs to change, until an alert
/// or a report depends on the filter.
#[tokio::test]
async fn a_values_query_they_use_is_locked_by_a_report_all_the_same() {
    for (standing, status) in [
        (Standing::Nothing, StatusCode::OK),
        (Standing::Schedule, StatusCode::FORBIDDEN),
    ] {
        let world = standing_world(standing, Vec::new()).await;
        world.queried_filter(world.on_sales).await;
        world.browses_hr().await;
        let mut rewritten = filter("city");
        rewritten["values_query"] = json!({ "project_id": world.hr, "sql": "SELECT other" });
        let filters = json!([rewritten]);
        let sent = put(&world, &world.builder, world.sales_folder, filters).await;
        assert_eq!(sent.status, status, "{standing:?}: {sent:?}");
    }
}
