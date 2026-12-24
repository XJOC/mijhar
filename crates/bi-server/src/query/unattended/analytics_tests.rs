use axum::http::{Method, StatusCode};
use bi_store::json_fields::{DashboardFilter, PublicFilters, VisualConfig};
use bi_store::models::{ChartType, Role, Widget};
use bi_store::repos::reports::{self, RunTrigger};
use bi_store::repos::{dashboards, locks, questions, widgets};
use serde_json::{Value, json};
use sqlx::SqlitePool;

use super::require_shareable;
use crate::mail::config::MailConfig;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, cards, fixtures, signed_in};

#[tokio::test]
async fn a_private_card_blocks_every_pin_even_if_the_draft_uses_only_its_neighbour() {
    let (_dir, state) = cards::state_with_mail(mail()).await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "orders", true).await;
    let folder = fixtures::folder(pool, "Orders", 0).await;
    for metric in [false, true] {
        let board = fixtures::dashboard_with_filters(pool, folder.id, dates()).await;
        let other = cards::widget_of(pool, board.id, project.id, ChartType::Kpi).await;
        let private = private_card(pool, board.id, project.id, folder.id, metric).await;
        assert!(require_shareable(pool, board.id).await.is_err());
        let path = format!("dashboards/{}/public-links", board.id);
        let link = post(&state, &cookie, &path, json!({"filters": {}})).await;
        assert_eq!(link.body, json!({"code":"invalid_input"}));
        for (route, body) in [
            ("alerts", alert(other.id, admin.id)),
            ("alerts", alert(private.id, admin.id)),
            ("schedules", schedule(board.id, admin.id, &[private.id])),
        ] {
            for suffix in ["", "/preview"] {
                let path = format!("{route}{suffix}");
                let result = post(&state, &cookie, &path, body.clone()).await;
                assert_eq!(result.status, StatusCode::UNPROCESSABLE_ENTITY, "{path}");
                assert_eq!(result.body, json!({"code":"invalid_input"}), "{path}");
            }
        }
        assert!(
            !locks::of_dashboard(pool, board.id)
                .await
                .unwrap()
                .has_pins()
        );
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
}

fn mail() -> MailConfig {
    MailConfig::parse(
        Some("smtp://mail.invalid"),
        None,
        None,
        Some("reports@example.test"),
    )
    .unwrap()
    .unwrap()
}

fn dates() -> Vec<DashboardFilter> {
    let mut start = fixtures::date_filter("first");
    start.range_to = Some("last".into());
    vec![start, fixtures::date_filter("last")]
}

async fn post(state: &AppState, cookie: &str, path: &str, body: Value) -> Sent {
    let uri = format!("/api/v1/admin/{path}");
    call(state, Method::POST, &uri, cookie, Some(body))
        .await
        .unwrap()
}

fn alert(widget: i64, user: i64) -> Value {
    json!({
        "widget_id": widget, "name": "Orders", "op": "gt", "limit": "1", "value": {},
        "frequency": "hourly", "repeat": "once", "filters": {}, "recipients": [user],
        "paused": true
    })
}

fn schedule(board: i64, user: i64, hidden: &[i64]) -> Value {
    json!({
        "dashboard_id": board, "name": "Weekly", "cadence": "weekly", "weekdays": [2],
        "hour": 8, "filters": {}, "hidden_widgets": hidden, "recipients": [user], "paused": true
    })
}

fn period() -> VisualConfig {
    serde_json::from_value(json!({
        "x":"day", "y":["amount"], "click":"off", "kpi_mode":"series",
        "period": {"from":"first", "to":"last", "time_zone":"UTC", "comparison":"previous",
                   "coverage_start":"2024-01-01", "coverage_end":"2025-12-31"}
    }))
    .unwrap()
}

async fn private_card(
    pool: &SqlitePool,
    board: i64,
    project: i64,
    folder: i64,
    metric: bool,
) -> Widget {
    let card = cards::widget_of(pool, board, project, ChartType::Kpi).await;
    let id = card.id;
    let mut input = fixtures::input_of(card);
    if metric {
        input.sql_query.clear();
    } else {
        input.visual_config = period();
    }
    let saved = widgets::update(pool, id, &input).await.unwrap();
    if metric {
        attach_metric(pool, id, project, folder).await;
    }
    saved
}

