use axum::http::{Method, StatusCode};
use bi_store::models::{ChartType, Question, Role};
use bi_store::repos::{questions, trash, widgets::WidgetInput};
use serde_json::json;
use sqlx::SqlitePool;

use crate::test_support::{self, call, fixtures, signed_in};

async fn question_with_protected_filter(pool: &SqlitePool, user_id: i64) -> (Question, i64) {
    let library = fixtures::folder(pool, "Library", 0).await.id;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    fixtures::grant_folder(pool, user_id, library).await;
    fixtures::grant_database(pool, user_id, other).await;
    let q = questions::create(
        pool,
        &questions::QuestionInput {
            folder_id: library,
            project_id: main,
            title: "Orders".into(),
            chart_type: ChartType::Table,
            sql_query: "SELECT 1".into(),
            builder: None,
            rows_sql: None,
            visual_config: Default::default(),
            filters: vec![fixtures::values_filter("city", other, "SELECT 2")],
        },
    )
    .await
    .unwrap();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    (q, other)
}

#[tokio::test]
async fn second_source_guards_question_list_run_and_even_unknown_filter_names() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (q, other) = question_with_protected_filter(pool, user.id).await;
    let list = "/api/v1/questions";
    let uri = format!("{list}/{}", q.id);
    let read = async |path: &str| {
        call(&state, Method::GET, path, &cookie, None)
            .await
            .unwrap()
    };
    assert_eq!(read(list).await.body, json!([]));
    for suffix in ["", "/filters/city/values", "/filters/missing/values"] {
        assert_eq!(
            read(&format!("{uri}{suffix}")).await.status,
            StatusCode::FORBIDDEN
        );
    }
    for route in ["run", "export.csv", "export.xlsx", "export.json"] {
        let sent = call(
            &state,
            Method::POST,
            &format!("{uri}/{route}"),
            &cookie,
            Some(json!({"filters":{}})),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{route}");
    }
    assert!(fixtures::query_logs(pool).await.is_empty());

    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'all', NULL)")
        .bind(fixtures::role_id(pool, &format!("own {}", user.id)).await)
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(read(list).await.body[0]["id"], q.id);
    let page = read(&uri).await;
    assert_eq!(page.status, StatusCode::OK);
    assert_eq!(page.body["title"], "Orders");
    assert!(page.body.get("sql_query").is_none());
}

#[tokio::test]
async fn a_mixed_board_is_absent_from_references_and_counts_even_in_trash() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Library", 0).await.id;
    fixtures::grant_folder(pool, user.id, folder).await;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    let visible = fixtures::dashboard(pool, folder, "Visible").await.id;
    let card = fixtures::widget(pool, visible, main, "Shared", 0).await;
    questions::save_card(pool, card.id, folder, &[])
        .await
        .unwrap();
    let q = questions::list(pool, &[folder]).await.unwrap()[0].id;
    let mixed = fixtures::dashboard(pool, folder, "Hidden").await.id;
    questions::add_to_dashboard(pool, mixed, &WidgetInput::placing(q, None, 0, 2, 2), &[])
        .await
        .unwrap();
    fixtures::widget(pool, mixed, other, "Private", 1).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let read = async |path: &str| {
        call(&state, Method::GET, path, &cookie, None)
            .await
            .unwrap()
            .body
    };
    for trashed in [false, true] {
        if trashed {
            trash::trash_dashboard(pool, mixed).await.unwrap();
        }
        let page = read(&format!("/api/v1/questions/{q}")).await;
        assert_eq!(
            page["dashboards"],
            json!([{"id":visible,"folder_id":folder,"title":"Visible"}])
        );
        assert_eq!(page["hidden_dashboards"], 0);
        assert_eq!(page["trashed_dashboards"], 0);
        assert_eq!(read("/api/v1/questions").await[0]["dashboard_count"], 1);
    }
}
