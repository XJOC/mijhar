#[path = "transactions.rs"]
mod transactions;

use axum::http::{Method, StatusCode};
use bi_store::builder::{generate_pivot_sql, generate_sql};
use bi_store::models::{Folder, Project, Role, User, Widget};
use bi_store::repos::questions;
use bi_store::repos::widgets::{self, WidgetInput};
use serde_json::{Value, json};
use sqlx::SqlitePool;

use super::super::WidgetUpdate;
use crate::test_support::{self, call, fixtures, locks, roles, signed_in};

const WIDGETS: &str = "/api/v1/admin/widgets";
const QUESTIONS: &str = "/api/v1/admin/questions";

async fn setup(pool: &SqlitePool) -> (User, String, Project, Folder) {
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "sales", true).await;
    let folder = fixtures::folder(pool, "Sales", 0).await;
    (admin, cookie, project, folder)
}

fn pivot(project: i64) -> Value {
    let dimensions = ["region", "city", "channel"];
    let groups = dimensions.map(|name| json!({"column":{"table":"orders","name":name},"as":name}));
    json!({
        "project_id": project, "title": "Orders", "chart_type": "pivot",
        "position": 0, "width": 6, "height": 2, "sql_query": "",
        "builder": {
            "version":1, "table":"orders", "joins":[], "computed":[], "columns":[],
            "conditions":[], "sort":[], "limit":null, "breakdowns":groups,
            "measures":[{"as":"orders","fn":"count"},
                        {"as":"sales","fn":"sum","column":{"table":"orders","name":"amount"}}]
        },
        "visual_config": {
            "x":"region", "y":["orders"], "col_col":"channel", "click":"off",
            "pivot_levels":{"children":["city"], "measures":[
                {"as":"orders","fn":"count"}, {"as":"sales","fn":"sum"}
            ]}
        }
    })
}

fn period(project: i64) -> Value {
    let mut body = pivot(project);
    body["chart_type"] = json!("kpi");
    body["builder"]["breakdowns"] = json!([
        {"column":{"table":"orders","name":"placed"},"bucket":"day","as":"day"}
    ]);
    body["builder"]["measures"] = json!([
        {"column":{"table":"orders","name":"amount"},"fn":"sum","as":"sales"}
    ]);
    body["visual_config"] = json!({
        "x":"day","y":["sales"],"kpi_mode":"series","click":"off",
        "period":{"from":"first","to":"last","time_zone":"UTC","comparison":"previous",
                  "coverage_start":"2023-01-01","coverage_end":"2024-12-31"}
    });
    body
}

fn generated(body: Value) -> WidgetInput {
    let mut fields: WidgetUpdate = serde_json::from_value(body).unwrap();
    let def = fields.builder.as_ref().unwrap();
    fields.sql_query = if fields.visual_config.pivot_levels.is_some() {
        generate_pivot_sql(def, &fields.visual_config).unwrap()
    } else {
        generate_sql(def).unwrap()
    };
    fields.validate_card().unwrap()
}

fn question(mut body: Value, folder: i64) -> Value {
    let fields = body.as_object_mut().unwrap();
    for field in ["width", "height", "position"] {
        fields.remove(field);
    }
    body["folder_id"] = json!(folder);
    body["filters"] = json!([]);
    body
}

#[tokio::test]
async fn even_the_exact_pivot_query_cannot_be_supplied_by_an_admin() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie, project, folder) = setup(pool).await;
    let board = fixtures::dashboard(pool, folder.id, "Daily").await;
    let body = pivot(project.id);
    let sql = generated(body.clone()).sql_query;
    for (key, text) in [("sql_query", sql.as_str()), ("rows_sql", "SELECT 1")] {
        let mut card = body.clone();
        card[key] = json!(text);
        let standalone = question(card.clone(), folder.id);
        card["dashboard_id"] = json!(board.id);
        for (path, payload) in [(WIDGETS, card), (QUESTIONS, standalone)] {
            let denied = call(&state, Method::POST, path, &cookie, Some(payload))
                .await
                .unwrap();
            assert_eq!(denied.body, json!({"code":"sql_not_allowed"}));
        }
    }
    assert!(widgets::list(pool, board.id).await.unwrap().is_empty());
}

