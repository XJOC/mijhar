//! Two writers in sequence reproduce the gap between authorizing and saving,
//! without timers, a running database server or another worker.

use bi_store::StoreError;
use bi_store::models::{Dashboard, Question, Widget};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::tabs::TabError;
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

use super::super::{review_placements, save_question};
use super::{generated, period, pivot, setup};
use crate::error::AppError;
use crate::query::unattended::check_defaults;
use crate::test_support::{self, fixtures};

async fn revision(pool: &SqlitePool) -> i64 {
    sqlx::query_scalar("SELECT write_revision FROM field_state WHERE id = 1")
        .fetch_one(pool)
        .await
        .unwrap()
}

async fn shared(pool: &SqlitePool) -> (Dashboard, Question, QuestionInput) {
    let (_, _, project, folder) = setup(pool).await;
    let board = fixtures::dashboard(pool, folder.id, "Orders").await;
    let card = generated(pivot(project.id));
    let input = QuestionInput {
        folder_id: folder.id,
        project_id: project.id,
        title: card.title,
        chart_type: card.chart_type,
        sql_query: card.sql_query,
        builder: card.builder,
        rows_sql: None,
        visual_config: card.visual_config,
        filters: vec![fixtures::text_filter("city")],
    };
    let saved = questions::create(pool, &input).await.unwrap();
    (board, saved, input)
}

async fn change_filters(pool: &SqlitePool, board: &Dashboard) -> Dashboard {
    let input = DashboardInput {
        title: board.title.clone(),
        description: board.description.clone(),
        filters: vec![fixtures::text_filter("region")],
    };
    dashboards::update(pool, board.id, board.folder_id, &input)
        .await
        .unwrap()
}

async fn place(
    pool: &SqlitePool,
    saved: &Question,
    board: &Dashboard,
    stamp: i64,
) -> Result<Widget, TabError> {
    let card = WidgetInput::placing(saved.id, None, 0, 6, 2);
    let filters = bi_store::json_fields::with_filters(&board.filters, &saved.filters);
    saved
        .place_on(pool, board, &card, stamp, |p| {
            check_defaults(p, &filters).is_ok()
        })
        .await
}

#[tokio::test]
async fn a_new_placement_invalidates_the_review_even_without_a_lock_change() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (board, saved, mut edit) = shared(pool).await;
    edit.title = "Revised".into();
    let stamp = revision(pool).await;
    let before = review_placements(pool, &saved, &edit.visual_config)
        .await
        .unwrap();
    let card = place(pool, &saved, &board, stamp).await.unwrap();
    assert_eq!(revision(pool).await, stamp);
    assert!(matches!(
        save_question(pool, &saved, &edit, before, stamp).await,
        Err(AppError::Conflict)
    ));
    assert_eq!(questions::get(pool, saved.id).await.unwrap(), saved);
    let fresh = review_placements(pool, &saved, &edit.visual_config)
        .await
        .unwrap();
    let (changed, cards) = save_question(pool, &saved, &edit, fresh, stamp)
        .await
        .unwrap();
    assert_eq!(changed.title, edit.title);
    assert_eq!(cards, [card.id]);
}

