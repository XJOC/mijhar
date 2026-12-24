//! `POST /widgets/:id/export.xlsx` and `POST /dashboards/:id/export.xlsx`.
//! The card's workbook has the one sheet of its rows; the dashboard's has an
//! overview and a sheet per query card. Both run through the same checks as
//! the CSV export and write the rows straight into a file on disk.

mod about;
mod cards;
mod file;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;
mod report;
pub(super) mod result;
#[cfg(test)]
mod tests;
mod words;

use axum::extract::State;
use axum::http::HeaderMap;
use axum::response::Response;
use bi_store::models::{Dashboard, Role, User};
use bi_store::repos::{dashboards, tabs, widgets};
use serde::Deserialize;
use tokio::time::Instant;

use self::cards::{Done, Line};
use self::file::Work;
use self::report::{Cut, Failed, Report};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::count_headers;
use crate::query::filters::{self, FilterValues};
use crate::rbac::FolderAccess;
use crate::rbac::content::ContentAccess;
use crate::routes::access::{grants_and_folders, open_dashboard};
use crate::routes::filter_values::check_board;
use crate::routes::input::{JsonBody, PathParams};
use crate::routes::widgets::{RunBody, Target, analytics, linked_scope};
use crate::state::AppState;

pub async fn widget(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RunBody>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let target = Target::open(&state, user, id).await?;
    target.require_sql()?;
    let values = target
        .checked_values(&state, &browser, &body.filters)
        .await?;
    let slot = state.slots.take().await?;
    browser.recheck(&state.pool).await?;
    let mut work = Work::new(&state)?;
    let mut sheet = work.book.sheet(&target.widget.title)?;
    target.check_filters(&state, &browser, &values).await?;
    let output = target
        .execute_sheet(&state, user, &values, &mut sheet)
        .await?;
    browser.recheck(&state.pool).await?;
    work.book.add(sheet);
    let mut headers = HeaderMap::new();
    count_headers(&mut headers, &output);
    let disposition = format!("attachment; filename=\"widget-{id}.xlsx\"");
    let saved = work.save().await?;
    target.check_filters(&state, &browser, &values).await?;
    saved
        .deliver(&state, browser, slot, headers, &disposition, None)
        .await
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DashboardBody {
    filters: FilterValues,
    tab_id: Option<i64>,
}

pub async fn dashboard(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<DashboardBody>,
) -> Result<Response, AppError> {
    let began = Instant::now();
    let permit = state.exports.try_take()?;
    let (dashboard, access, scope) = open(&state, &browser.user, id, body.tab_id).await?;
    // The filters are the board's, so a name it does not define is refused
    // once, here, as a run refuses it, and not once per card.
    // Today is read once, so every card of the file counts from the same day.
    let values = filters::resolve_today(&state, &dashboard.filters, &body.filters)?;
    filters::variables(&dashboard.filters, &values)?;
    access.check_filters(&state, &browser, &values).await?;
    let slot = state.slots.take().await?;
    browser.recheck(&state.pool).await?;
    let mut work = Work::new(&state)?;
    work.book.start_overview(words::ABOUT_SHEET)?;
    let lines = tokio::time::timeout_at(
        began + state.exports.budget,
        cards::run(&state, &browser, &access, &values, scope.cards, &mut work),
    )
    .await
    .map_err(|_| AppError::ExportTimeout)??;
    browser.recheck(&state.pool).await?;
    if lines
        .iter()
        .all(|line| matches!(line.done, Done::Failed { .. }))
    {
        return Err(AppError::ExportAllFailed);
    }
    let overview = about::overview(
        &dashboard.title,
        &browser.user,
        &dashboard.filters,
        &values,
        &lines,
        scope.left_out,
    );
    work.book.write_overview(&overview)?;
    let saved = tokio::time::timeout_at(began + state.exports.budget, work.save())
        .await
        .map_err(|_| AppError::ExportTimeout)??;
    access.check_filters(&state, &browser, &values).await?;
    let (headers, disposition) = dashboard_headers(&dashboard, id, &lines);
    saved
        .deliver(&state, browser, slot, headers, &disposition, Some(permit))
        .await
}

struct WorkbookAccess {
    role: Role,
    dashboard_id: i64,
    linked: Option<[u8; 32]>,
    folders: FolderAccess,
    content: ContentAccess,
}

impl WorkbookAccess {
    async fn check_filters(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        values: &FilterValues,
    ) -> Result<(), AppError> {
        browser.recheck(&state.pool).await?;
        check_board(state, &browser.user, self.dashboard_id, values).await?;
        let board = dashboards::get(&state.pool, self.dashboard_id).await?;
        if linked_scope(state, &board).await? != self.linked {
            return Err(AppError::Conflict);
        }
        browser.recheck(&state.pool).await
    }

    async fn target(&self, state: &AppState, id: i64) -> Result<Target, AppError> {
        Target::open_with(
            state,
            self.role,
            &self.folders,
            &self.content,
            Some(self.dashboard_id),
            id,
        )
        .await
    }
}

/// The dashboard if the user sees its folder, the user's access, and the
/// cards in scope.
async fn open(
    state: &AppState,
    user: &User,
    id: i64,
    tab_id: Option<i64>,
) -> Result<(Dashboard, WorkbookAccess, cards::Selection), AppError> {
    let pool = &state.pool;
    let (perms, folders) = grants_and_folders(pool, user.role, user.id).await?;
    let dashboard = open_dashboard(pool, &folders, id).await?;
    let content = ContentAccess::load(pool, user.role, &perms).await?;
    if !content.dashboard(id) {
        return Err(AppError::Forbidden);
    }
    let access = WorkbookAccess {
        role: user.role,
        dashboard_id: id,
        linked: linked_scope(state, &dashboard).await?,
        folders,
        content,
    };
    let tabs = tabs::list(pool, id).await?;
    let widgets = widgets::list(pool, id).await?;
    for widget in &widgets {
        if !widget.chart_type.is_text() && (tab_id.is_none() || widget.tab_id == tab_id) {
            analytics::require_export(pool, widget).await?;
        }
    }
    let scope = cards::select(&tabs, widgets, tab_id)?;
    Ok((dashboard, access, scope))
}

/// The report of what the file lacks, and the file's name.
fn dashboard_headers(dashboard: &Dashboard, id: i64, lines: &[Line]) -> (HeaderMap, String) {
    let mut headers = HeaderMap::new();
    let report = Report {
        sheets: 1 + lines
            .iter()
            .filter(|line| matches!(line.done, Done::Sheet { .. }))
            .count(),
        failed: lines
            .iter()
            .filter_map(|line| match line.done {
                Done::Failed { code } => Some(Failed {
                    id: line.card.id,
                    title: line.card.title.clone(),
                    code,
                }),
                Done::Sheet { .. } => None,
            })
            .collect(),
        truncated: lines
            .iter()
            .filter_map(|line| match line.done {
                Done::Sheet {
                    rows,
                    truncated: true,
                    ..
                } => Some(Cut {
                    id: line.card.id,
                    title: line.card.title.clone(),
                    rows,
                }),
                _ => None,
            })
            .collect(),
    };
    if let Some(value) = report.header() {
        headers.insert(report::REPORT, value);
    }
    let stem = report::file_stem(&dashboard.title, &format!("dashboard-{id}"));
    let disposition = format!(
        "attachment; filename*=UTF-8''{}.xlsx",
        report::percent_encode(&stem)
    );
    (headers, disposition)
}
