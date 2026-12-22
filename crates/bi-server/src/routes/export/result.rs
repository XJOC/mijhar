//! One result as a file, for a query that is not a dashboard's card: a saved
//! question from its page, or what the editor holds. The route has checked the
//! query for this user; here it runs once, uncached, and is logged as `export`.

use axum::http::HeaderMap;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_engine::source::ProjectSource;
use bi_engine::template::Variable;
use bi_store::models::QuerySource;
use serde::Deserialize;

use super::file::Work;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::log::RunContext;
use crate::query::slot::{Slot, hold};
use crate::query::{self, count_headers};
use crate::routes::widgets::checked_slot;
use crate::state::AppState;

/// The end of the route's path, `export.<format>`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileFormat {
    Csv,
    Xlsx,
    Json,
}

/// What the file is called. The page names the download itself, by the title.
pub(in crate::routes) struct FileName<'a> {
    pub(in crate::routes) stem: &'a str,
    /// The name of a workbook's one sheet.
    pub(in crate::routes) sheet: &'a str,
}

pub(in crate::routes) async fn send(
    state: &AppState,
    browser: BrowserAccess,
    source: &ProjectSource,
    (sql, vars): (&str, &[Variable<'_>]),
    (name, format): (FileName<'_>, FileFormat),
) -> Result<Response, AppError> {
    let run = RunContext {
        user_id: Some(browser.user.id),
        project_id: source.id,
        widget_id: None,
        source: QuerySource::Export,
    };
    let query = |format| Query { sql, vars, format };
    let slot = checked_slot(state, &browser).await?;
    let stem = name.stem;
    let response = match format {
        // The sheet decides how cells are written; the query's format is not read.
        FileFormat::Xlsx => {
            let run = (query(Format::Csv), run);
            return workbook(state, browser, slot, source, run, name).await;
        }
        FileFormat::Csv => {
            let output = query::run_logged(state, source, &query(Format::Csv), run).await?;
            query::csv_response(&format!("attachment; filename=\"{stem}.csv\""), output)?
        }
        FileFormat::Json => {
            let output = query::run_logged(state, source, &query(Format::Json), run).await?;
            query::json_file(&format!("attachment; filename=\"{stem}.json\""), output)?
        }
    };
    browser.deliver(&state.pool, hold(response, slot)).await
}

async fn workbook(
    state: &AppState,
    browser: BrowserAccess,
    slot: Slot,
    source: &ProjectSource,
    (query, run): (Query<'_>, RunContext),
    name: FileName<'_>,
) -> Result<Response, AppError> {
    let mut work = Work::new(state)?;
    let mut sheet = work.book.sheet(name.sheet)?;
    let output = query::run_logged_sheet(state, source, &query, &mut sheet, run).await?;
    browser.recheck(&state.pool).await?;
    work.book.add(sheet);
    let mut headers = HeaderMap::new();
    count_headers(&mut headers, &output);
    let disposition = format!("attachment; filename=\"{}.xlsx\"", name.stem);
    work.save()
        .await?
        .deliver(state, browser, slot, headers, &disposition, None)
        .await
}
