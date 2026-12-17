use super::*;
use crate::error::AppError;
use crate::mail::config::MailConfig;
use crate::reports::load;
use crate::test_support::{self, call, signed_in};
use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::reports::{Cadence, ReportInput, Weekdays};

async fn protect(pool: &sqlx::SqlitePool, project: i64) {
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
}

async fn schedule(
    pool: &sqlx::SqlitePool,
    user: i64,
    board: i64,
    hidden: Vec<i64>,
) -> stored::Report {
    let input = ReportInput {
        dashboard_id: board,
        name: "Private report".into(),
        cadence: Cadence::Weekly,
        weekdays: Weekdays::from_days(&[0]).unwrap(),
        month_day: None,
        hour: 8,
        filters: Default::default(),
        hidden_widgets: hidden,
        paused: false,
        next_run_at: at(DUE),
        recipients: vec![user],
    };
    stored::create(pool, &input, user).await.unwrap()
}

#[tokio::test]
async fn excluded_card_blocks_loading_and_every_trigger_before_a_run_opens() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    fixtures::widget(pool, board, main, "Shown", 0).await;
    let hidden = fixtures::widget(pool, board, other, "Hidden", 1).await.id;
    let report = schedule(pool, admin.id, board, vec![hidden]).await;
    assert_eq!(load(pool, board, &[hidden]).await.unwrap().cards.len(), 1);
    protect(pool, other).await;
    assert!(matches!(
        load(pool, board, &[hidden]).await,
        Err(AppError::Forbidden)
    ));
    for trigger in [RunTrigger::Retry, RunTrigger::Schedule, RunTrigger::Manual] {
        assert!(matches!(
            begin(&state, &report, trigger, at(DUE)).await,
            Err(AppError::Forbidden)
        ));
    }
    assert!(stored::runs(pool, report.id, 10).await.unwrap().is_empty());
}

#[tokio::test]
async fn changed_revision_while_waiting_drops_even_an_unprotected_run_without_retry() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let project = fixtures::project(pool, "main", true).await.id;
    fixtures::widget(pool, board, project, "Shown", 0).await;
    let report = schedule(pool, admin.id, board, vec![]).await;
    let loaded = load(pool, board, &[]).await.unwrap();
    let run = begin(&state, &report, RunTrigger::Retry, at(DUE))
        .await
        .unwrap();
    sqlx::query("UPDATE field_state SET revision = revision + 2 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    assert!(matches!(
        loaded.recheck(pool).await,
        Err(AppError::Forbidden)
    ));
    let mail = MailConfig::parse(
        Some("smtp://mail.invalid"),
        None,
        None,
        Some("sender@example.test"),
    )
    .unwrap()
    .unwrap();
    let turn = state.mail_turn.take().await.unwrap();
    execute(
        &state,
        &mail,
        &turn,
        &report,
        (run, RunTrigger::Retry),
        at(DUE),
    )
    .await
    .unwrap();
    let result = &stored::runs(pool, report.id, 1).await.unwrap()[0];
    assert_eq!(result.error_code.as_deref(), Some("forbidden"));
    assert!(result.failed_widgets.is_empty());
    assert_eq!(result.sent_count, 0);
    assert_eq!(stored::get(pool, report.id).await.unwrap().retry_at, None);
}

#[tokio::test]
async fn protected_filter_hides_both_names_but_recipients_can_still_leave() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let main = fixtures::project(pool, "main", true).await.id;
    let other = fixtures::project(pool, "other", true).await.id;
    let filter = fixtures::values_filter("region", other, "SELECT 1");
    let board = fixtures::dashboard_with_filters(pool, folder, vec![filter])
        .await
        .id;
    let card = fixtures::widget(pool, board, main, "Shown", 0).await;
    let report = schedule(pool, admin.id, board, vec![]).await;
    let input = AlertInput {
        widget_id: card.id,
        name: "Private alert".into(),
        value: bi_store::json_fields::AlertValue::Card(Default::default()),
        op: Op::Gt,
        limit: Some("1".into()),
        filters: Default::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: at(DUE),
        recipients: vec![admin.id],
    };
    let alert = alerts::create(pool, &input, admin.id).await.unwrap();
    protect(pool, other).await;
    assert!(matches!(
        load(pool, board, &[]).await,
        Err(AppError::Forbidden)
    ));
    for (kind, id) in [("alerts", alert.id), ("schedules", report.id)] {
        let uri = format!("/api/v1/{kind}/{id}/leave");
        let seen = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(seen.status, StatusCode::OK);
        assert_eq!(seen.body, serde_json::json!({"name": ""}));
        let left = call(&state, Method::POST, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(left.status, StatusCode::NO_CONTENT);
    }
    assert!(
        stored::recipients(pool, report.id).await.unwrap()[0]
            .left_at
            .is_some()
    );
    assert!(
        alerts::recipients(pool, alert.id).await.unwrap()[0]
            .left_at
            .is_some()
    );
}

#[tokio::test]
async fn delivery_rechecks_the_recipient_and_revision_before_each_message() {
    use crate::reports::run::check_recipient;
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let project = fixtures::project(pool, "main", true).await.id;
    fixtures::widget(pool, board, project, "Shown", 0).await;
    let report = schedule(pool, admin.id, board, vec![]).await;
    let loaded = load(pool, board, &[]).await.unwrap();
    let target = crate::mail::Target {
        user_id: admin.id,
        name: admin.name,
        email: admin.email,
    };
    let check = || check_recipient(&state, &report, &loaded, &target);
    check().await.unwrap();
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    assert!(matches!(check().await, Err(AppError::Forbidden)));
    stored::leave(pool, report.id, target.user_id)
        .await
        .unwrap();
    assert!(matches!(check().await, Err(AppError::RecipientForbidden)));
}

