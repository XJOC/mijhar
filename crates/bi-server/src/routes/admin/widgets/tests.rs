use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::widgets;
use serde_json::{Value, json};

use crate::test_support::{self, call, fixtures, signed_in};

const URI: &str = "/api/v1/admin/widgets";

/// The one database each test creates first, which its cards read.
const DATABASE: i64 = 1;

fn body(dashboard_id: i64) -> Value {
    json!({
        "dashboard_id": dashboard_id, "title": "Total", "chart_type": "bar",
        "sql_query": "SELECT 1", "visual_config": { "x": "day", "y": ["total"], "money": ["total"] },
        "position": 0, "width": 2, "height": 3, "project_id": DATABASE
    })
}

#[tokio::test]
async fn create_update_and_delete_a_widget() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    let sent = call(&state, Method::POST, URI, &cookie, Some(body(dashboard.id)))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED);
    let id = sent.body["id"].as_i64().unwrap();
    let mut expected = body(dashboard.id);
    expected["id"] = json!(id);
    expected["project_id"] = json!(DATABASE);
    expected["tab_id"] = Value::Null;
    expected["body"] = Value::Null;
    expected["rows_sql"] = Value::Null;
    expected["rows"] = json!(false);
    expected["builder"] = Value::Null;
    expected["question"] = Value::Null;
    expected["col"] = Value::Null;
    expected["row"] = Value::Null;
    assert_eq!(sent.body, expected);

    let mut update = body(dashboard.id);
    update.as_object_mut().unwrap().remove("dashboard_id");
    update["chart_type"] = json!("kpi");
    update["width"] = json!(4);
    update["height"] = json!(1);
    let uri = format!("{URI}/{id}");
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(update))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        (
            &sent.body["chart_type"],
            &sent.body["width"],
            &sent.body["height"]
        ),
        (&json!("kpi"), &json!(4), &json!(1))
    );

    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let sent = call(&state, Method::DELETE, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn bad_widget_input_is_invalid() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let cases = [
        ("chart_type", json!("donut")),
        ("width", json!(0)),
        ("width", json!(25)),
        ("title", json!(" ")),
        ("sql_query", json!("")),
        (
            "visual_config",
            json!({ "x": null, "y": [], "color": "red" }),
        ),
        (
            "visual_config",
            json!({ "x": "day", "y": ["total"], "money": [" "] }),
        ),
        (
            "visual_config",
            json!({ "x": "day", "y": ["total"], "money": ["total", "total"] }),
        ),
        ("extra", json!(true)),
    ];
    for (key, value) in cases {
        let mut body = body(1);
        body[key] = value;
        let sent = call(&state, Method::POST, URI, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{key}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{key}");
    }
}

#[tokio::test]
async fn height_outside_one_to_three_or_missing_is_invalid() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, "Main", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
    let widget = fixtures::widget(&state.pool, dashboard.id, project.id, "Total", 0).await;
    let mut fields = body(dashboard.id);
    fields.as_object_mut().unwrap().remove("dashboard_id");
    let put_uri = format!("{URI}/{}", widget.id);
    for (method, uri, valid) in [
        (Method::POST, URI, body(dashboard.id)),
        (Method::PUT, put_uri.as_str(), fields),
    ] {
        let mut missing = valid.clone();
        missing.as_object_mut().unwrap().remove("height");
        let mut bad = vec![missing];
        for height in [0, 4] {
            let mut outside = valid.clone();
            outside["height"] = json!(height);
            bad.push(outside);
        }
        for sent_body in bad {
            let sent = call(
                &state,
                method.clone(),
                uri,
                &cookie,
                Some(sent_body.clone()),
            )
            .await
            .unwrap();
            assert_eq!(
                sent.status,
                StatusCode::UNPROCESSABLE_ENTITY,
                "{method} {sent_body}"
            );
            assert_eq!(
                sent.body,
                json!({ "code": "invalid_input" }),
                "{method} {sent_body}"
            );
        }
    }
    let stored = widgets::list(&state.pool, dashboard.id).await.unwrap();
    assert_eq!(stored.len(), 1);
    assert_eq!(stored[0].height, widget.height);
}

#[tokio::test]
async fn widget_on_a_missing_dashboard_is_not_found() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    fixtures::project(&state.pool, "sales", true).await;
    let sent = call(&state, Method::POST, URI, &cookie, Some(body(999)))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn missing_widget_is_not_found_before_its_project_is_checked() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let mut fields = body(999);
    fields["project_id"] = json!(999);
    fields.as_object_mut().unwrap().remove("dashboard_id");
    let sent = call(
        &state,
        Method::PUT,
        &format!("{URI}/999"),
        &cookie,
        Some(fields),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_suspended_neighbor_blocks_admin_card_writes() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let sales = fixtures::project(pool, "sales", true).await;
    let hr = fixtures::project(pool, "hr", true).await;
    let folder = fixtures::folder(pool, "Main", 0).await;
    let board = fixtures::dashboard(pool, folder.id, "Board").await;
    let card = fixtures::widget(pool, board.id, sales.id, "Total", 0).await;
    fixtures::widget(pool, board.id, hr.id, "Other", 1).await;
    sqlx::query(
        "INSERT INTO field_sources (project_id, source_revision, suspended) VALUES (?, 1, 1)",
    )
    .bind(hr.id)
    .execute(pool)
    .await
    .unwrap();
    let uri = format!("{URI}/{}", card.id);
    let mut update = body(board.id);
    update.as_object_mut().unwrap().remove("dashboard_id");
    for (method, path, request) in [
        (Method::POST, URI.to_owned(), Some(body(board.id))),
        (Method::PUT, uri.clone(), Some(update)),
        (
            Method::POST,
            format!("{uri}/question"),
            Some(json!({"folder_id":folder.id})),
        ),
        (Method::DELETE, uri, None),
    ] {
        let sent = call(&state, method, &path, &cookie, request).await.unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{sent:?}");
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
    assert_eq!(widgets::list(pool, board.id).await.unwrap().len(), 2);
    assert!(
        widgets::get(pool, card.id)
            .await
            .unwrap()
            .widget
            .question
            .is_none()
    );
}
