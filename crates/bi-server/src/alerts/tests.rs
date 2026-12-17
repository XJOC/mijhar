//! Checks and the scheduler where no project database is needed: a card
//! whose project cannot be reached or is not set up fails in a way the
//! rules say how to record. The checks that read a real number are in
//! `live_tests.rs`.

use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters};
use bi_store::models::{ChartType, Role};
use bi_store::repos::alerts::{self, Alert, AlertInput, EventKind, Frequency, Op, Repeat, State};
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use sqlx::types::chrono::NaiveDateTime;

use crate::dates;
use crate::schedule::tick;
use crate::state::AppState;
use crate::test_support::cards;
use crate::test_support::smtp::{Behaviour, FakeSmtp};
use crate::test_support::{self, fixtures, signed_in};

pub(crate) fn at(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
}

/// The alert, due at 10:00, on a KPI card of a project that has no
/// connection variable set.
async fn unconfigured(state: &AppState, admin: i64, viewer: i64) -> Alert {
    let project = fixtures::project(&state.pool, "alpha", true).await;
    on_project(state, project.id, admin, viewer).await
}

async fn on_project(state: &AppState, project: i64, admin: i64, viewer: i64) -> Alert {
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let widget = cards::widget_of(&state.pool, dashboard.id, project, ChartType::Kpi).await;
    let input = AlertInput {
        widget_id: widget.id,
        name: "n".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Gt,
        limit: Some("50".to_owned()),
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: at("2026-12-09 10:00:00"),
        recipients: vec![viewer],
    };
    alerts::create(&state.pool, &input, admin).await.unwrap()
}

async fn seeded() -> (FakeSmtp, tempfile::TempDir, AppState, i64, i64) {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let (dir, state) = test_support::cards::state_with_mail(smtp.config())
        .await
        .unwrap();
    let (admin, _) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    (smtp, dir, state, admin.id, viewer.id)
}

async fn events(state: &AppState, id: i64) -> Vec<(EventKind, Option<String>)> {
    let mut found = alerts::events(&state.pool, id, 50).await.unwrap();
    found.reverse();
    found.into_iter().map(|e| (e.kind, e.error_code)).collect()
}

#[tokio::test]
async fn without_mail_a_tick_does_nothing_at_all() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (admin, _) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let alert = unconfigured(&state, admin.id, viewer.id).await;
    tick(&state, at("2026-12-09 10:30:00")).await;
    let after = alerts::get(&state.pool, alert.id).await.unwrap();
    assert_eq!(after, alert);
}

#[tokio::test]
async fn a_due_alert_is_claimed_checked_and_a_failure_is_written_down() {
    let (smtp, _dir, state, admin, viewer) = seeded().await;
    let alert = unconfigured(&state, admin, viewer).await;
    let now = at("2026-12-09 10:30:00");
    tick(&state, now).await;

    let after = alerts::get(&state.pool, alert.id).await.unwrap();
    // The next check is the next full hour, written before the first ran.
    assert_eq!(after.next_check_at, Some(at("2026-12-09 11:00:00")));
    assert_eq!(after.state, State::Failed);
    assert_eq!(after.state_since, Some(now));
    assert_eq!(after.last_checked_at, Some(now));
    assert_eq!(
        after.last_error_code.as_deref(),
        Some("source_not_configured")
    );
    // Not worth trying again: the settings must change first.
    assert_eq!((after.retry_at, after.retry_attempt), (None, 0));
    assert_eq!(
        events(&state, alert.id).await,
        [(EventKind::Failed, Some("source_not_configured".to_owned()))]
    );
    assert!(smtp.messages().is_empty());

    // Nothing is due a minute later, and a second failure adds no event.
    tick(&state, at("2026-12-09 10:31:00")).await;
    assert_eq!(events(&state, alert.id).await.len(), 1);
    tick(&state, at("2026-12-09 11:00:00")).await;
    assert_eq!(events(&state, alert.id).await.len(), 1);
    let again = alerts::get(&state.pool, alert.id).await.unwrap();
    assert_eq!(again.last_checked_at, Some(at("2026-12-09 11:00:00")));
    assert_eq!(again.next_check_at, Some(at("2026-12-09 12:00:00")));
}

#[tokio::test]
async fn a_paused_alert_is_not_checked_and_a_tick_takes_ten_at_most() {
    let (_smtp, _dir, state, admin, viewer) = seeded().await;
    let first = unconfigured(&state, admin, viewer).await;
    let mut ids = vec![first.id];
    let project = projects::get(&state.pool, 1).await.unwrap().id;
    for _ in 0..11 {
        ids.push(on_project(&state, project, admin, viewer).await.id);
    }
    sqlx::query("UPDATE alerts SET paused_at = datetime('now'), next_check_at = NULL WHERE id = ?")
        .bind(ids[11])
        .execute(&state.pool)
        .await
        .unwrap();

    tick(&state, at("2026-12-09 10:30:00")).await;
    let checked: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM alerts WHERE last_checked_at IS NOT NULL")
            .fetch_one(&state.pool)
            .await
            .unwrap();
    assert_eq!(checked, 10);
    // One tick later the one that waited goes, and the paused one never does.
    tick(&state, at("2026-12-09 10:31:00")).await;
    let checked: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM alerts WHERE last_checked_at IS NOT NULL")
            .fetch_one(&state.pool)
            .await
            .unwrap();
    assert_eq!(checked, 11);
    let paused = alerts::get(&state.pool, ids[11]).await.unwrap();
    assert_eq!(paused.last_checked_at, None);
}

