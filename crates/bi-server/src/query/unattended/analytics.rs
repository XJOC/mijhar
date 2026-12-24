//! A placement can depend on a filter even when its stored SQL does not:
//! a metric has no SQL and a period binds its dates only at run time.

use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, PeriodConfig};
use bi_store::models::{Dashboard, Widget};
use bi_store::repos::dashboards;
use sqlx::SqlitePool;

use crate::dates;
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::routes::input::require;
use crate::routes::periods::calendar;

/// Check the loaded snapshot too. A period or an inert question must not
/// escape if the placement vanishes before the live reference check.
pub(crate) fn require_public_card(widget: &Widget) -> Result<(), AppError> {
    require(
        widget.visual_config.period.is_none()
            && (widget.chart_type.is_text() || !widget.sql_query.trim().is_empty()),
    )
}

/// The mail readers cannot distinguish an explicit grand total from its
/// subtotals. An ordinary flat pivot has no such rows.
pub(crate) fn require_mail_card(widget: &Widget) -> Result<(), AppError> {
    require_public_card(widget)?;
    require(widget.visual_config.pivot_levels.is_none())
}

/// Placing a saved question can also add filters to the dashboard.
pub(crate) async fn require_placement_filters(
    pool: &SqlitePool,
    saved: &Dashboard,
    proposed: &[DashboardFilter],
) -> Result<(), AppError> {
    if saved.filters == proposed {
        return Ok(());
    }
    let mut tx = pool.begin().await.map_err(StoreError::from)?;
    let kept = dashboards::placement_filters_fit(&mut tx, saved, proposed, |period| {
        check_defaults(period, proposed).is_ok()
    })
    .await?;
    tx.commit().await.map_err(StoreError::from)?;
    if kept {
        Ok(())
    } else {
        Err(AppError::FilterInUse)
    }
}

pub(crate) fn check_defaults(
    period: &PeriodConfig,
    filters: &[DashboardFilter],
) -> Result<(), AppError> {
    let defaults: FilterValues = filters
        .iter()
        .filter(|f| f.name == period.from || f.name == period.to)
        .filter(|f| !f.default_values.is_empty())
        .map(|f| (f.name.clone(), f.default_values.clone()))
        .collect();
    if !defaults.is_empty() {
        require(defaults.len() == 2)?;
        let now = dates::now();
        let offset = calendar::offset(&period.time_zone)?;
        let values = filters::resolve_relative(filters, &defaults, now, offset)?;
        calendar::plan(period, &values, now)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::require_placement_filters;
    use crate::error::AppError;
    use crate::test_support::{self, fixtures};

    #[tokio::test]
    async fn a_period_keeps_the_other_filters_referenced_by_its_builder() {
        let builder = r#"{
            "version":1,"table":"orders","joins":[],"columns":[],"computed":[],
            "conditions":[{"column":{"table":"orders","name":"city"},
                           "op":"filter","filter":"city"}],
            "breakdowns":[{"column":{"table":"orders","name":"day"},"bucket":"day","as":"d"}],
            "measures":[{"column":{"table":"orders","name":"price"},"fn":"sum","as":"sales"}],
            "sort":[],"limit":null
        }"#;
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let folder = fixtures::folder(pool, "Orders", 0).await.id;
        let project = fixtures::project(pool, "orders", true).await.id;
        let mut from = fixtures::date_filter("first");
        from.range_to = Some("last".into());
        let saved = vec![
            from,
            fixtures::date_filter("last"),
            fixtures::text_filter("city"),
            fixtures::text_filter("other"),
        ];
        let board = fixtures::dashboard_with_filters(pool, folder, saved).await;
        let card = fixtures::widget(pool, board.id, project, "Period", 0).await;
        let period = serde_json::json!({
            "from":"first","to":"last","time_zone":"UTC","comparison":"previous",
            "coverage_start":"2025-01-01","coverage_end":"2025-12-31"
        });
        sqlx::query(
            "UPDATE questions_all SET builder_json = ?,
             visual_config_json = json_set(visual_config_json, '$.period', json(?))
             WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
        )
        .bind(builder)
        .bind(period.to_string())
        .bind(card.id)
        .execute(pool)
        .await
        .unwrap();
        let mut proposed = board.filters[..3].to_vec();
        require_placement_filters(pool, &board, &proposed)
            .await
            .unwrap();
        let mut single = fixtures::text_filter("city");
        single.multiple = false;
        for filter in [
            single,
            fixtures::date_filter("city"),
            fixtures::text_filter("other"),
        ] {
            proposed[2] = filter;
            assert!(matches!(
                require_placement_filters(pool, &board, &proposed).await,
                Err(AppError::FilterInUse)
            ));
        }
    }
}
