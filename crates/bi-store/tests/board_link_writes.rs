mod builder_common;
mod common;

use std::time::Duration;

use bi_store::StoreError;
use bi_store::builder::{BuilderDef, generate_pivot_sql, generate_sql};
use bi_store::json_fields::{BoardLink, DashboardFilter, FilterKind, VisualConfig};
use bi_store::models::{ChartType, Dashboard, Widget};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::tabs::TabError;
use bi_store::repos::trash::{self, access_revision};
use bi_store::repos::widgets::{self, WidgetInput};
use builder_common::{col, plain};
use common::TestResult;
use serde_json::json;
use sqlx::{Sqlite, SqlitePool, Transaction};

fn field(name: &str) -> DashboardFilter {
    DashboardFilter {
        name: name.into(),
        label: name.into(),
        kind: FilterKind::Text,
        multiple: false,
        allowed_values: vec![],
        default_values: vec![],
        values_query: None,
        range_to: None,
        depends_on: None,
    }
}

async fn link(pool: &SqlitePool) -> TestResult<(Dashboard, Dashboard, WidgetInput)> {
    let folder = common::folder(pool, "Shop").await?;
    let id = common::dashboard(pool, folder.id).await?;
    let source = dashboards::get(pool, id).await?;
    let destination = DashboardInput {
        title: "Shipping".into(),
        description: String::new(),
        filters: vec![field("delivery")],
    };
    let target = dashboards::create(pool, folder.id, &destination).await?;
    let input = WidgetInput {
        question_id: None,
        tab_id: None,
        title: "Orders".into(),
        chart_type: ChartType::Bar,
        sql_query: "SELECT 'A' AS city, 1 AS total".into(),
        body: None,
        visual_config: VisualConfig {
            x: Some("city".into()),
            y: vec!["total".into()],
            board_link: Some(BoardLink {
                dashboard_id: target.id,
                column: "city".into(),
                target: "delivery".into(),
                filters: vec![],
            }),
            ..VisualConfig::default()
        },
        rows_sql: None,
        position: 0,
        width: 3,
        height: 1,
        project_id: Some(common::project(pool, "orders").await?.id),
        builder: None,
    };
    Ok((source, target, input))
}

fn conflict(result: Result<Widget, TabError>) {
    assert!(
        matches!(result, Err(TabError::Store(StoreError::Conflict))),
        "{result:?}"
    );
}

async fn conflict_after_commit(
    writer: Transaction<'_, Sqlite>,
    pending: impl Future<Output = Result<Widget, TabError>>,
) -> TestResult<()> {
    tokio::pin!(pending);
    assert!(
        tokio::time::timeout(Duration::from_millis(30), &mut pending)
            .await
            .is_err()
    );
    writer.commit().await?;
    conflict(pending.await);
    Ok(())
}

#[tokio::test]
async fn create_checks_both_filter_definitions_after_obtaining_the_write_lock() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (source, target, input) = link(&pool).await?;
    let stamp = access_revision(&pool).await?;
    for board in [&source, &target] {
        let mut writer = pool.begin_with("BEGIN IMMEDIATE").await?;
        // An edit can share the same timestamp and revision with the reviewed board.
        sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
            .bind(serde_json::to_string(&[field("changed")])?)
            .bind(board.id)
            .execute(&mut *writer)
            .await?;
        let pending = input.create_on(&pool, &source, Some(&target), stamp);
        conflict_after_commit(writer, pending).await?;
        assert_eq!(access_revision(&pool).await?, stamp);
        sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
            .bind(serde_json::to_string(&board.filters)?)
            .bind(board.id)
            .execute(&pool)
            .await?;
    }
    assert!(widgets::list(&pool, source.id).await?.is_empty());
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM questions_all")
        .fetch_one(&pool)
        .await?;
    assert_eq!(count, 0);
    Ok(())
}

