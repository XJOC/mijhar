//! A card's builder definition through the admin routes and the dashboard
//! read: saved and returned for admins, absent for everyone else, and refused
//! where the contract says so.

use axum::http::{Method, StatusCode};
use bi_store::models::{ProjectPermission, Role};
use bi_store::repos::permissions;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/widgets";

fn definition() -> Value {
    json!({
        "version": 1, "table": "orders", "joins": [], "computed": [],
        "conditions": [{ "column": { "table": "orders", "name": "status" }, "op": "is", "values": ["done"] }],
        "measures": [{ "fn": "count", "as": "n" }], "breakdowns": [], "columns": [],
        "sort": [], "limit": null
    })
}

fn card(dashboard_id: i64) -> Value {
    json!({
        "dashboard_id": dashboard_id, "title": "Orders", "chart_type": "kpi",
        "sql_query": "SELECT COUNT(*) AS n FROM `orders` WHERE `orders`.`status` = 'done'",
        "visual_config": { "x": null, "y": [] }, "position": 0, "width": 2, "height": 1,
        "builder": definition()
    })
}

fn with(mut card: Value, key: &str, value: Value) -> Value {
    card[key] = value;
    card
}

/// An admin session, a viewer who may open the folder, and an empty dashboard.
struct World {
    admin: String,
    viewer: String,
    dashboard: i64,
}

async fn seed(state: &AppState) -> World {
    let (_me, admin) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer_user, viewer) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    let grant = ProjectPermission {
        user_id: viewer_user.id,
        project_id: project.id,
        all_folders: true,
        can_browse_tables: false,
    };
    permissions::grant_project(&state.pool, &grant)
        .await
        .unwrap();
    World {
        admin,
        viewer,
        dashboard: dashboard.id,
    }
}

async fn send(state: &AppState, method: Method, uri: &str, cookie: &str, body: Value) -> Sent {
    let body = (!body.is_null()).then_some(body);
    call(state, method, uri, cookie, body).await.unwrap()
}

async fn dashboard_of(state: &AppState, cookie: &str, id: i64) -> Sent {
    let uri = format!("/api/v1/dashboards/{id}");
    send(state, Method::GET, &uri, cookie, Value::Null).await
}

#[tokio::test]
async fn a_definition_is_saved_and_the_sql_stays_as_sent() {
    let (_dir, state) = test_support::state().await.unwrap();
    let world = seed(&state).await;

    let sent = send(
        &state,
        Method::POST,
        URI,
        &world.admin,
        card(world.dashboard),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["builder"], definition());
    // The server never writes SQL from the definition or compares the two.
    let unrelated = with(card(world.dashboard), "sql_query", json!("SELECT 42"));
    let sent = send(&state, Method::POST, URI, &world.admin, unrelated).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["sql_query"], json!("SELECT 42"));
    assert_eq!(sent.body["builder"], definition());
}

#[tokio::test]
async fn an_admin_reads_the_definition_and_null_for_a_sql_card() {
    let (_dir, state) = test_support::state().await.unwrap();
    let world = seed(&state).await;
    send(
        &state,
        Method::POST,
        URI,
        &world.admin,
        card(world.dashboard),
    )
    .await;
    let sql_card = with(card(world.dashboard), "builder", Value::Null);
    let sent = send(&state, Method::POST, URI, &world.admin, sql_card).await;
    assert_eq!(sent.body["builder"], Value::Null);
    let mut absent = card(world.dashboard);
    absent.as_object_mut().unwrap().remove("builder");
    let sent = send(&state, Method::POST, URI, &world.admin, absent).await;
    assert_eq!(sent.status, StatusCode::CREATED);
    assert_eq!(sent.body["builder"], Value::Null);

    let sent = dashboard_of(&state, &world.admin, world.dashboard).await;
    assert_eq!(sent.status, StatusCode::OK);
    let builders: Vec<&Value> = sent.body["widgets"]
        .as_array()
        .unwrap()
        .iter()
        .map(|widget| &widget["builder"])
        .collect();
    assert_eq!(builders, [&definition(), &Value::Null, &Value::Null]);
}

