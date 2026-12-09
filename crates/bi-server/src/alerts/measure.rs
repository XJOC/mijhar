//! Reading the number now: the card's query with the alert's filter values,
//! through the same template, guard, executor, project limits and shared
//! slots as any run, but never through the cache (a cached number is up to
//! a minute old, and an alert is about the number now).

use bi_engine::EngineError;
use bi_engine::executor::{Format, Query};
use bi_store::json_fields::{AlertValue, KpiMode, PublicFilters};
use bi_store::models::{ChartType, QuerySource};
use bi_store::repos::alerts::Op;
use sqlx::types::chrono::NaiveDateTime;

use super::value::{self, Reading, SAMPLE_ROWS, Shape};
use super::{Failure, Rule};
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::log::RunContext;
use crate::query::{self};
use crate::routes::widgets::Target;
use crate::state::AppState;

/// What a read of the card found.
#[derive(Debug)]
pub struct Measured {
    pub reading: Reading,
    /// The filter values the query ran with, relative dates resolved.
    pub values: FilterValues,
}

/// Reads the number of `rule` from the card at `now`. Any failure is
/// returned as its code, ready to be written on the alert.
pub async fn measure(
    state: &AppState,
    rule: &Rule<'_>,
    target: &Target,
    now: NaiveDateTime,
) -> Result<Measured, Failure> {
    let values = filters::resolve_relative(
        &target.filters,
        &as_values(rule.filters),
        now,
        state.config.utc_offset,
    )?;
    let output = run(state, target, rule, &values).await?;
    let shape = shape(rule, target);
    let reading = value::read(&output, shape).map_err(|why| Failure {
        code: why.code(),
        retryable: false,
    })?;
    Ok(Measured { reading, values })
}

fn as_values(filters: &PublicFilters) -> FilterValues {
    filters.0.clone()
}

async fn run(
    state: &AppState,
    target: &Target,
    rule: &Rule<'_>,
    values: &FilterValues,
) -> Result<bi_engine::limits::Output, AppError> {
    let vars = filters::variables(&target.filters, values)?;
    // One number needs one row, and a table needs its first few: the read
    // stops there instead of at the project's limit.
    let mut source = target.source.clone();
    source.limits.max_rows = source.limits.max_rows.min(rows_wanted(rule, target));
    let query = Query {
        sql: &target.widget.sql_query,
        vars: &vars,
        format: Format::Json,
    };
    let context = RunContext {
        user_id: None,
        project_id: target.project_id,
        widget_id: Some(target.widget.id),
        source: QuerySource::Alert,
    };
    // The result is held in memory until it is read, like any run.
    let _slot = state.slots.take().await?;
    query::run_logged(state, &source, &query, context).await
}

/// A card that is a number, or an alert on whether rows appear, reads the
/// top of the result; a column picked over all rows reads them all.
fn rows_wanted(rule: &Rule<'_>, target: &Target) -> u64 {
    match shape(rule, target) {
        Shape::Card { .. } => 1,
        Shape::Rows => u64::try_from(SAMPLE_ROWS).unwrap_or(1),
        Shape::Column { .. } => u64::MAX,
    }
}

/// Which number of the card the alert watches. A `kpi` that compares its last
/// row with the one before reads that last row.
pub fn shape<'a>(rule: &'a Rule<'_>, target: &'a Target) -> Shape<'a> {
    let config = &target.widget.visual_config;
    match (rule.op, rule.value) {
        (Op::Rows, _) => Shape::Rows,
        (_, AlertValue::Column(pick)) => Shape::Column {
            name: &pick.column,
            pick: pick.pick,
        },
        (_, AlertValue::Card(_))
            if target.widget.chart_type == ChartType::Kpi
                && config.kpi_mode == Some(KpiMode::Series) =>
        {
            match config.y.first() {
                Some(name) => Shape::Column {
                    name,
                    pick: bi_store::json_fields::Pick::Last,
                },
                None => Shape::Card { preferred: None },
            }
        }
        (_, AlertValue::Card(_)) => Shape::Card {
            preferred: config.y.first().map(String::as_str),
        },
    }
}

impl From<AppError> for Failure {
    fn from(err: AppError) -> Self {
        let retryable = matches!(
            err,
            AppError::Engine(
                EngineError::QueryTimeout
                    | EngineError::SourceUnavailable
                    | EngineError::Unavailable
            )
        );
        Self {
            code: err.code(),
            retryable,
        }
    }
}