#[tokio::test]
async fn leaving_levels_rebuilds_the_same_definition_for_admin_and_author() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin, project, folder) = setup(pool).await;
    let board = fixtures::dashboard(pool, folder.id, "Daily").await;
    let role = roles::role(pool, "Authors", &[(folder.id, true)], &[project.id]).await;
    let (_, author) = roles::holder(pool, "author@example.test", role).await;
    let mut body = pivot(project.id);
    let input = generated(body.clone());
    let flat = generate_sql(input.builder.as_ref().unwrap()).unwrap();
    assert_ne!(input.sql_query, flat);
    body["visual_config"]["pivot_levels"] = Value::Null;
    for cookie in [&admin, &author] {
        let card = widgets::create(pool, board.id, &input).await.unwrap();
        let path = format!("{WIDGETS}/{}", card.id);
        let sent = call(&state, Method::PUT, &path, cookie, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        let stored = widgets::get_with_builder(pool, card.id)
            .await
            .unwrap()
            .widget;
        assert_eq!(stored.sql_query, flat);
        assert_eq!(stored.builder, input.builder);
        assert!(stored.visual_config.pivot_levels.is_none());
    }
}

#[tokio::test]
async fn an_appearance_edit_cannot_change_the_measure_or_remove_a_scope() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let project = fixtures::project(pool, "sales", true).await;
    let folder = fixtures::folder(pool, "Sales", 0).await;
    let board = fixtures::dashboard(pool, folder.id, "Daily").await;
    let role = roles::role(pool, "Layout", &[(folder.id, true)], &[]).await;
    let (_, cookie) = roles::holder(pool, "layout@example.test", role).await;
    for (mut body, field, value) in [
        (pivot(project.id), "y", json!(["sales"])),
        (pivot(project.id), "pivot_levels", Value::Null),
        (period(project.id), "period", Value::Null),
    ] {
        let input = generated(body.clone());
        let card = widgets::create(pool, board.id, &input).await.unwrap();
        let path = format!("{WIDGETS}/{}", card.id);
        body["visual_config"][field] = value;
        let sent = call(&state, Method::PUT, &path, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        let stored = widgets::get(pool, card.id).await.unwrap().widget;
        assert_eq!(stored.visual_config, input.visual_config);
        assert_eq!(stored.sql_query, input.sql_query);
    }
}

#[tokio::test]
async fn scheduled_boards_refuse_generated_cards_before_source_discovery() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie, project, folder) = setup(pool).await;
    let board = fixtures::dashboard(pool, folder.id, "Daily").await;
    locks::schedule_on(pool, board.id, admin.id).await;
    for (mut body, code) in [
        (period(project.id), "board_shared"),
        (pivot(project.id), "pivot_mailed"),
    ] {
        body["dashboard_id"] = json!(board.id);
        let sent = call(&state, Method::POST, WIDGETS, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({"code":code}));
    }
    assert!(widgets::list(pool, board.id).await.unwrap().is_empty());
}

#[tokio::test]
async fn question_creation_and_promotion_reject_board_only_content() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie, project, folder) = setup(pool).await;
    let filters = crate::query::unattended::branch_filters(project.id, true);
    let board = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    let mut daily = period(project.id);
    let input = generated(daily.clone());
    daily["sql_query"] = json!(input.sql_query);
    let payload = question(daily, folder.id);
    let sent = call(&state, Method::POST, QUESTIONS, &cookie, Some(payload))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    let series = widgets::create(pool, board.id, &input).await.unwrap();
    let child = fixtures::sql_widget(pool, board.id, project.id, "SELECT {{city}}").await;
    let rows =
        fixtures::rows_widget(pool, board.id, project.id, "SELECT 1", "SELECT {{city}}").await;
    for card in [series, child, rows] {
        let path = format!("{WIDGETS}/{}/question", card.id);
        let payload = json!({"folder_id":folder.id});
        let sent = call(&state, Method::POST, &path, &cookie, Some(payload))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{sent:?}");
        let kept = widgets::get(pool, card.id).await.unwrap();
        assert!(kept.widget.question.is_none());
    }
    let plain = fixtures::sql_widget(pool, board.id, project.id, "SELECT 1").await;
    let path = format!("{WIDGETS}/{}/question", plain.id);
    let payload = json!({"folder_id":folder.id});
    let sent = call(&state, Method::POST, &path, &cookie, Some(payload))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
}

