//! A card's query run for nobody: an alert's check or a report's card. It
//! goes through the same template, guard, executor and project limits as a
//! dashboard run, and writes its `query_logs` row without a user.

use bi_engine::executor::{Format, Query};
use bi_engine::limits::Output;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::QuerySource;

use super::filters::FilterValues;
use super::log::RunContext;
use crate::error::AppError;
use crate::routes::input::require;
use crate::routes::widgets::Target;
use crate::state::AppState;

/// Public links and mail have no signed-in viewer to prove membership for.
/// Even an empty selection cannot make a linked dashboard safe to pin.
pub(crate) fn require_independent(defined: &[DashboardFilter]) -> Result<(), AppError> {
    require(defined.iter().all(|filter| filter.depends_on.is_none()))
}

/// Runs the card with `values` (relative dates already resolved) and reads
/// at most `max_rows` rows, or fewer where the project allows fewer. The
/// caller holds a result slot while the output is in memory.
pub async fn run(
    state: &AppState,
    target: &Target,
    source: QuerySource,
    values: &FilterValues,
    max_rows: u64,
) -> Result<Output, AppError> {
    require_independent(&target.filters)?;
    let vars = target.variables(values)?;
    let mut project = target.source.clone();
    project.limits.max_rows = project.limits.max_rows.min(max_rows);
    let query = Query {
        sql: &target.widget.sql_query,
        vars: &vars,
        format: Format::Json,
    };
    let context = RunContext {
        user_id: None,
        project_id: target.project_id,
        widget_id: Some(target.widget.id),
        source,
    };
    super::run_logged(state, &project, &query, context).await
}

#[cfg(test)]
pub(crate) fn branch_filters(project_id: i64, linked: bool) -> Vec<DashboardFilter> {
    let mut filters = ["region", "city"].map(|name| {
        let sql = format!(
            "SELECT DISTINCT {name} FROM branches WHERE {name} IS NOT NULL ORDER BY {name}"
        );
        let mut filter = crate::test_support::fixtures::values_filter(name, project_id, &sql);
        filter.multiple = false;
        filter
    });
    filters[1].depends_on = linked.then(|| "region".to_owned());
    filters.into()
}