async fn attach_metric(pool: &SqlitePool, widget: i64, project: i64, folder: i64) {
    let source = questions::QuestionInput {
        folder_id: folder,
        project_id: project,
        title: "Source".into(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".into(),
        builder: None,
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: vec![],
    };
    let question = questions::create(pool, &source).await.unwrap();
    let model: i64 = sqlx::query_scalar(
        "INSERT INTO catalog_models (question_id, project_id, revision, definition_json)
         VALUES (?, ?, 1, ?) RETURNING id",
    )
    .bind(question.id)
    .bind(project)
    .bind(json!({"fields":[{"key":"day"}]}).to_string())
    .fetch_one(pool)
    .await
    .unwrap();
    let metric: i64 = sqlx::query_scalar(
        "INSERT INTO catalog_metrics (model_id, revision, name, formula_json)
         VALUES (?, 1, 'Sales', '{}') RETURNING id",
    )
    .bind(model)
    .fetch_one(pool)
    .await
    .unwrap();
    sqlx::query("INSERT INTO metric_uses (widget_id, metric_id, bindings_json) VALUES (?, ?, ?)")
        .bind(widget)
        .bind(metric)
        .bind(json!({"date_field":"day","from":"first","to":"last"}).to_string())
        .execute(pool)
        .await
        .unwrap();
    // Withdrawing the source must not remove the board's scope or channel locks.
    sqlx::query("UPDATE catalog_models SET active = 0 WHERE id = ?")
        .bind(model)
        .execute(pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn dashboard_edits_preserve_each_bound_pair_but_allow_unrelated_changes() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "orders", true).await;
    let folder = fixtures::folder(pool, "Orders", 0).await;
    for metric in [false, true] {
        let board = fixtures::dashboard_with_filters(pool, folder.id, dates()).await;
        let card = private_card(pool, board.id, project.id, folder.id, metric).await;
        let path = format!("/api/v1/admin/dashboards/{}", board.id);
        let edit = |filters| {
            let body = json!({
                "folder_id":folder.id, "title":"New title", "description":"", "filters":filters
            });
            call(&state, Method::PUT, &path, &cookie, Some(body))
        };
        let mut detached = dates();
        detached[0].range_to = None;
        let mut renamed = dates();
        renamed[0].name = "another".into();
        for broken in [vec![], detached, renamed] {
            let refused = edit(broken).await.unwrap();
            assert_eq!(refused.body, json!({"code":"filter_in_use"}));
            assert_eq!(dashboards::get(pool, board.id).await.unwrap(), board);
        }
        if !metric {
            let mut partial = dates();
            partial[0].default_values.push("2025-01-02".into());
            let mut inverted = partial.clone();
            inverted[1].default_values.push("2025-01-01".into());
            for defaults in [partial, inverted] {
                let denied = edit(defaults).await.unwrap();
                assert_eq!(denied.status, StatusCode::UNPROCESSABLE_ENTITY);
                assert_eq!(dashboards::get(pool, board.id).await.unwrap(), board);
            }
        }
        let mut kept = dates();
        kept[0].label = "Start".into();
        kept.push(fixtures::text_filter("region"));
        let saved = edit(kept).await.unwrap();
        assert_eq!(saved.status, StatusCode::OK, "{}", saved.body);
        if metric {
            sqlx::query("UPDATE metric_uses SET bindings_json = '{}' WHERE widget_id = ?")
                .bind(card.id)
                .execute(pool)
                .await
                .unwrap();
            assert_eq!(edit(vec![]).await.unwrap().status, StatusCode::OK);
        }
    }
}

#[tokio::test]
async fn only_mail_that_would_read_a_multilevel_pivot_is_blocked() {
    let (_dir, state) = cards::state_with_mail(mail()).await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "sales", true).await;
    let folder = fixtures::folder(pool, "Sales", 0).await;
    let board = fixtures::dashboard_with_filters(pool, folder.id, dates()).await;
    let other = cards::widget_of(pool, board.id, project.id, ChartType::Kpi).await;
    let pivot = cards::widget_of(pool, board.id, project.id, ChartType::Pivot).await;
    let id = pivot.id;
    let mut input = fixtures::input_of(pivot);
    input.visual_config = serde_json::from_value(json!({
        "x":"region", "y":["buyers"], "col_col":"channel", "click":"off",
        "pivot_levels":{"children":["city"],"measures":[{"as":"buyers","fn":"distinct"}]}
    }))
    .unwrap();
    widgets::update(pool, id, &input).await.unwrap();
    require_shareable(pool, board.id).await.unwrap();
    let mut watch = alert(id, admin.id);
    watch["value"] = json!({"column":"buyers","pick":"sum"});
    for (path, body) in [
        ("alerts", watch.clone()),
        ("schedules", schedule(board.id, admin.id, &[])),
    ] {
        let denied = post(&state, &cookie, path, body).await;
        assert_eq!(denied.body, json!({"code":"invalid_input"}));
    }
    for (path, body) in [
        ("alerts", alert(other.id, admin.id)),
        ("schedules", schedule(board.id, admin.id, &[id])),
    ] {
        let saved = post(&state, &cookie, path, body).await;
        assert_eq!(saved.status, StatusCode::CREATED, "{}", saved.body);
    }
    input.visual_config.pivot_levels = None;
    widgets::update(pool, id, &input).await.unwrap();
    let flat = post(&state, &cookie, "alerts", watch).await;
    assert_eq!(flat.status, StatusCode::CREATED, "{}", flat.body);
}

