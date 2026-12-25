//! `POST /widgets/:id/rows` and `POST /widgets/:id/rows.csv`: the rows behind
//! a clicked mark. The card is opened and its permission judged exactly as
//! for a run, then its rows source, unless its click is off, is wrapped with
//! a condition on each clicked column. Never cached: the values are many and
//! rarely repeat.

use axum::extract::State;
use axum::response::Response;
use bi_engine::drill::RowsBy;
use bi_engine::executor::{Format, Query};
use bi_engine::limits::Output;
use bi_store::StoreError;
use bi_store::json_fields;
use bi_store::models::{QuerySource, Widget};
use serde::Deserialize;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_output};
use crate::routes::input::{JsonBody, PathParams, require};
use crate::routes::widgets::Target;
use crate::state::AppState;

/// Longest clicked column name and value, in characters.
const COLUMN_CHARS: usize = 64;
const VALUE_CHARS: usize = 1000;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RowsBody {
    filters: FilterValues,
    by: By,
    /// The mark's value in the second dimension of a split chart. Without it
    /// the rows would be more than the ones its figure counts.
    #[serde(default)]
    split: Option<By>,
}

impl RowsBody {
    fn conditions(&self) -> Result<Vec<RowsBy<'_>>, AppError> {
        std::iter::once(&self.by)
            .chain(&self.split)
            .map(By::checked)
            .collect()
    }
}

/// A value of the clicked mark. It is text whatever the column holds:
/// a database compares it with the column, and null is not a value here.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct By {
    column: String,
    value: String,
}

impl By {
    fn checked(&self) -> Result<RowsBy<'_>, AppError> {
        let column_chars = self.column.chars().count();
        require(
            (1..=COLUMN_CHARS).contains(&column_chars)
                && !self.column.chars().any(char::is_control)
                && self.value.chars().count() <= VALUE_CHARS,
        )?;
        Ok(RowsBy {
            column: &self.column,
            value: &self.value,
        })
    }
}

/// At most 1000 rows or 256 KB, and the project's own limits when tighter.
pub async fn rows(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RowsBody>,
) -> Result<Response, AppError> {
    let mut target = Target::open(&state, &access.user, id).await?;
    target.source = query::capped_to_page(target.source);
    let click = Click::of(&target, &body)?;
    let values = target
        .checked_values(&state, &access, &body.filters)
        .await?;
    let slot = target.checked_slot(&state, &access, &values).await?;
    let run = run_context(&target, access.user.id, QuerySource::Drill);
    let output = click
        .read(&state, &target, &values, Format::Json, run)
        .await?;
    target.check_filters(&state, &access, &values).await?;
    access
        .deliver(&state.pool, hold(json_output(output), slot))
        .await
}

/// The same rows as a file, with the limits of `export.csv`.
pub async fn rows_csv(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RowsBody>,
) -> Result<Response, AppError> {
    let target = Target::open(&state, &access.user, id).await?;
    let click = Click::of(&target, &body)?;
    let values = target
        .checked_values(&state, &access, &body.filters)
        .await?;
    let slot = target.checked_slot(&state, &access, &values).await?;
    let run = run_context(&target, access.user.id, QuerySource::Export);
    let output = click
        .read(&state, &target, &values, Format::Csv, run)
        .await?;
    target.check_filters(&state, &access, &values).await?;
    let disposition = format!("attachment; filename=\"widget-{id}-rows.csv\"");
    access
        .deliver(
            &state.pool,
            hold(query::csv_response(&disposition, output)?, slot),
        )
        .await
}

fn run_context(target: &Target, user_id: i64, source: QuerySource) -> RunContext {
    RunContext {
        user_id: Some(user_id),
        project_id: target.project_id,
        widget_id: Some(target.widget.id),
        source,
    }
}

/// The rows source a click on the card opens: none without one, or when the
/// card's click is turned off. The board's `rows` flag is this, so the server
/// refuses exactly what the browser does not offer.
pub(crate) fn rows_source(widget: &Widget) -> Option<&str> {
    let visual = &widget.visual_config;
    let off = visual.click == Some(json_fields::Click::Off)
        || visual.period.is_some()
        || visual.pivot_levels.is_some();
    widget.rows_sql.as_deref().filter(|_| !off)
}

/// What a request asks of a card once it is known to be a good one: the
/// rows source to run and the conditions to wrap around it.
struct Click<'a> {
    sql: &'a str,
    by: Vec<RowsBy<'a>>,
}

impl<'a> Click<'a> {
    /// The click must be well formed and the card must have somewhere to get
    /// rows from, which is checked before a result slot is taken.
    fn of(target: &'a Target, body: &'a RowsBody) -> Result<Self, AppError> {
        if !target.allows_rows() {
            return Err(StoreError::NotFound.into());
        }
        let by = body.conditions()?;
        let sql = rows_source(&target.widget).ok_or(StoreError::NotFound)?;
        Ok(Self { sql, by })
    }

    /// Runs the rows source with the click and writes the run's log row.
    async fn read(
        &self,
        state: &AppState,
        target: &Target,
        values: &FilterValues,
        format: Format,
        run: RunContext,
    ) -> Result<Output, AppError> {
        let vars = target.variables(values)?;
        let query = Query {
            sql: self.sql,
            vars: &vars,
            format,
        };
        query::run_logged_by(state, &target.source, &query, &self.by, run).await
    }
}