/// A project on a port nothing listens on: its pool cannot connect, which is
/// worth trying again.
pub(crate) async fn unreachable(state: &AppState) -> i64 {
    let input = ProjectInput {
        name: "down".to_owned(),
        slug: "down".to_owned(),
        kind: "mysql".to_owned(),
        connection: ConnectionInput::Fields {
            host: "127.0.0.1".to_owned(),
            port: 1,
            user: "reader".to_owned(),
            password: Some(
                crate::secret::SecretKey::from_hex(test_support::SECRET_KEY)
                    .unwrap()
                    .seal("pw")
                    .unwrap(),
            ),
        },
        db_name: "db".to_owned(),
        max_connections: 1,
        max_rows: 100,
        max_bytes: 1 << 20,
        query_timeout_ms: 2000,
        is_active: true,
    };
    projects::create(&state.pool, &input).await.unwrap().id
}

async fn seeded_with_key() -> (FakeSmtp, tempfile::TempDir, AppState, i64, i64) {
    let smtp = FakeSmtp::start(Behaviour::default()).await.unwrap();
    let dir = tempfile::tempdir().unwrap();
    let mut config = test_support::config(&dir).unwrap();
    config.mail = Some(smtp.config());
    config.secret_key = crate::secret::SecretKey::from_hex(test_support::SECRET_KEY);
    let pool = bi_store::db::open(&config.database_path).await.unwrap();
    let state = AppState::new(pool, config);
    let (admin, _) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    (smtp, dir, state, admin.id, viewer.id)
}

#[tokio::test]
async fn a_database_that_cannot_be_reached_is_retried_twice_ten_minutes_apart_then_fails() {
    let (smtp, _dir, state, admin, viewer) = seeded_with_key().await;
    let project = unreachable(&state).await;
    let alert = on_project(&state, project, admin, viewer).await;

    tick(&state, at("2026-12-09 10:00:00")).await;
    let first = alerts::get(&state.pool, alert.id).await.unwrap();
    assert_eq!(first.last_error_code.as_deref(), Some("source_unavailable"));
    assert_eq!(first.retry_at, Some(at("2026-12-09 10:10:00")));
    assert_eq!(first.retry_attempt, 1);
    // A retry in waiting is not a failure yet: no state change, no event.
    assert_eq!(
        (first.state, events(&state, alert.id).await.len()),
        (State::New, 0)
    );
    assert_eq!(first.next_check_at, Some(at("2026-12-09 11:00:00")));

    tick(&state, at("2026-12-09 10:09:59")).await;
    assert_eq!(
        alerts::get(&state.pool, alert.id)
            .await
            .unwrap()
            .retry_attempt,
        1
    );
    tick(&state, at("2026-12-09 10:10:00")).await;
    let second = alerts::get(&state.pool, alert.id).await.unwrap();
    assert_eq!(
        (second.retry_at, second.retry_attempt),
        (Some(at("2026-12-09 10:20:00")), 2)
    );
    // The regular time stays where it was.
    assert_eq!(second.next_check_at, Some(at("2026-12-09 11:00:00")));

    tick(&state, at("2026-12-09 10:20:00")).await;
    let last = alerts::get(&state.pool, alert.id).await.unwrap();
    assert_eq!((last.retry_at, last.retry_attempt), (None, 0));
    assert_eq!(last.state, State::Failed);
    assert_eq!(
        events(&state, alert.id).await,
        [(EventKind::Failed, Some("source_unavailable".to_owned()))]
    );
    assert!(smtp.messages().is_empty());
}

#[tokio::test]
async fn a_regular_check_after_a_retry_starts_a_new_run_of_tries() {
    let (_smtp, _dir, state, admin, viewer) = seeded_with_key().await;
    let project = unreachable(&state).await;
    let alert = on_project(&state, project, admin, viewer).await;
    tick(&state, at("2026-12-09 10:00:00")).await;
    tick(&state, at("2026-12-09 10:10:00")).await;
    assert_eq!(
        alerts::get(&state.pool, alert.id)
            .await
            .unwrap()
            .retry_attempt,
        2
    );
    // The hour comes before the last retry: its check is a fresh one.
    tick(&state, at("2026-12-09 11:00:00")).await;
    let after = alerts::get(&state.pool, alert.id).await.unwrap();
    assert_eq!(
        (after.retry_at, after.retry_attempt),
        (Some(at("2026-12-09 11:10:00")), 1)
    );
}

#[tokio::test]
async fn the_clock_is_read_in_one_place() {
    // `dates::now` is the only reader; two calls a moment apart agree to the minute.
    let first = dates::now();
    let second = dates::now();
    assert!(dates::seconds_between(first, second) < 60);
}

#[path = "field_tests.rs"]
pub(super) mod fields;