#[tokio::test]
async fn a_stored_public_link_cannot_open_or_run_after_the_board_becomes_private() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "orders", true).await;
    let folder = fixtures::folder(pool, "Orders", 0).await;
    let independent = fixtures::dashboard_with_filters(pool, folder.id, dates()).await;
    cards::widget_of(pool, independent.id, project.id, ChartType::Text).await;
    for position in 0..35 {
        fixtures::widget(pool, independent.id, project.id, "Ordinary", position).await;
    }
    for case in ["period", "metric", "linked"] {
        let board = fixtures::dashboard_with_filters(pool, folder.id, dates()).await;
        let other = cards::widget_of(pool, board.id, project.id, ChartType::Kpi).await;
        let path = format!("dashboards/{}/public-links", board.id);
        let link = post(&state, &cookie, &path, json!({"filters": {}})).await;
        assert_eq!(link.status, StatusCode::CREATED, "{}", link.body);
        let public = format!("/api/v1/public/{}", link.body["token"].as_str().unwrap());
        if case == "linked" {
            let filters = super::branch_filters(project.id, true);
            sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
                .bind(serde_json::to_string(&filters).unwrap())
                .bind(board.id)
                .execute(pool)
                .await
                .unwrap();
        } else {
            private_card(pool, board.id, project.id, folder.id, case == "metric").await;
        }
        let run = format!("{public}/widgets/{}/run", other.id);
        for (method, uri) in [(Method::GET, public), (Method::POST, run)] {
            let request = test_support::api_request(method, &uri, None, None);
            let result = test_support::send(&state, request).await.unwrap();
            assert_eq!(result.status, StatusCode::NOT_FOUND, "{case}");
            assert_eq!(result.body, json!({"code":"public_link_not_found"}));
        }
        require_shareable(pool, independent.id).await.unwrap();
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
    private_card(pool, independent.id, project.id, folder.id, false).await;
    assert!(require_shareable(pool, independent.id).await.is_err());
}

#[tokio::test]
async fn replay_checks_the_current_board_before_rendering_a_saved_run() {
    let (_dir, state) = cards::state_with_mail(mail()).await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "sales", true).await;
    let folder = fixtures::folder(pool, "Sales", 0).await;
    let board = fixtures::dashboard_with_filters(pool, folder.id, dates()).await;
    cards::widget_of(pool, board.id, project.id, ChartType::Table).await;
    let body = schedule(board.id, admin.id, &[]);
    let saved = post(&state, &cookie, "schedules", body).await;
    assert_eq!(saved.status, StatusCode::CREATED, "{}", saved.body);
    let id = saved.body["id"].as_i64().unwrap();
    let run = reports::start_run(
        pool,
        id,
        RunTrigger::Manual,
        crate::dates::now(),
        &PublicFilters::default(),
    )
    .await
    .unwrap();
    private_card(pool, board.id, project.id, folder.id, false).await;
    let uri = format!("/api/v1/admin/schedules/{id}/runs/{run}/html");
    let result = call(&state, Method::GET, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(result.body, json!({"code":"invalid_input"}));
    assert!(fixtures::query_logs(pool).await.is_empty());
}