#[tokio::test]
async fn a_move_within_the_same_project_invalidates_either_board() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (source, target, mut input) = link(&pool).await?;
    let private = common::subfolder(&pool, source.folder_id, "Private").await?;
    let stamp = access_revision(&pool).await?;
    let card = input
        .create_on(&pool, &source, Some(&target), stamp)
        .await?;
    input.title = "Replacement".into();
    input.width = 6;
    for board in [&source, &target] {
        sqlx::query("UPDATE dashboards_all SET folder_id = ? WHERE id = ?")
            .bind(private.id)
            .bind(board.id)
            .execute(&pool)
            .await?;
        assert_eq!(access_revision(&pool).await?, stamp);
        let pending = input.update_on(&pool, &card, &source, Some(&target), stamp);
        conflict(pending.await);
        assert_eq!(widgets::get(&pool, card.id).await?.widget, card);
        sqlx::query("UPDATE dashboards_all SET folder_id = ? WHERE id = ?")
            .bind(board.folder_id)
            .bind(board.id)
            .execute(&pool)
            .await?;
    }
    let updated = input
        .update_on(&pool, &card, &source, Some(&target), stamp)
        .await?;
    assert_eq!((updated.title.as_str(), updated.width), ("Replacement", 6));
    Ok(())
}

#[tokio::test]
async fn missing_or_wrong_reviews_cannot_authorize_a_link() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (source, target, input) = link(&pool).await?;
    let stamp = access_revision(&pool).await?;
    conflict(widgets::create_at(&pool, source.id, &input, stamp).await);
    conflict(input.create_on(&pool, &source, None, stamp).await);
    conflict(input.create_on(&pool, &source, Some(&source), stamp).await);
    conflict(input.create_on(&pool, &target, Some(&target), stamp).await);
    let card = input
        .create_on(&pool, &source, Some(&target), stamp)
        .await?;
    conflict(widgets::update_at(&pool, card.id, &input, stamp).await);
    let mismatch = input.update_on(&pool, &card, &target, Some(&target), stamp);
    conflict(mismatch.await);
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&pool)
        .await?;
    conflict(input.create_on(&pool, &source, Some(&target), stamp).await);
    let stale = input.update_on(&pool, &card, &source, Some(&target), stamp);
    conflict(stale.await);
    assert_eq!(widgets::list(&pool, source.id).await?, vec![card]);
    Ok(())
}

#[tokio::test]
async fn only_a_current_card_can_unlink_a_lost_target() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (source, target, mut input) = link(&pool).await?;
    let stamp = access_revision(&pool).await?;
    let card = input
        .create_on(&pool, &source, Some(&target), stamp)
        .await?;
    trash::trash_dashboard(&pool, target.id).await?;
    assert_eq!(access_revision(&pool).await?, stamp);
    conflict(input.create_on(&pool, &source, Some(&target), stamp).await);
    let stale = input.update_on(&pool, &card, &source, Some(&target), stamp);
    conflict(stale.await);
    input.visual_config.board_link = None;
    let current = input.update_on(&pool, &card, &source, None, stamp).await?;
    assert_eq!(current.visual_config, input.visual_config);
    input.title = "Stale edit".into();
    conflict(input.update_on(&pool, &card, &source, None, stamp).await);
    assert_eq!(widgets::get(&pool, card.id).await?.widget, current);
    Ok(())
}

#[tokio::test]
async fn a_stale_edit_cannot_erase_a_new_link() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let (source, target, mut input) = link(&pool).await?;
    let stamp = access_revision(&pool).await?;
    let link = input.visual_config.board_link.take();
    let old = input.create_on(&pool, &source, None, stamp).await?;
    input.visual_config.board_link = link;
    let linked = input
        .update_on(&pool, &old, &source, Some(&target), stamp)
        .await?;
    input.visual_config.board_link = None;
    conflict(input.update_on(&pool, &old, &source, None, stamp).await);
    conflict(widgets::update_at(&pool, old.id, &input, stamp).await);
    assert_eq!(widgets::get(&pool, old.id).await?.widget, linked);
    Ok(())
}

fn generated() -> TestResult<[(ChartType, VisualConfig); 2]> {
    let pivot = json!({
        "x": "region", "y": ["total"], "col_col": "channel", "click": "off",
        "pivot_levels": {
            "children": ["city"], "measures": [{"as": "total", "fn": "count"}]
        }
    });
    let period = json!({
        "x": "day", "y": ["total"], "kpi_mode": "series", "click": "off",
        "period": {
            "from": "start", "to": "end", "time_zone": "Asia/Riyadh",
            "coverage_start": "2026-01-01", "coverage_end": "2026-11-30",
            "comparison": "previous"
        }
    });
    Ok([
        (ChartType::Pivot, serde_json::from_value(pivot)?),
        (ChartType::Kpi, serde_json::from_value(period)?),
    ])
}