#[tokio::test]
async fn a_matching_board_filter_cannot_hide_a_linked_child_from_placement_checks() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie, project, folder) = setup(pool).await;
    let filters = crate::query::unattended::branch_filters(project.id, true);
    let plain = vec![fixtures::text_filter("city")];
    let board = fixtures::dashboard_with_filters(pool, folder.id, plain).await;
    let card = fixtures::sql_widget(pool, board.id, project.id, "SELECT {{city}}").await;
    questions::save_card(pool, card.id, folder.id, &filters[1..])
        .await
        .unwrap();
    let held = widgets::get(pool, card.id).await.unwrap().widget;
    let body = json!({
        "dashboard_id":board.id,"question_id":held.question.unwrap().id,
        "position":1,"width":6,"height":2
    });
    let denied = call(&state, Method::POST, WIDGETS, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(denied.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(widgets::list(pool, board.id).await.unwrap().len(), 1);
}

#[tokio::test]
async fn missing_and_withdrawn_metric_references_never_allow_conversion_or_sql_edits() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie, project, folder) = setup(pool).await;
    let board = fixtures::dashboard(pool, folder.id, "Daily").await;
    let mut marker = generated(period(project.id));
    marker.sql_query.clear();
    marker.builder = None;
    marker.visual_config = Default::default();
    let card = widgets::create(pool, board.id, &marker).await.unwrap();
    let edit = json!({
        "title":"Replaced","chart_type":"kpi","sql_query":"SELECT 1",
        "visual_config":{"x":null,"y":[]},"project_id":project.id,
        "position":0,"width":6,"height":1
    });
    let path = format!("{WIDGETS}/{}", card.id);
    let promote = json!({"folder_id":folder.id});
    for expected in [StatusCode::CONFLICT, StatusCode::FORBIDDEN] {
        if expected == StatusCode::FORBIDDEN {
            withdrawn_metric(pool, &card, folder.id).await;
        }
        for (method, url, payload) in [
            (Method::PUT, path.clone(), edit.clone()),
            (Method::POST, format!("{path}/question"), promote.clone()),
        ] {
            let sent = call(&state, method, &url, &cookie, Some(payload))
                .await
                .unwrap();
            assert_eq!(sent.status, expected, "{sent:?}");
        }
        assert_eq!(widgets::get(pool, card.id).await.unwrap().widget, card);
    }
}

async fn withdrawn_metric(pool: &SqlitePool, card: &Widget, folder: i64) {
    let project = card.project_id.unwrap();
    let source = fixtures::widget(pool, card.dashboard_id, project, "Sales", 1).await;
    questions::save_card(pool, source.id, folder, &[])
        .await
        .unwrap();
    let model: i64 = sqlx::query_scalar(
        r#"INSERT INTO catalog_models (question_id, project_id, revision, definition_json)
           SELECT question_id, ?, 1, '{"fields":[{}]}' FROM widgets WHERE id = ? RETURNING id"#,
    )
    .bind(project)
    .bind(source.id)
    .fetch_one(pool)
    .await
    .unwrap();
    let metric: i64 = sqlx::query_scalar(
        "INSERT INTO catalog_metrics (model_id, revision, name, formula_json)
         VALUES (?, 1, 'Net', '{}') RETURNING id",
    )
    .bind(model)
    .fetch_one(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO metric_uses (widget_id, metric_id, bindings_json) VALUES (?, ?, '{}')",
    )
    .bind(card.id)
    .bind(metric)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query("UPDATE catalog_metrics SET active = 0 WHERE id = ?")
        .bind(metric)
        .execute(pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn a_shared_question_cannot_become_a_pivot_under_a_paused_report_or_alert() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie, project, folder) = setup(pool).await;
    for channel in ["alert", "report"] {
        let board = fixtures::dashboard(pool, folder.id, channel).await;
        let card = fixtures::sql_widget(pool, board.id, project.id, "SELECT 1").await;
        questions::save_card(pool, card.id, folder.id, &[])
            .await
            .unwrap();
        let held = widgets::get(pool, card.id).await.unwrap().widget;
        let id = held.question.unwrap().id;
        if channel == "alert" {
            locks::alert_on(pool, card.id, admin.id).await;
        } else {
            locks::schedule_on(pool, board.id, admin.id).await;
        }
        let body = question(pivot(project.id), folder.id);
        let path = format!("{QUESTIONS}/{id}");
        let denied = call(&state, Method::PUT, &path, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(denied.body, json!({"code":"pivot_mailed"}));
        assert_eq!(
            questions::get(pool, id).await.unwrap().sql_query,
            "SELECT 1"
        );
    }
}
