//! `GET /dashboards/:id/filters/:name/values`: the list of values of a
//! dashboard filter. Protected dashboards never share cached lists, even
//! when the caller has access to every source.

use axum::body::Bytes;
use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_engine::limits::Output;
use bi_engine::source::ProjectSource;
use bi_store::StoreError;
use bi_store::models::{QuerySource, User};
use bi_store::repos::{dashboards, projects};

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::cache::{self, ValuesOwner};
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_response};
use crate::rbac;
use crate::rbac::content::ContentAccess;
use crate::routes::access::grants_and_folders;
use crate::routes::input::PathParams;
use crate::state::AppState;

pub async fn values(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams((id, name)): PathParams<(i64, String)>,
) -> Result<Response, AppError> {
    let target = Target::open(&state, &access.user, id, &name).await;
    access.recheck(&state.pool).await?;
    let target = target?;
    if !target.protected
        && let Some(chunks) =
            state
                .cache
                .get_values_at(target.revision, target.definition, id, &name)
    {
        return access.deliver(&state.pool, json_response(chunks)).await;
    }
    target.run(&state, access, &name).await
}

/// A list the user may read, with what running its query needs.
struct Target {
    dashboard_id: i64,
    protected: bool,
    revision: i64,
    definition: [u8; 32],
    /// The database the query reads from.
    project_id: i64,
    source: ProjectSource,
    sql: String,
}

impl Target {
    /// A list on a dashboard the user does not see is `403`; one whose
    /// database is off is `project_inactive`.
    async fn open(state: &AppState, user: &User, id: i64, name: &str) -> Result<Self, AppError> {
        let pool = &state.pool;
        let revision = cache::generation(pool).await?;
        let (perms, access) = grants_and_folders(pool, user.role, user.id).await?;
        let content = ContentAccess::load(pool, user.role, &perms).await?;
        if !content.dashboard(id) {
            return Err(AppError::Forbidden);
        }
        let dashboard = dashboards::get(pool, id).await?;
        // Before the filter is looked up, so someone who may not open the
        // dashboard learns nothing about which filters it has.
        rbac::run_check(user.role, &access, dashboard.folder_id, None)?;
        let query = dashboard
            .filters
            .iter()
            .find(|filter| filter.name == name)
            .and_then(|filter| filter.values_query.as_ref())
            .ok_or(StoreError::NotFound)?;
        let database = projects::get(pool, query.project_id).await?;
        rbac::run_check(user.role, &access, dashboard.folder_id, Some(&database))?;
        Ok(Self {
            dashboard_id: id,
            revision,
            definition: cache::definition(&database, &dashboard.filters)?,
            protected: content.protected_dashboard(id),
            project_id: database.id,
            source: query::values_source(state, &database)?,
            sql: query.sql.clone(),
        })
    }

    fn owner(&self) -> ValuesOwner {
        ValuesOwner {
            dashboard_id: self.dashboard_id,
            project_id: self.project_id,
        }
    }

    async fn run(
        &self,
        state: &AppState,
        access: BrowserAccess,
        name: &str,
    ) -> Result<Response, AppError> {
        let slot = state.slots.take().await?;
        access.recheck(&state.pool).await?;
        let run = RunContext {
            user_id: Some(access.user.id),
            project_id: self.project_id,
            widget_id: None,
            source: QuerySource::Dashboard,
        };
        let result = read_list(state, &self.source, &self.sql, run).await;
        access.recheck(&state.pool).await?;
        let chunks = self.chunks(state, name, result?);
        access
            .deliver(&state.pool, hold(json_response(chunks), slot))
            .await
    }

    fn chunks(&self, state: &AppState, name: &str, output: Output) -> Vec<Bytes> {
        if self.protected {
            output.chunks.into_iter().map(Into::into).collect()
        } else {
            state
                .cache
                .keep_values_at(self.revision, self.definition, self.owner(), name, output)
        }
    }
}

/// Runs a value list's query and writes its `query_logs` row. No filter
/// values: a variable in the query has none to take, which is the same answer
/// the editor's preview gives.
pub(super) async fn read_list(
    state: &AppState,
    source: &ProjectSource,
    sql: &str,
    run: RunContext,
) -> Result<Output, AppError> {
    let query = Query {
        sql,
        vars: &[],
        format: Format::Json,
    };
    query::run_logged(state, source, &query, run).await
}

#[cfg(test)]
mod tests;
