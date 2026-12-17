use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::{sessions, trash, users};
use serde_json::{Value, json};
use sqlx::types::chrono::Utc;
use std::time::Duration;

use crate::auth::stored_id;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, locks, roles, signed_in};

struct World {
    _dir: tempfile::TempDir,
    state: AppState,
    writer: String,
    user: i64,
    admin: i64,
    edit: Value,
}

impl World {
    async fn new() -> Self {
        let (dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let admin = signed_in(pool, "admin@x.com", Role::Admin, 3600)
            .await
            .unwrap()
            .0
            .id;
        let project = fixtures::project(pool, "sales", true).await.id;
        let questions = fixtures::folder(pool, "Questions", 0).await.id;
        let boards = fixtures::folder(pool, "Boards", 1).await.id;
        let private = fixtures::folder(pool, "Private", 2).await.id;
        let role = roles::role(pool, "Writer", &[(questions, true), (boards, true)], &[]).await;
        let (user, writer) = roles::holder(pool, "writer@x.com", role).await;
        let id: i64 = sqlx::query_scalar(
            "INSERT INTO questions_all(folder_id, project_id, title, chart_type, sql_query, visual_config_json) \
             VALUES (?, ?, 'Orders', 'line', 'SELECT secret_field', '{\"x\":null,\"y\":[],\"money\":[]}') RETURNING id",
        )
        .bind(questions)
        .bind(project)
        .fetch_one(pool)
        .await
        .unwrap();
        for (folder, name) in [
            (boards, "Overview"),
            (boards, "Visible"),
            (private, "Secret"),
            (boards, "Trash"),
        ] {
            let board = fixtures::dashboard(pool, folder, name).await;
            sqlx::query("INSERT INTO widgets(dashboard_id, question_id) VALUES (?, ?)")
                .bind(board.id)
                .bind(id)
                .execute(pool)
                .await
                .unwrap();
            if name == "Trash" {
                trash::trash_dashboard(pool, board.id).await.unwrap();
            }
        }
        let edit = json!({"question_id":id, "dashboard_id":1, "draft":{
            "version":1, "question":{"title":"Sales","chart_type":"bar"},
            "dashboard":{"description":"Monthly orders"}
        }});
        Self {
            _dir: dir,
            state,
            writer,
            user: user.id,
            admin,
            edit,
        }
    }

    async fn post(&self, cookie: &str, action: &str, data: &Value) -> Sent {
        let url = format!("/api/v1/admin/edits/{action}");
        call(&self.state, Method::POST, &url, cookie, Some(data.clone()))
            .await
            .unwrap()
    }

    async fn preview(&self) -> Value {
        let result = self.post(&self.writer, "preview", &self.edit).await;
        assert_eq!(result.status, StatusCode::OK, "{result:?}");
        result.body
    }

    async fn approval(&self) -> Value {
        let preview = self.preview().await;
        json!({"review_id":preview["review_id"], "edit":preview["edit"]})
    }

    async fn apply(&self, data: &Value) -> StatusCode {
        self.post(&self.writer, "apply", data).await.status
    }

    async fn values(&self) -> (String, String, String, String) {
        sqlx::query_as("SELECT q.title, q.chart_type, q.sql_query, d.description FROM questions_all q, dashboards_all d WHERE d.id = 1")
            .fetch_one(&self.state.pool).await.unwrap()
    }

    async fn expire(&self) {
        self.change(
            "UPDATE sessions SET edit_reviews_json = (SELECT json_group_array(\
            json_set(value, '$.expires_at', 0)) FROM json_each(edit_reviews_json))",
        )
        .await;
    }

    async fn change(&self, sql: &'static str) {
        sqlx::query(sql).execute(&self.state.pool).await.unwrap();
    }
}

#[tokio::test]
async fn preview_is_private_and_only_the_three_fields_change_after_approval() {
    let w = World::new().await;
    let original = w.values().await;
    w.change("INSERT INTO widgets(dashboard_id, question_id) VALUES (3, 1)")
        .await;
    let preview = w.preview().await;
    assert_eq!(
        preview["before"],
        json!({
            "title":"Orders", "chart_type":"line", "dashboard_title":"Overview", "description":"",
            "dashboards":[{"id":1,"title":"Overview"},{"id":2,"title":"Visible"}],
            "hidden_dashboards":1, "trashed_dashboards":1
        })
    );
    for secret in [
        "secret_field",
        "sql_query",
        "Secret",
        "Trash",
        "filters",
        "project_id",
    ] {
        assert!(!preview.to_string().contains(secret));
    }
    assert_eq!(w.values().await, original);
    let approval = json!({"review_id":preview["review_id"],"edit":w.edit});
    assert_eq!(w.apply(&approval).await, StatusCode::NO_CONTENT);
    assert_eq!(
        w.values().await,
        (
            "Sales".into(),
            "bar".into(),
            original.2,
            "Monthly orders".into()
        )
    );
    assert!(w.preview().await["review_id"].is_null());
    w.change("UPDATE questions_all SET title = 'Later'").await;
    assert_eq!(w.apply(&approval).await, StatusCode::NO_CONTENT);
    assert_eq!(w.values().await.0, "Later");
}

#[tokio::test]
async fn review_is_bound_to_one_browser_session_and_exact_targets_and_content() {
    let w = World::new().await;
    let original = w.values().await;
    let approved = w.approval().await;
    for (value, status) in [
        ("mcp.integration", StatusCode::FORBIDDEN),
        ("other-browser", StatusCode::CONFLICT),
    ] {
        sessions::create(
            &w.state.pool,
            &stored_id(value),
            w.user,
            Utc::now().naive_utc() + Duration::from_secs(3600),
        )
        .await
        .unwrap();
        let cookie = format!("mijhar_session={value}");
        assert_eq!(w.post(&cookie, "apply", &approved).await.status, status);
    }
    for (path, value) in [
        ("/edit/dashboard_id", json!(2)),
        ("/edit/draft/question/title", json!("Changed")),
    ] {
        let mut other = approved.clone();
        *other.pointer_mut(path).unwrap() = value;
        assert_eq!(w.apply(&other).await, StatusCode::CONFLICT);
    }
    let discard = json!({"review_id":approved["review_id"]});
    assert_eq!(
        w.post(&w.writer, "discard", &discard).await.status,
        StatusCode::NO_CONTENT
    );
    assert_eq!(w.apply(&approved).await, StatusCode::CONFLICT);
    let expired = w.approval().await;
    w.expire().await;
    assert_eq!(w.apply(&expired).await, StatusCode::CONFLICT);
    assert_eq!(w.values().await, original);
}

#[tokio::test]
async fn stale_content_and_a_hidden_replacement_with_the_same_count_are_conflicts() {
    let w = World::new().await;
    w.change("INSERT INTO dashboards_all(folder_id, title) VALUES (3, 'Secret')")
        .await;
    for sql in [
        "UPDATE questions_all SET sql_query = 'SELECT another_field'",
        "UPDATE dashboards_all SET description = 'Changed' WHERE id = 1",
        "UPDATE widgets SET dashboard_id = 5 WHERE dashboard_id = 3",
        "UPDATE widgets SET position = 5 WHERE dashboard_id = 2",
        "UPDATE dashboards_all SET title = 'Renamed' WHERE id = 2",
        "DELETE FROM widgets WHERE dashboard_id = 1",
    ] {
        let approval = w.approval().await;
        w.change(sql).await;
        let current = w.values().await;
        assert_eq!(w.apply(&approval).await, StatusCode::CONFLICT, "{sql}");
        assert_eq!(w.values().await, current);
    }
}

#[tokio::test]
async fn rechecks_both_grants_locks_and_live_targets() {
    for case in ["question", "dashboard", "link", "alert", "trash"] {
        let w = World::new().await;
        let approval = w.approval().await;
        let pool = &w.state.pool;
        let expected = match case {
            "link" => {
                locks::public_link(pool, 1, w.admin).await;
                StatusCode::FORBIDDEN
            }
            "alert" => {
                locks::alert_on(pool, 3, w.admin).await;
                StatusCode::FORBIDDEN
            }
            "trash" => {
                trash::trash_dashboard(pool, 1).await.unwrap();
                StatusCode::NOT_FOUND
            }
            _ => {
                let role = roles::role(
                    pool,
                    "Limited",
                    &[(1, case != "question"), (2, case != "dashboard")],
                    &[],
                )
                .await;
                users::update(pool, w.user, role, true).await.unwrap();
                StatusCode::FORBIDDEN
            }
        };
        assert_eq!(w.apply(&approval).await, expected, "{case}");
        assert_eq!(
            w.post(&w.writer, "preview", &w.edit).await.status,
            expected,
            "{case}"
        );
        assert_eq!(w.values().await.0, "Orders");
    }
}

#[tokio::test]
async fn rejects_unknown_fields_incompatible_charts_and_hidden_destinations() {
    let w = World::new().await;
    for (path, field, bad) in [
        ("", "approve", json!(true)),
        ("/draft", "version", json!(2)),
        ("/draft/question", "id", json!(1)),
        ("/draft/question", "sql_query", json!("SELECT 1")),
        ("/draft/question", "title", json!("Bad\nname")),
        ("/draft/question", "chart_type", json!("gauge")),
        ("/draft/dashboard", "filters", json!([])),
        ("/draft/dashboard", "description", json!("x".repeat(241))),
    ] {
        let mut data = w.edit.clone();
        data.pointer_mut(path).unwrap()[field] = bad;
        assert_eq!(
            w.post(&w.writer, "preview", &data).await.status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    let mut data = w.edit.clone();
    data["dashboard_id"] = json!(3);
    assert_eq!(
        w.post(&w.writer, "preview", &data).await.status,
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn a_failed_second_write_rolls_back_the_receipt_and_a_race_commits_only_once() {
    let w = World::new().await;
    let first = w.approval().await;
    let second = w.approval().await;
    let original = w.values().await;
    w.change("CREATE TRIGGER refuse BEFORE UPDATE ON dashboards_all BEGIN SELECT RAISE(ABORT, 'fixture'); END").await;
    assert_eq!(w.apply(&first).await, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(w.values().await, original);
    w.change("DROP TRIGGER refuse").await;
    let (a, b) = tokio::join!(w.apply(&first), w.apply(&second));
    assert!(matches!(
        (a, b),
        (StatusCode::NO_CONTENT, StatusCode::CONFLICT)
            | (StatusCode::CONFLICT, StatusCode::NO_CONTENT)
    ));
    assert_eq!(w.values().await.0, "Sales");
}

#[tokio::test]
async fn bounds_outstanding_reviews_and_reclaims_expired_ones() {
    let w = World::new().await;
    for _ in 0..16 {
        w.preview().await;
    }
    let full = w.post(&w.writer, "preview", &w.edit).await;
    assert_eq!(full.status, StatusCode::CONFLICT);
    // Fill the global allowance in other sessions. This browser has room.
    w.change(
        "WITH RECURSIVE copies(n) AS (VALUES(1) UNION ALL SELECT n + 1 FROM copies WHERE n < 64) \
        INSERT INTO sessions(id,user_id,expires_at,edit_reviews_json) \
        SELECT 'fixture-' || n, user_id, expires_at, edit_reviews_json FROM copies, sessions \
        WHERE edit_reviews_json <> '[]'",
    )
    .await;
    w.change("UPDATE sessions SET edit_reviews_json = '[]' WHERE id NOT LIKE 'fixture-%'")
        .await;
    let full = w.post(&w.writer, "preview", &w.edit).await;
    assert_eq!(full.status, StatusCode::CONFLICT);
    w.expire().await;
    w.preview().await;
    let remaining: i64 =
        sqlx::query_scalar("SELECT sum(json_array_length(edit_reviews_json)) FROM sessions")
            .fetch_one(&w.state.pool)
            .await
            .unwrap();
    assert_eq!(remaining, 1);
}

#[tokio::test]
async fn a_description_only_edit_does_not_rewrite_the_question() {
    let mut w = World::new().await;
    w.edit["draft"]["question"] = json!({"title":"Orders", "chart_type":"line"});
    w.change("CREATE TRIGGER refuse BEFORE UPDATE ON questions_all BEGIN SELECT RAISE(ABORT, 'fixture'); END").await;
    let approval = w.approval().await;
    assert_eq!(w.apply(&approval).await, StatusCode::NO_CONTENT);
    assert_eq!(w.values().await.3, "Monthly orders");
}

#[tokio::test]
async fn hidden_placement_with_a_second_protected_source_blocks_both_steps() {
    let w = World::new().await;
    let applied = w.approval().await;
    assert_eq!(w.apply(&applied).await, StatusCode::NO_CONTENT);
    w.change("UPDATE questions_all SET title='Orders'").await;
    let approval = w.approval().await;
    let second = fixtures::project(&w.state.pool, "secondary", true).await.id;
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(second)
        .execute(&w.state.pool)
        .await
        .unwrap();
    fixtures::widget(&w.state.pool, 3, second, "Other", 1).await;
    assert_eq!(w.apply(&applied).await, StatusCode::FORBIDDEN);
    assert_eq!(w.apply(&approval).await, StatusCode::FORBIDDEN);
    assert_eq!(
        w.post(&w.writer, "preview", &w.edit).await.status,
        StatusCode::FORBIDDEN
    );
    let title: String = sqlx::query_scalar("SELECT title FROM questions_all WHERE id=1")
        .fetch_one(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(title, "Orders");
}

#[tokio::test]
async fn protected_edit_binds_revision_and_rechecks_private_folder_viewers() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let role = roles::role(pool, "Full", &[(1, true), (2, true)], &[1]).await;
    users::update(pool, w.user, role, true).await.unwrap();
    w.change("INSERT INTO field_sources(project_id,source_revision) VALUES (1,1)")
        .await;
    sqlx::query("INSERT INTO role_field_scopes VALUES (?,1,'all',NULL)")
        .bind(role)
        .execute(pool)
        .await
        .unwrap();
    let approval = w.approval().await;
    w.change("UPDATE field_state SET revision=revision+1").await;
    assert_eq!(w.apply(&approval).await, StatusCode::CONFLICT);
    let approval = w.approval().await;
    let viewer = roles::role(pool, "Private reader", &[(3, false)], &[]).await;
    roles::holder(pool, "reader@example.org", viewer).await;
    assert_eq!(w.apply(&approval).await, StatusCode::FORBIDDEN);
    assert_eq!(
        w.post(&w.writer, "preview", &w.edit).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(w.values().await.0, "Orders");
}
