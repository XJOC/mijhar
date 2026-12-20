use axum::response::Response;
use bi_engine::EngineError;
use bi_engine::executor::{self, Format, Query};
use bi_engine::json::JsonWriter;
use bi_engine::limits::{Limits, Output};
use bi_engine::source::{SourceKind, Sources};
use bi_store::decimal::Decimal;
use bi_store::models::{ChartType, QuerySource};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::types::chrono::NaiveDate;

use super::calendar::{self, Plan, Segment};
use super::source::Daily;
use super::{private, sql};
use crate::auth::BrowserAccess;
use crate::dates;
use crate::error::AppError;
use crate::query;
use crate::query::filters::{self, FilterValues};
use crate::query::log::RunContext;
use crate::query::scan::{self, Cell, Handlers};
use crate::query::slot::hold;
use crate::routes::input::require;
use crate::routes::widgets::Target;
use crate::state::AppState;

pub(crate) async fn run(
    state: &AppState,
    access: BrowserAccess,
    target: &Target,
    values: &FilterValues,
) -> Result<Response, AppError> {
    let card = &target.widget;
    require(
        card.chart_type == ChartType::Kpi
            && card.rows_sql.is_none()
            && card.question.is_none()
            && target.source.kind == SourceKind::MySql,
    )?;
    let period = card
        .visual_config
        .period
        .as_ref()
        .ok_or(AppError::InvalidInput)?;
    let now = dates::now();
    let offset = calendar::offset(&period.time_zone)?;
    let resolved = filters::resolve_relative(&target.filters, values, now, offset)?;
    let vars = target.variables(&resolved)?;
    let plan = calendar::plan(period, &resolved, now)?;
    let slot = target.checked_slot(state, &access, &resolved).await?;
    let input = definition(state, target).await?;
    let daily = Daily::check(&input, &target.filters)?;
    let extra = metadata(&plan)?;
    let limits = limits(target.source.limits, &extra)?;
    let output = if plan.segments.is_empty() {
        Ok(JsonWriter::new(limits, daily.columns)?.finish())
    } else {
        let verify = current(state, target, &access);
        let sources = daily.verify(state, &target.source, verify).await;
        target.check_filters(state, &access, &resolved).await?;
        let sources = sources?;
        let statement = sql::compile(&daily, &plan.segments, &vars)?;
        let mut vars = vars;
        vars.extend(statement.bindings());
        let query = Query {
            sql: &statement.sql,
            vars: &vars,
            format: Format::Json,
        };
        execute(state, &sources, target, &query, limits, access.user.id).await
    };
    current(state, target, &access).await?;
    if definition(state, target).await?.builder != input.builder {
        return Err(AppError::Conflict);
    }
    target.check_filters(state, &access, &resolved).await?;
    let output = output?;
    check_output(&output, daily.columns, &plan.segments)?;
    let response = hold(answer(output, extra)?, slot);
    access.deliver(&state.pool, response).await
}

// Edits on an unprotected board need not advance the session revision.
async fn current(
    state: &AppState,
    target: &Target,
    access: &BrowserAccess,
) -> Result<(), AppError> {
    access.recheck(&state.pool).await?;
    let fresh = Target::open(state, &access.user, target.widget.id).await?;
    if fresh.widget != target.widget
        || fresh.filters != target.filters
        || fresh.source != target.source
    {
        return Err(AppError::Conflict);
    }
    Ok(())
}

/// Target::open omits the builder. Never mix a newer definition with an
/// already authorized placement, even on unprotected dashboards.
async fn definition(state: &AppState, target: &Target) -> Result<WidgetInput, AppError> {
    let card = &target.widget;
    private(state, card.dashboard_id, Some(card.id)).await?;
    let mut current = widgets::get_with_builder(&state.pool, card.id)
        .await?
        .widget;
    let builder = current.builder.take();
    if current != *card {
        return Err(AppError::Conflict);
    }
    Ok(WidgetInput {
        question_id: current.question.map(|q| q.id),
        tab_id: current.tab_id,
        title: current.title,
        chart_type: current.chart_type,
        sql_query: current.sql_query,
        body: current.body,
        visual_config: current.visual_config,
        rows_sql: current.rows_sql,
        position: current.position,
        width: current.width,
        height: current.height,
        project_id: current.project_id,
        builder,
    })
}

async fn execute(
    state: &AppState,
    sources: &Sources,
    target: &Target,
    query: &Query<'_>,
    limits: Limits,
    user_id: i64,
) -> Result<Output, AppError> {
    let context = RunContext {
        user_id: Some(user_id),
        project_id: target.project_id,
        widget_id: Some(target.widget.id),
        source: QuerySource::Dashboard,
    };
    let mut source = target.source.clone();
    source.limits = limits;
    let execution = executor::execute(sources, &state.limiter, &source, query).await;
    query::logged(state, context, execution).await
}

pub(super) fn check_output(
    output: &Output,
    columns: [&str; 2],
    segments: &[Segment],
) -> Result<(), AppError> {
    if output.truncated {
        return Err(EngineError::OutputTooSmall.into());
    }
    let mut matched = false;
    let mut last = None;
    let mut count = 0;
    let handlers = Handlers {
        on_columns: |actual: Vec<String>| {
            matched = actual == columns;
            matched.then_some(()).ok_or(())
        },
        on_row: |row: Vec<Cell>| {
            let [Cell::Text(day), amount] = row.as_slice() else {
                return Err(());
            };
            let date = NaiveDate::parse_from_str(day, "%Y-%m-%d").map_err(|_| ())?;
            if date.to_string() != *day
                || last.is_some_and(|previous| previous >= date)
                || !segments
                    .iter()
                    .any(|s| s.start <= *day && *day < s.end_exclusive)
            {
                return Err(());
            }
            match amount {
                Cell::Null => {}
                Cell::Number(value) | Cell::Text(value) if Decimal::parse(value).is_some() => {}
                _ => return Err(()),
            }
            last = Some(date);
            count += 1;
            Ok(())
        },
    };
    if scan::scan(&output.chunks, handlers) != Some(false) || !matched || count != output.rows {
        return Err(EngineError::ColumnUnreadable.into());
    }
    Ok(())
}

pub(super) fn metadata(plan: &Plan) -> Result<Vec<u8>, AppError> {
    let mut extra = br#","period":"#.to_vec();
    serde_json::to_writer(&mut extra, &plan.options)
        .map_err(|_| AppError::Internal("period metadata"))?;
    extra.push(b'}');
    Ok(extra)
}

pub(super) fn limits(mut limits: Limits, extra: &[u8]) -> Result<Limits, AppError> {
    // Two 800-day windows. Even a float printed without an exponent fits
    // in 384 bytes per row including its date and JSON delimiters.
    limits.max_rows = limits.max_rows.min(1600);
    limits.max_bytes = limits
        .max_bytes
        .min(640 * 1024)
        .checked_sub(extra.len().saturating_sub(1))
        .ok_or(EngineError::OutputTooSmall)?;
    Ok(limits)
}

pub(super) fn answer(mut output: Output, extra: Vec<u8>) -> Result<Response, AppError> {
    // Keep the engine's exact DECIMAL spelling and all its existing chunks.
    if output.chunks.last_mut().and_then(Vec::pop) != Some(b'}') {
        return Err(AppError::Internal("period output"));
    }
    output.chunks.push(extra);
    Ok(query::json_output(output))
}
