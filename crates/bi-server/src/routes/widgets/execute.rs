//! The one query of an opened card, and the row it leaves in `query_logs`.

use bi_engine::executor::{Format, Query};
use bi_engine::limits::Output;
use bi_engine::xlsx::Sheet;
use bi_store::models::{QuerySource, User};

use super::Target;
use super::analytics::Mode;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::query::log::RunContext;
use crate::query::{self, cache};
use crate::routes::input::require;
use crate::state::AppState;

impl Target {
    /// Runs the widget's query for a signed-in user and writes its
    /// `query_logs` row. `values` are already resolved.
    pub(super) async fn execute(
        &self,
        state: &AppState,
        user: &User,
        values: &FilterValues,
        format: Format,
    ) -> Result<Output, AppError> {
        let source = match format {
            Format::Json => QuerySource::Dashboard,
            Format::Csv => QuerySource::Export,
        };
        self.execute_as(state, Some(user.id), source, values, format)
            .await
    }

    /// `execute` for a run that may have no user, such as a public link's.
    pub(in crate::routes) async fn execute_as(
        &self,
        state: &AppState,
        user_id: Option<i64>,
        source: QuerySource,
        values: &FilterValues,
        format: Format,
    ) -> Result<Output, AppError> {
        self.require_sql()?;
        let pivot = self.mode == Mode::Pivot;
        if pivot {
            match (self.public, user_id, source, format) {
                (false, Some(id), QuerySource::Export, Format::Csv) => {
                    return self.export_pivot(state, id, values, None).await;
                }
                (true, None, QuerySource::Public, Format::Json)
                | (false, Some(_), QuerySource::Dashboard, Format::Json) => {}
                _ => return Err(AppError::InvalidInput),
            }
        }
        let public_values;
        let values = if self.public {
            public_values = cache::execution_values(values, &self.definition)?;
            &public_values
        } else {
            values
        };
        let vars = self.variables(values)?;
        let query = Query {
            sql: &self.widget.sql_query,
            vars: &vars,
            format,
        };
        let output = query::run_logged(
            state,
            &self.source,
            &query,
            self.run_context(user_id, source),
        )
        .await?;
        if pivot {
            require(!output.truncated)?;
            query::pivot::check(&self.widget.visual_config, &output.chunks)?;
        }
        Ok(output)
    }

    /// `execute` for an Excel export: the rows go into `sheet`, and the log
    /// row says `export`, as for a CSV.
    pub(in crate::routes) async fn execute_sheet(
        &self,
        state: &AppState,
        user: &User,
        values: &FilterValues,
        sheet: &mut Sheet,
    ) -> Result<Output, AppError> {
        self.require_sql()?;
        require(!self.public)?;
        if self.mode == Mode::Pivot {
            return self.export_pivot(state, user.id, values, Some(sheet)).await;
        }
        let vars = self.variables(values)?;
        // The sheet decides how cells are written; `format` is not read.
        let query = Query {
            sql: &self.widget.sql_query,
            vars: &vars,
            format: Format::Csv,
        };
        let run = self.run_context(Some(user.id), QuerySource::Export);
        query::run_logged_sheet(state, &self.source, &query, sheet, run).await
    }

    pub(super) fn run_context(&self, user_id: Option<i64>, source: QuerySource) -> RunContext {
        RunContext {
            user_id,
            project_id: self.project_id,
            widget_id: Some(self.widget.id),
            source,
        }
    }
}
