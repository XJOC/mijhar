//! The reference determines which execution paths are safe. A withdrawn
//! metric still has a placement and must never become an ordinary SQL card.

use axum::response::Response;
use bi_engine::EngineError;
use bi_engine::source::{ProjectSource, SourceKind};
use bi_store::builder::{BuilderDef, generate_pivot_sql};
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Question, Widget};
use bi_store::repos::widgets;
use sqlx::SqlitePool;

use super::Target;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query;
use crate::query::filters::FilterValues;
use crate::query::slot::hold;
use crate::routes::catalog::placement;
use crate::routes::input::require;
use crate::state::AppState;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Mode {
    Sql,
    Pivot,
    Period,
    Metric,
}

impl Mode {
    async fn of(pool: &SqlitePool, widget: &Widget) -> Result<Self, AppError> {
        let visual = &widget.visual_config;
        if placement::is_metric(pool, widget).await? {
            require(
                visual.period.is_none()
                    && visual.pivot_levels.is_none()
                    && visual.board_link.is_none(),
            )?;
            return Ok(Self::Metric);
        }
        if visual.period.is_some() {
            require(visual.pivot_levels.is_none() && visual.board_link.is_none())?;
            return Ok(Self::Period);
        }
        if visual.pivot_levels.is_some() {
            return Ok(Self::Pivot);
        }
        Ok(Self::Sql)
    }

    fn require_sql(self) -> Result<(), AppError> {
        require(matches!(self, Self::Sql | Self::Pivot))
    }
}

// Check the whole selected tab before the first sheet can run. Opening each
// actual sheet repeats the check in case its placement has since changed.
pub(in crate::routes) async fn require_export(
    pool: &SqlitePool,
    widget: &Widget,
) -> Result<(), AppError> {
    Mode::of(pool, widget).await?.require_sql()
}

impl Target {
    pub(in crate::routes) fn require_sql(&self) -> Result<(), AppError> {
        self.mode.require_sql()
    }

    pub(in crate::routes) fn allows_rows(&self) -> bool {
        self.mode == Mode::Sql
    }

    pub(super) async fn run_metric(
        &self,
        state: &AppState,
        access: BrowserAccess,
        values: &FilterValues,
    ) -> Result<Response, AppError> {
        self.variables(values)?;
        let slot = self.checked_slot(state, &access, values).await?;
        let output = placement::run(state, &access, &self.widget, values).await?;
        self.check_filters(state, &access, values).await?;
        access
            .deliver(&state.pool, hold(query::json_output(output), slot))
            .await
    }

    pub(in crate::routes) fn cached(
        &self,
        state: &AppState,
        revision: i64,
        key: &FilterValues,
    ) -> Result<Option<Response>, AppError> {
        self.require_sql()?;
        if self.protected {
            return Ok(None);
        }
        let Some(chunks) = state.cache.get_at(revision, self.widget.id, key) else {
            return Ok(None);
        };
        query::pivot::check(&self.widget.visual_config, &chunks)?;
        Ok(Some(query::json_response(chunks)))
    }
}

// Normal card reads omit the builder. Match it back to the exact placement
// before trusting its SQL, including for public hits and file downloads.
pub(super) async fn prepare_widget(
    pool: &SqlitePool,
    widget: &Widget,
    source: &mut ProjectSource,
) -> Result<Mode, AppError> {
    let mode = Mode::of(pool, widget).await?;
    if mode == Mode::Pivot {
        let mut current = widgets::get_with_builder(pool, widget.id).await?.widget;
        let def = current.builder.take();
        if current != *widget {
            return Err(AppError::Conflict);
        }
        prepare_pivot(
            source,
            widget.chart_type,
            &widget.visual_config,
            def.as_ref(),
            &widget.sql_query,
            widget.rows_sql.is_some(),
        )?;
    }
    Ok(mode)
}

pub(in crate::routes) fn prepare_question(
    question: &Question,
    source: &mut ProjectSource,
) -> Result<(), AppError> {
    if question.visual_config.pivot_levels.is_some() {
        prepare_pivot(
            source,
            question.chart_type,
            &question.visual_config,
            question.builder.as_ref(),
            &question.sql_query,
            question.rows_sql.is_some(),
        )?;
    }
    Ok(())
}

fn prepare_pivot(
    source: &mut ProjectSource,
    kind: ChartType,
    visual: &VisualConfig,
    builder: Option<&BuilderDef>,
    sql: &str,
    has_rows: bool,
) -> Result<(), AppError> {
    if source.kind != SourceKind::MySql {
        return Err(EngineError::SourceKindUnsupported.into());
    }
    require(kind == ChartType::Pivot && !has_rows)?;
    let builder = builder.ok_or(AppError::InvalidInput)?;
    require(generate_pivot_sql(builder, visual).is_ok_and(|generated| generated == sql))?;
    query::pivot::cap(visual, source);
    Ok(())
}