#[tokio::test]
async fn a_viewer_never_gets_the_field_and_the_column_is_not_read_for_them() {
    let (_dir, state) = test_support::state().await.unwrap();
    let world = seed(&state).await;
    send(
        &state,
        Method::POST,
        URI,
        &world.admin,
        card(world.dashboard),
    )
    .await;

    let sent = dashboard_of(&state, &world.viewer, world.dashboard).await;
    assert_eq!(sent.status, StatusCode::OK);
    let widget = &sent.body["widgets"][0];
    assert!(widget.get("builder").is_none(), "{widget}");
    assert!(widget.get("sql_query").is_none());

    // A stored value that cannot be parsed fails the admin's read only: the
    // viewer's read leaves the column alone.
    sqlx::query("UPDATE widgets SET builder_json = 'not json'")
        .execute(&state.pool)
        .await
        .unwrap();
    let sent = dashboard_of(&state, &world.viewer, world.dashboard).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert!(sent.body["widgets"][0].get("builder").is_none());
    let sent = dashboard_of(&state, &world.admin, world.dashboard).await;
    assert_eq!(sent.status, StatusCode::INTERNAL_SERVER_ERROR);
}

#[tokio::test]
async fn saving_null_or_leaving_it_out_detaches_the_card() {
    let (_dir, state) = test_support::state().await.unwrap();
    let world = seed(&state).await;
    let sent = send(
        &state,
        Method::POST,
        URI,
        &world.admin,
        card(world.dashboard),
    )
    .await;
    let id = sent.body["id"].as_i64().unwrap();
    let uri = format!("{URI}/{id}");

    let mut fields = card(world.dashboard);
    fields.as_object_mut().unwrap().remove("dashboard_id");
    let mut other = definition();
    other["limit"] = json!(10);
    let put = |body: Value| send(&state, Method::PUT, &uri, &world.admin, body);

    let sent = put(with(fields.clone(), "builder", other.clone())).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["builder"], other);

    let sent = put(with(fields.clone(), "builder", Value::Null)).await;
    assert_eq!(sent.body["builder"], Value::Null);

    put(fields.clone()).await;
    fields.as_object_mut().unwrap().remove("builder");
    let sent = put(fields).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["builder"], Value::Null);
    let sent = dashboard_of(&state, &world.admin, world.dashboard).await;
    assert_eq!(sent.body["widgets"][0]["builder"], Value::Null);
}

#[tokio::test]
async fn a_definition_that_breaks_the_contract_is_invalid_input() {
    let (_dir, state) = test_support::state().await.unwrap();
    let world = seed(&state).await;
    let bad = [
        with(definition(), "version", json!(2)),
        with(definition(), "extra", json!(true)),
        with(definition(), "table", json!("a`b")),
        with(definition(), "limit", json!(0)),
        with(
            definition(),
            "joins",
            json!([{ "table": "orders", "kind": "left", "from": "orders", "column": "a", "ref_column": "b" }]),
        ),
        with(
            definition(),
            "sort",
            json!([{ "by": { "result": "nothing" }, "dir": "asc" }]),
        ),
        with(
            definition(),
            "columns",
            json!([{ "table": "orders", "name": "id" }]),
        ),
        json!("not an object"),
        json!([]),
    ];
    for builder in bad {
        let body = with(card(world.dashboard), "builder", builder.clone());
        let sent = send(&state, Method::POST, URI, &world.admin, body).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{builder}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{builder}");
    }
    // The same on update, and nothing was written.
    let sent = send(
        &state,
        Method::POST,
        URI,
        &world.admin,
        card(world.dashboard),
    )
    .await;
    let uri = format!("{URI}/{}", sent.body["id"]);
    let mut fields = card(world.dashboard);
    fields.as_object_mut().unwrap().remove("dashboard_id");
    fields["builder"] = with(definition(), "version", json!(2));
    let sent = send(&state, Method::PUT, &uri, &world.admin, fields).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    let sent = dashboard_of(&state, &world.admin, world.dashboard).await;
    assert_eq!(sent.body["widgets"][0]["builder"], definition());
}

#[tokio::test]
async fn text_and_heading_cards_refuse_a_definition() {
    let (_dir, state) = test_support::state().await.unwrap();
    let world = seed(&state).await;
    for (chart_type, width, height) in [("text", 2, 2), ("heading", 4, 1)] {
        let body = json!({
            "dashboard_id": world.dashboard, "title": "", "chart_type": chart_type, "sql_query": "",
            "body": "hello", "visual_config": { "x": null, "y": [] }, "position": 0,
            "width": width, "height": height
        });
        let sent = send(&state, Method::POST, URI, &world.admin, body.clone()).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{chart_type}");
        assert_eq!(sent.body["builder"], Value::Null);
        let sent = send(
            &state,
            Method::POST,
            URI,
            &world.admin,
            with(body, "builder", definition()),
        )
        .await;
        assert_eq!(
            sent.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{chart_type}"
        );
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
}