#[tokio::test]
async fn queued_run_finishes_without_clearing_a_newer_retry() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let admin = fixtures::user(pool, "admin@example.test", "Admin", Role::Admin)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let report = schedule(pool, admin.id, board, vec![]).await;
    let trigger = RunTrigger::Schedule;
    let run = begin(&state, &report, trigger, at(DUE)).await.unwrap();
    let mail = MailConfig::parse(
        Some("smtp://mail.invalid"),
        None,
        None,
        Some("sender@example.test"),
    )
    .unwrap()
    .unwrap();
    let held = state.mail_turn.take().await.unwrap();
    let queued = async {
        let turn = state.mail_turn.take().await.unwrap();
        execute(&state, &mail, &turn, &report, (run, trigger), at(DUE)).await
    };
    let change = async {
        let mut tx = pool.begin().await.unwrap();
        sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
            .execute(&mut *tx)
            .await
            .unwrap();
        sqlx::query("UPDATE report_schedules SET retry_at = ?, retry_attempt = 2 WHERE id = ?")
            .bind(at(DUE))
            .bind(report.id)
            .execute(&mut *tx)
            .await
            .unwrap();
        tx.commit().await.unwrap();
        drop(held);
    };
    let (result, ()) = tokio::join!(biased; queued, change);
    result.unwrap();
    let saved = stored::run(pool, report.id, run).await.unwrap();
    assert!(saved.finished_at.is_some());
    assert_eq!(saved.error_code.as_deref(), Some("forbidden"));
    assert_eq!((saved.sent_count, saved.recipient_count), (0, 0));
    let after = stored::get(pool, report.id).await.unwrap();
    assert_eq!((after.retry_at, after.retry_attempt), (Some(at(DUE)), 2));
}

async fn assert_widget_hit(
    state: &crate::state::AppState,
    cookie: &str,
    widget_id: i64,
    values: &crate::query::filters::FilterValues,
) {
    use serde_json::json;
    let uri = format!("/api/v1/widgets/{widget_id}/run");
    let response = call(
        state,
        Method::POST,
        &uri,
        cookie,
        Some(json!({"filters": values})),
    )
    .await
    .unwrap();
    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.body["rows"], json!([[731]]));
}

#[tokio::test]
async fn report_shares_a_filtered_widget_result_only_within_the_same_revision() {
    use crate::query::cache::Owner;
    use crate::query::filters::FilterValues;
    use crate::reports::blocks::{Body, Section};
    use crate::reports::gather::gather;
    use bi_engine::limits::Output;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    fixtures::grant_folder(pool, viewer.id, folder).await;
    let project_id = fixtures::project(pool, "report-cache", true).await.id;
    let dashboard_id =
        fixtures::dashboard_with_filters(pool, folder, vec![fixtures::text_filter("city")])
            .await
            .id;
    let widget_id = fixtures::widget(pool, dashboard_id, project_id, "Orders", 0)
        .await
        .id;
    let loaded = load(pool, dashboard_id, &[]).await.unwrap();
    let values = FilterValues::from([("city".into(), vec!["sample".into()])]);
    let owner = Owner {
        widget_id,
        dashboard_id,
        project_id,
    };
    let output = Output {
        chunks: vec![br#"{"columns":["n"],"rows":[[731]],"truncated":false}"#.to_vec()],
        rows: 1,
        truncated: false,
    };
    let (revision, key) = test_support::warm_widget(&state, owner, values.clone(), output).await;
    assert_eq!(revision, loaded.revision);
    assert_widget_hit(&state, &cookie, widget_id, &values).await;
    let report = gather(&state, &loaded, &values).await;
    assert!(matches!(report.sections.as_slice(),
        [Section::Card { body: Body::Table(table), .. }] if table.rows == [["731"]]
    ));

    fixtures::revoke_folder(pool, viewer.id, folder).await;
    fixtures::grant_folder(pool, viewer.id, folder).await;
    let stale = gather(&state, &loaded, &values).await;
    assert!(stale.all_failed());
    assert_eq!(stale.failed[0].code, "forbidden");
    let fresh = load(pool, dashboard_id, &[]).await.unwrap();
    assert_ne!(fresh.revision, revision);
    assert!(state.cache.get_at(revision, widget_id, &key).is_some());
    assert!(
        state
            .cache
            .get_at(fresh.revision, widget_id, &key)
            .is_none()
    );
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn logout_after_data_denies_the_draft_body() {
    use crate::auth::AdminAccess;
    use axum::extract::FromRequestParts;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, cookie) = signed_in(pool, "admin@example.invalid", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Folder", 0).await.id;
    let board = fixtures::dashboard(pool, folder, "Board").await.id;
    let channel = load(pool, board, &[]).await.unwrap();
    let request = test_support::api_request(
        Method::POST,
        "/api/v1/admin/schedules/test",
        Some(&cookie),
        None,
    );
    let AdminAccess(access) = AdminAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let target = crate::mail::Target::for_admin(&access);
    let check = || channel.check_test_step(&state, &target, &access);
    check().await.unwrap();
    let logout = test_support::call(&state, Method::POST, "/api/v1/auth/logout", &cookie, None)
        .await
        .unwrap();
    assert_eq!(logout.status, StatusCode::NO_CONTENT);
    target.check_admin(pool).await.unwrap();
    assert!(matches!(check().await, Err(AppError::Unauthenticated)));
}
