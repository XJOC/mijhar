//! A report may already hold a readable card and its cache key when a
//! private placement appears elsewhere on the same board.

use bi_store::StoreError;
use bi_store::json_fields::PublicFilters;
use bi_store::repos::reports::{Cadence, ReportInput, Weekdays};

use super::{Board, FilterValues, Target, cache, stale_result, warm};
use crate::error::AppError;
use crate::mail::frame::Rendered;
use crate::reports::{self, Loaded};
use crate::state::AppState;
use crate::test_support::{self, fixtures};

pub(super) async fn preview(
    state: &AppState,
    board: &Board,
    loaded: &Loaded,
    hidden_widgets: Vec<i64>,
) -> Result<Rendered, AppError> {
    let now = test_support::reports::at("2026-01-01 12:00:00");
    let report = ReportInput {
        dashboard_id: board.dashboard,
        name: "Orders".into(),
        cadence: Cadence::Daily,
        weekdays: Weekdays::from_days(&[0]).unwrap(),
        month_day: None,
        hour: 12,
        filters: PublicFilters::default(),
        hidden_widgets,
        paused: false,
        next_run_at: now,
        recipients: vec![board.admin.id],
    };
    reports::preview_draft(state, &report, loaded, "Author", now).await
}

#[tokio::test]
async fn a_loaded_draft_cannot_replay_a_cache_hit_after_a_private_card_is_added() {
    for metric in [false, true] {
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let board = Board::new(&state).await;
        let first = fixtures::widget(pool, board.dashboard, board.project, "First", 0).await;
        let loaded = reports::load(pool, board.dashboard, &[]).await.unwrap();
        assert_eq!(loaded.cards.len(), 1);
        let target = Target::of(&state, &loaded.cards[0]).await.unwrap();
        let revision = cache::generation(pool).await.unwrap();
        let key = target.cache_values(&FilterValues::new()).unwrap();
        warm(&state, &target, stale_result()).await;

        let before = preview(&state, &board, &loaded, vec![]).await.unwrap();
        assert!(before.html.contains("876543"));
        assert!(before.text.contains("876543"));
        assert!(fixtures::query_logs(pool).await.is_empty());

        board.private_card(&state, metric).await;
        assert!(state.cache.get_at(revision, first.id, &key).is_some());
        let blocked = preview(&state, &board, &loaded, vec![]).await;
        if metric {
            // Catalog writes revoke the old access revision.
            assert_ne!(cache::generation(pool).await.unwrap(), revision);
            assert!(matches!(blocked, Err(AppError::Forbidden)));
        } else {
            // On this unprotected board a period leaves the key current.
            assert_eq!(cache::generation(pool).await.unwrap(), revision);
            assert!(matches!(
                blocked,
                Err(AppError::Store(StoreError::InvalidInput))
            ));
        }
        assert!(fixtures::query_logs(pool).await.is_empty());
    }
}
