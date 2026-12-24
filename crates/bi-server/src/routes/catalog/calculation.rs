//! A metric is executable only against the live, approved outputs of its model.
//! Neither the generated SQL nor review columns go into a widget or the cache.

mod result;
#[cfg(test)]
pub(super) mod revocation_tests;
mod scope;
#[cfg(test)]
mod tests;

use bi_engine::executor::{self, Format, Query};
use bi_engine::limits::Output;
use bi_engine::source::Sources;
use bi_store::builder::BuilderDef;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::{Project, QuerySource};
use bi_store::repos::catalog::{Meaning, MetricBindings, MetricFormula, Model, ModelField};

pub(crate) use self::result::Amounts;
use self::scope::Scope;
use super::source::Source;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::query::log::RunContext;
use crate::routes::build;
use crate::routes::questions::metric::{self, ApprovedField, Formula, Unit};
use crate::state::AppState;
use crate::{query, rbac};

const TABLE: &str = "metric_source";

pub(crate) struct Bound {
    project: Project,
    sql: String,
    filters: Vec<DashboardFilter>,
    scope: Scope,
}

pub(crate) struct Preview<'a> {
    pub(crate) source: &'a Source,
    pub(crate) model: &'a Model,
    pub(crate) before: Option<&'a MetricFormula>,
    pub(crate) after: &'a MetricFormula,
    pub(crate) bindings: &'a MetricBindings,
    pub(crate) filters: &'a [DashboardFilter],
    pub(crate) values: &'a FilterValues,
}

fn unit(value: &str) -> Option<Unit> {
    match value {
        "riyal" => Some(Unit::Riyal),
        "halala" => Some(Unit::Halala),
        _ => None,
    }
}

fn money(field: &ModelField) -> Option<ApprovedField<'_>> {
    let exact = matches!(
        field.data_type.as_str(),
        "tinyint" | "smallint" | "mediumint" | "int" | "integer" | "bigint" | "decimal" | "numeric"
    );
    if field.meaning != Meaning::Money || !exact {
        return None;
    }
    Some(ApprovedField {
        key: &field.key,
        column: &field.column,
        unit: unit(field.unit.as_deref()?)?,
    })
}

fn validate<'a>(
    formula: &MetricFormula,
    fields: &[ApprovedField<'a>],
) -> Result<metric::Validated<'a>, AppError> {
    let formula = Formula {
        unit: unit(&formula.unit).ok_or(AppError::InvalidInput)?,
        gross: &formula.gross,
        returns: &formula.returns,
        discounts: formula.discounts.as_deref(),
    };
    metric::validate(formula, fields).map_err(|_| AppError::Conflict)
}

fn definition(
    source: &BuilderDef,
    fields: &[ModelField],
    before: Option<&MetricFormula>,
    after: &MetricFormula,
    scope: &Scope,
) -> Result<BuilderDef, AppError> {
    if !rbac::structured(source) || before.is_some_and(|old| old.unit != after.unit) {
        return Err(AppError::Conflict);
    }
    let approved: Vec<_> = fields.iter().filter_map(money).collect();
    let proposed = validate(after, &approved)?;
    let mut result = match before {
        Some(current) => proposed.compare(TABLE, validate(current, &approved)?),
        None => proposed.compile(TABLE),
    }
    .map_err(|_| AppError::Conflict)?;
    let totals = result.source.as_mut().ok_or(AppError::Conflict)?;
    totals.source = Some(Box::new(source.clone()));
    totals.conditions = scope.conditions();
    Ok(result)
}

/// The caller authorizes the board and resolves either an authoring source or
/// the published source of the exact metric referenced by the private card.
pub(crate) fn bind(
    source: &Source,
    model: &Model,
    formula: &MetricFormula,
    bindings: &MetricBindings,
    filters: &[DashboardFilter],
) -> Result<Bound, AppError> {
    let bound = prepare(source, model, None, formula, bindings, filters)?;
    // A new placement must already be runnable without any dashboard inputs.
    let empty = FilterValues::new();
    let vars = bound.scope.variables(filters, &empty)?;
    let rendered = bi_engine::template::render(&bound.sql, &vars)?;
    bi_engine::guard::check(&rendered.sql, &source.project.db_name)?;
    Ok(bound)
}

fn prepare(
    source: &Source,
    model: &Model,
    before: Option<&MetricFormula>,
    after: &MetricFormula,
    bindings: &MetricBindings,
    filters: &[DashboardFilter],
) -> Result<Bound, AppError> {
    if !source.project.is_active {
        return Err(AppError::ProjectInactive);
    }
    let fields = source.available(model)?;
    let scope = scope::resolve(&fields, bindings, filters)?;
    let def = definition(&source.def, &fields, before, after, &scope)?;
    // Revalidate the complete tree, including the source, against the builder limits.
    let sql = build::written(&def, &source.project)?;
    Ok(Bound {
        project: source.project.clone(),
        sql,
        filters: filters.to_vec(),
        scope,
    })
}

/// The authorized private run holds a result slot until its response is delivered.
pub(crate) async fn run(
    state: &AppState,
    browser: &BrowserAccess,
    bound: &Bound,
    widget_id: i64,
    values: &FilterValues,
) -> Result<Output, AppError> {
    let output = execute(state, browser, bound, Some(widget_id), values).await?;
    result::read(&output, false)?;
    Ok(output)
}

/// No placement is needed to check a first publication. Reviews never return
/// engine output, so the result slot can be released after reading one row.
pub(crate) async fn preview(
    state: &AppState,
    browser: &BrowserAccess,
    input: Preview<'_>,
) -> Result<Amounts, AppError> {
    browser.admin_stamp()?;
    let bound = prepare(
        input.source,
        input.model,
        input.before,
        input.after,
        input.bindings,
        input.filters,
    )?;
    let _slot = state.slots.take().await?;
    let output = execute(state, browser, &bound, None, input.values).await?;
    result::read(&output, input.before.is_some())
}

async fn execute(
    state: &AppState,
    browser: &BrowserAccess,
    bound: &Bound,
    widget_id: Option<i64>,
    values: &FilterValues,
) -> Result<Output, AppError> {
    browser.recheck(&state.pool).await?;
    let mut source = query::runnable_source(state, &bound.project)?;
    // One aggregate row with at most two DECIMALs and the JSON envelope.
    source.limits.max_rows = source.limits.max_rows.min(1);
    source.limits.max_bytes = source.limits.max_bytes.min(1024);
    let vars = bound.scope.variables(&bound.filters, values)?;
    let query = Query {
        sql: &bound.sql,
        vars: &vars,
        format: Format::Json,
    };
    let context = RunContext {
        user_id: Some(browser.user.id),
        project_id: source.id,
        widget_id,
        source: if widget_id.is_some() {
            QuerySource::Dashboard
        } else {
            QuerySource::Editor
        },
    };
    // As in the schema check, don't reuse a pool keyed only by the project id.
    let execution = executor::execute_checked(
        &Sources::new(),
        &state.limiter,
        &source,
        &query,
        browser.recheck(&state.pool),
    )
    .await?;
    let result = query::logged(state, context, execution).await;
    browser.recheck(&state.pool).await?;
    result
}