fn generated_card(
    input: &mut WidgetInput,
    kind: ChartType,
    visual: VisualConfig,
) -> TestResult<()> {
    let mut def = plain();
    if kind == ChartType::Pivot {
        let axes = ["region", "city", "channel"];
        let groups = axes.map(|name| json!({"column": col("orders", name), "as": name}));
        def["breakdowns"] = json!(groups);
        def["measures"] = json!([{"fn": "count", "as": "total"}]);
    } else {
        let day = col("orders", "placed");
        let amount = col("orders", "amount");
        def["breakdowns"] = json!([{"column": day, "bucket": "day", "as": "day"}]);
        def["measures"] = json!([{"column": amount, "fn": "sum", "as": "total"}]);
    }
    let def: BuilderDef = serde_json::from_value(def)?;
    input.sql_query = if kind == ChartType::Pivot {
        generate_pivot_sql(&def, &visual)
    } else {
        generate_sql(&def)
    }
    .map_err(|issue| format!("{issue:?}"))?;
    input.builder = Some(def);
    input.chart_type = kind;
    input.visual_config = visual;
    Ok(())
}

#[tokio::test]
async fn pivot_and_period_edits_need_the_reviewed_card() -> TestResult<()> {
    for (kind, visual) in generated()? {
        let (_dir, pool) = common::fresh_db().await?;
        let (source, _, mut input) = link(&pool).await?;
        generated_card(&mut input, kind, visual)?;
        let stamp = access_revision(&pool).await?;
        let card = input.create_on(&pool, &source, None, stamp).await?;
        assert_eq!(card.visual_config, input.visual_config);
        input.title.push('!');
        let admin = widgets::get(&pool, card.id).await?.widget;
        assert!(admin.builder.is_none());
        let updated = input.update_on(&pool, &admin, &source, None, stamp).await?;
        assert_eq!(updated.builder, input.builder);
        assert_eq!(updated.visual_config, input.visual_config);
        assert_eq!(updated.title, input.title);
        assert_eq!(access_revision(&pool).await?, stamp);
        conflict(input.update_on(&pool, &card, &source, None, stamp).await);
        input.visual_config = VisualConfig::default();
        input.chart_type = ChartType::Table;
        conflict(input.update_on(&pool, &card, &source, None, stamp).await);
        let current = widgets::get_with_builder(&pool, card.id).await?.widget;
        assert_eq!(current, updated);
    }
    Ok(())
}

#[tokio::test]
async fn pivot_and_period_writes_require_the_reviewed_source() -> TestResult<()> {
    for (kind, visual) in generated()? {
        let (_dir, pool) = common::fresh_db().await?;
        let (source, _, mut input) = link(&pool).await?;
        generated_card(&mut input, kind, visual)?;
        let stamp = access_revision(&pool).await?;
        let card = input.create_on(&pool, &source, None, stamp).await?;
        sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
            .bind(serde_json::to_string(&[field("added")])?)
            .bind(source.id)
            .execute(&pool)
            .await?;
        assert_eq!(access_revision(&pool).await?, stamp);
        conflict(input.create_on(&pool, &source, None, stamp).await);
        conflict(input.update_on(&pool, &card, &source, None, stamp).await);
        let stored = widgets::list_with_builder(&pool, source.id).await?;
        assert_eq!(stored, vec![card]);
    }
    Ok(())
}

#[tokio::test]
async fn an_ordinary_edit_cannot_replace_a_new_pivot_or_period() -> TestResult<()> {
    for (kind, visual) in generated()? {
        let (_dir, pool) = common::fresh_db().await?;
        let (source, _, mut input) = link(&pool).await?;
        input.visual_config.board_link = None;
        let stamp = access_revision(&pool).await?;
        let card = input.create_on(&pool, &source, None, stamp).await?;
        let mut writer = pool.begin_with("BEGIN IMMEDIATE").await?;
        sqlx::query(
            "UPDATE questions_all SET chart_type = ?, visual_config_json = ?
             WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
        )
        .bind(kind)
        .bind(serde_json::to_string(&visual)?)
        .bind(card.id)
        .execute(&mut *writer)
        .await?;
        let pending = input.update_on(&pool, &card, &source, None, stamp);
        conflict_after_commit(writer, pending).await?;
        assert_eq!(access_revision(&pool).await?, stamp);
        let current = widgets::get(&pool, card.id).await?.widget;
        assert_eq!(current.chart_type, kind);
        assert_eq!(current.visual_config, visual);
    }
    Ok(())
}
