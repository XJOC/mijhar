//! What is in the trash still holds its folder and its database, moves with
//! its folder under the SQL lock, and is deleted for good with what hangs on
//! it.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::trash::{self, Kind};
use bi_store::repos::widgets::{self, WidgetInput};
use serde_json::json;

use super::{World, locked, purge_uri, send, world};
use crate::test_support::{call, fixtures, locks, roles};

impl World {
    /// A saved question in `folder`.
    async fn question(&self, folder: i64, title: &str) -> i64 {
        let input = QuestionInput {
            folder_id: folder,
            project_id: self.database,
            title: title.to_owned(),
            chart_type: ChartType::Table,
            sql_query: "SELECT 1".to_owned(),
            builder: None,
            rows_sql: None,
            visual_config: VisualConfig::default(),
            filters: Vec::new(),
        };
        questions::create(&self.state.pool, &input)
            .await
            .unwrap()
            .id
    }
}

async fn count(w: &World, sql: &'static str) -> i64 {
    sqlx::query_scalar(sql)
        .fetch_one(&w.state.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn a_folder_and_a_database_with_only_trashed_things_are_not_empty() {
    let w = world().await;
    let (board, _) = w.board(w.mine, "d").await;
    let question = w.question(w.theirs, "q").await;
    w.trash(board).await;
    trash::trash_question(&w.state.pool, question)
        .await
        .unwrap();

    let not_empty = json!({ "code": "not_empty" });
    for uri in [
        format!("/api/v1/admin/folders/{}", w.mine),
        format!("/api/v1/admin/folders/{}", w.theirs),
        format!("/api/v1/admin/projects/{}", w.database),
    ] {
        let sent = send(&w.state, Method::DELETE, &uri, &w.admin_cookie).await;
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::CONFLICT, not_empty.clone()),
            "{uri}"
        );
    }
    // Deleted for good, nothing holds them.
    for uri in [
        purge_uri("dashboard", board),
        purge_uri("question", question),
    ] {
        let sent = send(&w.state, Method::DELETE, &uri, &w.admin_cookie).await;
        assert_eq!(sent.status, StatusCode::NO_CONTENT, "{uri}");
    }
    for uri in [
        format!("/api/v1/admin/folders/{}", w.mine),
        format!("/api/v1/admin/projects/{}", w.database),
    ] {
        let sent = send(&w.state, Method::DELETE, &uri, &w.admin_cookie).await;
        assert_eq!(sent.status, StatusCode::NO_CONTENT, "{uri}");
    }
}

/// A folder moves with what is in the trash, which may be restored there, so
/// its SQL locks the move as live SQL does.
#[tokio::test]
async fn moving_a_folder_is_held_by_sql_in_the_trash() {
    let w = world().await;
    let pool = &w.state.pool;
    let other = fixtures::project(pool, "other", true).await.id;
    // A builder of the project, who does not use "other".
    let role = roles::role(pool, "Movers", &[(w.mine, true)], &[w.database]).await;
    let (_user, mover) = roles::holder(pool, "m@x.com", role).await;
    let from = fixtures::subfolder(pool, w.mine, "from", 0).await.id;
    let to = fixtures::subfolder(pool, w.mine, "to", 1).await.id;
    let held = fixtures::subfolder(pool, from, "held", 0).await.id;
    let asked = fixtures::subfolder(pool, from, "asked", 1).await.id;

    let dashboard = fixtures::dashboard(pool, held, "d").await.id;
    fixtures::widget(pool, dashboard, other, "theirs", 0).await;
    trash::trash_dashboard(pool, dashboard).await.unwrap();
    let input = QuestionInput {
        folder_id: asked,
        project_id: other,
        title: "q".to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        builder: None,
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: Vec::new(),
    };
    let question = questions::create(pool, &input).await.unwrap().id;
    trash::trash_question(pool, question).await.unwrap();

    for (folder, name) in [(held, "held"), (asked, "asked")] {
        let uri = format!("/api/v1/admin/folders/{folder}");
        let body = json!({ "parent_id": to, "name": name, "sort_order": 0 });
        let sent = call(&w.state, Method::PUT, &uri, &mover, Some(body))
            .await
            .unwrap();
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::FORBIDDEN, locked()),
            "{name}"
        );
    }
}

#[tokio::test]
async fn deleting_for_good_takes_what_hangs_on_a_dashboard_and_keeps_saved_questions() {
    let w = world().await;
    let pool = &w.state.pool;
    let (board, card) = w.board(w.mine, "d").await;
    let saved = w.question(w.mine, "saved").await;
    widgets::create(pool, board, &WidgetInput::placing(saved, None, 1, 2, 2))
        .await
        .unwrap();
    locks::public_link(pool, board, w.admin).await;
    locks::alert_on(pool, card, w.admin).await;
    locks::schedule_on(pool, board, w.admin).await;
    bi_store::repos::favorites::add(pool, w.admin, board)
        .await
        .unwrap();
    w.trash(board).await;

    let uri = purge_uri("dashboard", board);
    let sent = send(&w.state, Method::DELETE, &uri, &w.admin_cookie).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);

    for table in [
        "SELECT COUNT(*) FROM dashboards_all",
        "SELECT COUNT(*) FROM widgets",
        "SELECT COUNT(*) FROM public_links",
        "SELECT COUNT(*) FROM report_schedules",
        "SELECT COUNT(*) FROM report_recipients",
        "SELECT COUNT(*) FROM alerts",
        "SELECT COUNT(*) FROM alert_recipients",
        "SELECT COUNT(*) FROM favorites",
    ] {
        assert_eq!(count(&w, table).await, 0, "{table}");
    }
    // The card's own question went, the saved one stayed.
    assert_eq!(count(&w, "SELECT COUNT(*) FROM questions_all").await, 1);
    assert!(questions::get(pool, saved).await.is_ok());
    assert!(
        trash::folder_of(pool, Kind::Dashboard, board)
            .await
            .is_err()
    );
}
