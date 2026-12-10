//! `/admin/query-logs`: the log of runs, read. The rows hold no SQL and no
//! parameters, so there is none to leave out.

mod around;
#[cfg(test)]
mod around_tests;
mod attention;
#[cfg(test)]
mod attention_tests;
mod body;
#[cfg(test)]
mod facets_tests;
mod groups;
#[cfg(test)]
mod groups_tests;
mod params;
#[cfg(test)]
mod runs_tests;
#[cfg(test)]
mod test_data;

use axum::Json;
use axum::extract::State;
use bi_store::repos::query_logs;
use serde::Serialize;

pub use self::around::around;
use self::body::RunBody;
pub use self::groups::groups;
use self::params::LogParams;
use crate::auth::AdminUser;
use crate::dates;
use crate::error::AppError;
use crate::routes::input::QueryParams;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct RunsBody {
    runs: Vec<RunBody>,
    /// Every run the filters let through, on all pages.
    total: i64,
    next_cursor: Option<String>,
}

pub async fn list(
    _admin: AdminUser,
    State(state): State<AppState>,
    QueryParams(params): QueryParams<LogParams>,
) -> Result<Json<RunsBody>, AppError> {
    let filter = params.filter(dates::now())?;
    let page = params.page()?;
    let total = query_logs::count(&state.pool, &filter).await?;
    // One run past the page says whether there is another page.
    let read = page.limit + 1;
    let mut runs = query_logs::page(&state.pool, &filter, page.sort, page.after, read).await?;
    let more = runs.len() > page.limit as usize;
    runs.truncate(page.limit as usize);
    let last = runs.last().filter(|_| more);
    let next_cursor = last.map(|run| params::cursor_after(page.sort, run));
    Ok(Json(RunsBody {
        runs: runs.into_iter().map(Into::into).collect(),
        total,
        next_cursor,
    }))
}
