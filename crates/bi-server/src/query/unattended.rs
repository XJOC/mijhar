//! A card's query run for nobody: an alert's check or a report's card. It
//! goes through the same template, guard, executor and project limits as a
//! dashboard run, and writes its `query_logs` row without a user.

use bi_engine::executor::{Format, Query};
use bi_engine::limits::Output;
use bi_store::models::QuerySource;

use super::filters::{self, FilterValues};
use super::log::RunContext;
use crate::error::AppError;
use crate::routes::widgets::Target;
use crate::state::AppState;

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
    let vars = filters::variables(&target.filters, values)?;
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