#[tokio::test]
async fn stale_question_cannot_be_edited_or_copied_onto_a_board() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (board, saved, mut edit) = shared(pool).await;
    let stamp = revision(pool).await;
    let before = review_placements(pool, &saved, &edit.visual_config)
        .await
        .unwrap();
    edit.title = "Other writer".into();
    let (current, _) = questions::update(pool, saved.id, &edit).await.unwrap();
    assert_eq!(revision(pool).await, stamp);
    edit.title = "Late writer".into();
    assert!(matches!(
        save_question(pool, &saved, &edit, before, stamp).await,
        Err(AppError::Store(StoreError::Conflict))
    ));
    assert!(matches!(
        place(pool, &saved, &board, stamp).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    let latest = change_filters(pool, &board).await;
    assert!(matches!(
        place(pool, &current, &board, stamp).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert_eq!(questions::get(pool, saved.id).await.unwrap(), current);
    assert_eq!(dashboards::get(pool, board.id).await.unwrap(), latest);
    assert!(widgets::list(pool, board.id).await.unwrap().is_empty());
}

#[tokio::test]
async fn promotion_rechecks_the_private_pivot_and_board_and_refuses_a_late_period() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, _, project, folder) = setup(pool).await;
    let board = fixtures::dashboard(pool, folder.id, "Orders").await;
    let mut input = generated(pivot(project.id));
    let saved = widgets::create(pool, board.id, &input).await.unwrap();
    let stamp = revision(pool).await;
    let latest = change_filters(pool, &board).await;
    assert!(matches!(
        saved
            .save_as_question_at(pool, &board, folder.id, &[], stamp)
            .await,
        Err(StoreError::Conflict)
    ));
    input.title = "Newer".into();
    let current = widgets::update(pool, saved.id, &input).await.unwrap();
    assert!(matches!(
        saved
            .save_as_question_at(pool, &latest, folder.id, &[], stamp)
            .await,
        Err(StoreError::Conflict)
    ));
    current
        .save_as_question_at(pool, &latest, folder.id, &[], stamp)
        .await
        .unwrap();
    let plain = fixtures::sql_widget(pool, board.id, project.id, "SELECT 1").await;
    let daily = generated(period(project.id));
    widgets::update(pool, plain.id, &daily).await.unwrap();
    let stamp = revision(pool).await;
    assert!(matches!(
        plain
            .save_as_question_at(pool, &latest, folder.id, &[], stamp)
            .await,
        Err(StoreError::Conflict)
    ));
    let kept = widgets::get(pool, plain.id).await.unwrap().widget;
    assert!(kept.question.is_none());
    assert!(kept.visual_config.period.is_some());
}

#[tokio::test]
async fn a_flat_question_keeps_ordinary_placement_behavior_until_a_period_is_involved() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (board, saved, mut flat) = shared(pool).await;
    flat.visual_config.pivot_levels = None;
    flat.sql_query = bi_store::builder::generate_sql(flat.builder.as_ref().unwrap()).unwrap();
    let (plain, _) = questions::update(pool, saved.id, &flat).await.unwrap();
    let stamp = revision(pool).await;
    let before = review_placements(pool, &plain, &flat.visual_config)
        .await
        .unwrap();
    assert!(before.is_none());
    assert!(
        review_placements(pool, &saved, &flat.visual_config)
            .await
            .unwrap()
            .is_some()
    );
    change_filters(pool, &board).await;
    place(pool, &plain, &board, stamp).await.unwrap();
    let merged = dashboards::get(pool, board.id).await.unwrap();
    assert_eq!(merged.filters.len(), 2);

    let mut first = fixtures::date_filter("first");
    first.range_to = Some("last".into());
    let daily = DashboardInput {
        title: board.title.clone(),
        description: String::new(),
        filters: vec![first, fixtures::date_filter("last")],
    };
    let current = dashboards::update(pool, board.id, board.folder_id, &daily)
        .await
        .unwrap();
    let input = generated(period(plain.project_id));
    widgets::create(pool, board.id, &input).await.unwrap();
    assert_eq!(revision(pool).await, stamp);
    assert!(matches!(
        place(pool, &plain, &merged, stamp).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert_eq!(widgets::list(pool, board.id).await.unwrap().len(), 2);
    place(pool, &plain, &current, stamp).await.unwrap();
    let result = dashboards::get(pool, board.id).await.unwrap();
    assert_eq!(result.filters[..2], current.filters);
    assert_eq!(result.filters[2].name, "city");
}

#[tokio::test]
async fn moving_an_existing_placement_or_changing_its_filters_invalidates_the_edit() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (board, saved, mut edit) = shared(pool).await;
    let stamp = revision(pool).await;
    let card = place(pool, &saved, &board, stamp).await.unwrap();
    edit.title = "Revised".into();
    for resize in [true, false] {
        let before = review_placements(pool, &saved, &edit.visual_config)
            .await
            .unwrap();
        if resize {
            let wider = WidgetInput::placing(saved.id, None, 0, 12, 2);
            widgets::update(pool, card.id, &wider).await.unwrap();
        } else {
            change_filters(pool, &board).await;
        }
        assert_eq!(revision(pool).await, stamp);
        assert!(matches!(
            save_question(pool, &saved, &edit, before, stamp).await,
            Err(AppError::Conflict)
        ));
        assert_eq!(questions::get(pool, saved.id).await.unwrap(), saved);
    }
}

#[tokio::test]
async fn a_late_flat_edit_cannot_erase_a_new_pivot_and_a_period_cannot_be_placed() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (board, saved, pivot) = shared(pool).await;
    let mut flat = pivot.clone();
    flat.visual_config.pivot_levels = None;
    flat.sql_query = bi_store::builder::generate_sql(flat.builder.as_ref().unwrap()).unwrap();
    let (plain, _) = questions::update(pool, saved.id, &flat).await.unwrap();
    let stamp = revision(pool).await;
    let before = review_placements(pool, &plain, &flat.visual_config)
        .await
        .unwrap();
    let (current, _) = questions::update(pool, saved.id, &pivot).await.unwrap();
    assert!(matches!(
        save_question(pool, &plain, &flat, before, stamp).await,
        Err(AppError::Store(StoreError::Conflict))
    ));
    assert_eq!(questions::get(pool, saved.id).await.unwrap(), current);

    let daily = generated(period(plain.project_id));
    let invalid = QuestionInput {
        chart_type: daily.chart_type,
        visual_config: daily.visual_config,
        sql_query: daily.sql_query,
        builder: daily.builder,
        ..flat
    };
    questions::update(pool, saved.id, &invalid).await.unwrap();
    assert_eq!(revision(pool).await, stamp);
    assert!(matches!(
        place(pool, &plain, &board, stamp).await,
        Err(TabError::Store(StoreError::Conflict))
    ));
    assert!(widgets::list(pool, board.id).await.unwrap().is_empty());
    assert_eq!(dashboards::get(pool, board.id).await.unwrap(), board);
}

#[tokio::test]
async fn promotion_cannot_copy_a_filter_that_became_a_child_after_review() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, _, project, folder) = setup(pool).await;
    let filters = crate::query::unattended::branch_filters(project.id, false);
    let board = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    let card = fixtures::sql_widget(pool, board.id, project.id, "SELECT {{city}}").await;
    let stamp = revision(pool).await;
    let changed = DashboardInput {
        title: board.title.clone(),
        description: String::new(),
        filters: crate::query::unattended::branch_filters(project.id, true),
    };
    dashboards::update(pool, board.id, folder.id, &changed)
        .await
        .unwrap();
    assert_eq!(revision(pool).await, stamp);
    let named = &board.filters[1..];
    assert!(matches!(
        card.save_as_question_at(pool, &board, folder.id, named, stamp)
            .await,
        Err(StoreError::Conflict)
    ));
    let kept = widgets::get(pool, card.id).await.unwrap();
    assert!(kept.widget.question.is_none());
}
