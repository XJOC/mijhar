use axum::extract::FromRequestParts;
use axum::http::Method;
use bi_store::models::{Role, User};
use bi_store::repos::arrangement::{self, Placement};
use bi_store::repos::catalog;
use bi_store::repos::dashboards::BoardContent;
use bi_store::repos::widgets;

use super::super::tests::{Sales, author};
use super::*;
use crate::routes::admin::dashboards::{Checked, write};
use crate::test_support::{self, api_request, fixtures, signed_in};

/// A board with one metric card, and whoever placed it, read again since the
/// placement moved the revision on.
async fn placed(state: &AppState) -> (Sales, BrowserAccess, BuildUser, i64) {
    let sales = Sales::new(&state.pool).await;
    let (browser, builder) = author(state, &sales).await;
    let (placed, _) = sales.save(&state.pool, &browser, &builder).await.unwrap();
    // Away from where a card that arrives on an arranged tab is put.
    let place = Placement {
        id: placed.widget_id,
        col: 13,
        row: 4,
        width: 12,
        height: 1,
    };
    arrangement::save(&state.pool, sales.board.id, None, &[place])
        .await
        .unwrap();
    let browser = browser.after_write(&state.pool).await.unwrap();
    let builder = load(state, browser.user.clone()).await;
    (sales, browser, builder, placed.widget_id)
}

async fn load(state: &AppState, user: User) -> BuildUser {
    let mut conn = state.pool.acquire().await.unwrap();
    BuildUser::load(&mut conn, user).await.unwrap()
}

/// What `check` hands to the write, with the source the test stands in for the
/// live one.
async fn checked(state: &AppState, sales: &Sales) -> Checked {
    let mut conn = state.pool.acquire().await.unwrap();
    let content = BoardContent::read(&mut conn, sales.board.id).await.unwrap();
    let published = Publication::load(&mut conn, sales.published.metric.id)
        .await
        .unwrap();
    let source = sales.source.clone();
    Checked {
        content,
        metrics: vec![CopiedMetric { published, source }],
    }
}

async fn widget_count(state: &AppState) -> i64 {
    sqlx::query_scalar("SELECT COUNT(*) FROM widgets")
        .fetch_one(&state.pool)
        .await
        .unwrap()
}

#[tokio::test]
async fn the_copy_of_a_metric_card_follows_the_same_metric_in_the_same_place() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (sales, browser, builder, card) = placed(&state).await;
    let checked = checked(&state, &sales).await;
    let target = (builder.revision(), sales.board.folder_id);
    let copy = write(pool, &browser, target, &checked, "Copy")
        .await
        .unwrap();

    let old = widgets::get(pool, card).await.unwrap().widget;
    let made = widgets::list(pool, copy).await.unwrap().remove(0);
    assert!(old.place.is_some());
    assert_ne!(made.id, old.id);
    assert_eq!(
        (made.position, made.width, made.height, made.place),
        (old.position, old.width, old.height, old.place)
    );
    let mut conn = pool.acquire().await.unwrap();
    let was = catalog::metric_use_in(&mut conn, old.id).await.unwrap();
    let is = catalog::metric_use_in(&mut conn, made.id).await.unwrap();
    let (was, is) = (was.unwrap(), is.unwrap());
    assert_eq!((is.metric_id, is.bindings), (was.metric_id, was.bindings));
}

#[tokio::test]
async fn a_metric_stopped_since_is_a_conflict_at_the_check_and_at_the_write() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (sales, browser, builder, _card) = placed(&state).await;
    let checked = checked(&state, &sales).await;
    let used = checked.content.metric_uses[0].clone();
    let metric = &sales.published.metric;
    let mut conn = pool.acquire().await.unwrap();
    catalog::stop_metric_in(&mut conn, metric.id, metric.revision)
        .await
        .unwrap();
    drop(conn);
    let folder = sales.board.folder_id;
    let found = check_copy(&state, &browser, &builder, &[], folder, &used).await;
    assert_eq!(found.map(|_| ()).map_err(|e| e.code()), Err("conflict"));

    // The stop moved the revision on; the write is judged on the metric itself.
    let builder = load(&state, browser.user.clone()).await;
    let browser = browser.after_write(pool).await.unwrap();
    let before = widget_count(&state).await;
    let target = (builder.revision(), folder);
    let refused = write(pool, &browser, target, &checked, "Copy").await;
    assert_eq!(refused.map_err(|e| e.code()), Err("conflict"));
    assert_eq!(widget_count(&state).await, before);
}

/// Whoever may not build where the metric's source question is may not place
/// it, so may not copy its card. Refused before the source is reached.
#[tokio::test]
async fn a_metric_card_takes_what_placing_the_metric_takes() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (sales, browser, _builder, _card) = placed(&state).await;
    let used = checked(&state, &sales).await.content.metric_uses[0].clone();
    let elsewhere = fixtures::folder(pool, "Elsewhere", 5).await.id;
    let builder = load(&state, browser.user.clone()).await;
    let found = check_copy(&state, &browser, &builder, &[], elsewhere, &used).await;
    let code = found.map(|_| ()).map_err(|e| e.code());
    assert_eq!(code, Err("not_found"));
}

/// An admin passes every grant, so the hold on a suspended source is asked for
/// on its own.
#[tokio::test]
async fn an_admin_is_held_by_a_suspended_source_of_the_metric() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (sales, ..) = placed(&state).await;
    let used = checked(&state, &sales).await.content.metric_uses[0].clone();
    sqlx::query(
        "INSERT INTO field_sources (project_id, source_revision, suspended) VALUES (?, 1, 1)",
    )
    .bind(sales.published.model.project_id)
    .execute(pool)
    .await
    .unwrap();
    let (admin, cookie) = signed_in(pool, "root@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let mut parts = api_request(Method::POST, "/", Some(&cookie), None)
        .into_parts()
        .0;
    let browser = BrowserAccess::from_request_parts(&mut parts, &state)
        .await
        .unwrap();
    let builder = load(&state, admin).await;
    let folder = sales.board.folder_id;
    let found = check_copy(&state, &browser, &builder, &[], folder, &used).await;
    let code = found.map(|_| ()).map_err(|e| e.code());
    assert_eq!(code, Err("forbidden"));
}

/// The copy's content does not hold what the metric reads, so the write asks
/// for it again.
#[tokio::test]
async fn a_source_changed_after_its_check_stops_the_write() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (sales, browser, _builder, _card) = placed(&state).await;
    let checked = checked(&state, &sales).await;
    sqlx::query("UPDATE projects SET name = 'Moved'")
        .execute(pool)
        .await
        .unwrap();
    let browser = browser.after_write(pool).await.unwrap();
    let builder = load(&state, browser.user.clone()).await;
    let before = widget_count(&state).await;
    let target = (builder.revision(), sales.board.folder_id);
    let refused = write(pool, &browser, target, &checked, "Copy").await;
    assert_eq!(refused.map_err(|e| e.code()), Err("conflict"));
    assert_eq!(widget_count(&state).await, before);
}
