//! One result as a file, for a query that is not a dashboard's card: a saved
//! question from its page, or what the editor holds. The route has checked the
//! query for this user; here it runs once, uncached, and is logged as `export`.

use axum::http::HeaderMap;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_engine::limits::{Limits, Output};
use bi_engine::source::ProjectSource;
use bi_engine::template::Variable;
use bi_engine::xlsx::Sheet;
use bi_store::json_fields::VisualConfig;
use bi_store::models::QuerySource;
use serde::Deserialize;

use super::file::Work;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::log::RunContext;
use crate::query::slot::{Slot, hold};
use crate::query::{self, count_headers};
use crate::routes::widgets::analytics_export;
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

/// The query as the route checked it.
#[derive(Clone, Copy)]
pub(in crate::routes) struct Asked<'a> {
    pub(in crate::routes) sql: &'a str,
    pub(in crate::routes) vars: &'a [Variable<'a>],
    /// Set for a multi-level pivot, whose subtotals share the rows. It is
    /// checked as a whole before a file holds any of it, as on its card.
    pub(in crate::routes) pivot: Option<&'a VisualConfig>,
}

impl Asked<'_> {
    /// Access is read again before the result or its error leaves, because a
    /// grant can end during the query.
    async fn output(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
        source: &ProjectSource,
        format: Format,
        sheet: Option<&mut Sheet>,
    ) -> Result<Output, AppError> {
        let run = RunContext {
            user_id: Some(browser.user.id),
            project_id: source.id,
            widget_id: None,
            source: QuerySource::Export,
        };
        let query = |format| Query {
            sql: self.sql,
            vars: self.vars,
            format,
        };
        let output = match (self.pivot, sheet) {
            (Some(visual), sheet) => query::run_logged(state, source, &query(Format::Json), run)
                .await
                .and_then(|json| checked_pivot(visual, source.limits, json, format, sheet)),
            (None, Some(sheet)) => {
                query::run_logged_sheet(state, source, &query(format), sheet, run).await
            }
            (None, None) => query::run_logged(state, source, &query(format), run).await,
        };
        browser.recheck(&state.pool).await?;
        output
    }
}

/// A JSON file is the run as it was checked; the others are written from it.
fn checked_pivot(
    visual: &VisualConfig,
    limits: Limits,
    json: Output,
    format: Format,
    sheet: Option<&mut Sheet>,
) -> Result<Output, AppError> {
    if format == Format::Json {
        query::pivot::check(visual, &json.chunks)?;
        return Ok(json);
    }
    analytics_export::write(visual, limits, json, sheet)
}

/// The finished file, holding its slot until the last chunk. The route takes
/// the slot and delivers the file, because each has its own check to repeat
/// after the wait and after the run.
pub(in crate::routes) async fn file(
    state: &AppState,
    browser: &BrowserAccess,
    slot: Slot,
    source: &ProjectSource,
    asked: Asked<'_>,
    (name, format): (FileName<'_>, FileFormat),
) -> Result<Response, AppError> {
    let stem = name.stem;
    let response = match format {
        FileFormat::Xlsx => {
            let mut work = Work::new(state)?;
            let mut sheet = work.book.sheet(name.sheet)?;
            // The sheet decides how cells are written; the format is not read.
            let output = asked
                .output(state, browser, source, Format::Csv, Some(&mut sheet))
                .await?;
            work.book.add(sheet);
            let mut headers = HeaderMap::new();
            count_headers(&mut headers, &output);
            let disposition = format!("attachment; filename=\"{stem}.xlsx\"");
            work.save().await?.respond(headers, &disposition, None)?
        }
        FileFormat::Csv => {
            let output = asked
                .output(state, browser, source, Format::Csv, None)
                .await?;
            query::csv_response(&format!("attachment; filename=\"{stem}.csv\""), output)?
        }
        FileFormat::Json => {
            let output = asked
                .output(state, browser, source, Format::Json, None)
                .await?;
            query::json_file(&format!("attachment; filename=\"{stem}.json\""), output)?
        }
    };
    Ok(hold(response, slot))
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;

    #[test]
    fn a_pivots_json_file_is_the_whole_checked_run_or_nothing() {
        let visual: VisualConfig = serde_json::from_value(json!({
            "click": "off", "x": "region", "col_col": "channel", "y": ["amount"],
            "pivot_levels": {
                "children": ["city"], "measures": [{ "as": "amount", "fn": "sum" }]
            }
        }))
        .unwrap();
        let file = |second: Value, truncated: bool| {
            let run = json!({
                "columns": ["__level", "__all", "region", "city", "channel", "amount"],
                "rows": [[0, 1, null, null, null, 9], second],
                "truncated": truncated,
            });
            let bytes = serde_json::to_vec(&run).unwrap();
            let output = Output {
                chunks: vec![bytes.clone()],
                rows: 2,
                truncated,
            };
            let limits = Limits {
                max_rows: 10,
                max_bytes: 4096,
            };
            checked_pivot(&visual, limits, output, Format::Json, None)
                .map(|file| file.chunks == [bytes])
        };
        let city = json!([2, 0, "A", "B", "web", 9]);
        assert!(file(city.clone(), false).unwrap());
        let cut = file(city, true).unwrap_err();
        assert_eq!(cut.code(), "pivot_too_large", "rows are missing");
        let again = json!([0, 1, null, null, null, 9]);
        let broken = file(again, false).unwrap_err();
        assert_eq!(broken.code(), "invalid_input", "a total came twice");
    }
}
