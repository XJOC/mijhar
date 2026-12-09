//! `GET /dashboards/:id/filters/:name/values`: the list of values of a
//! dashboard filter whose values come from a query. The list is a run like a
//! widget's, with no filter values: the same checks in the same order (the
//! session, the folder and the query's project through `rbac`, the result
//! cache, then the engine), the same cache, the same log. The answer is the
//! engine's output as it is; the page reads it.

use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_engine::limits::Output;
use bi_engine::source::ProjectSource;
use bi_store::StoreError;
use bi_store::models::{QuerySource, User};
use bi_store::repos::{dashboards, folders, permissions, projects};

use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::query::cache::ValuesOwner;
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_response};
use crate::rbac;
use crate::routes::input::PathParams;
use crate::state::AppState;

pub async fn values(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams((id, name)): PathParams<(i64, String)>,
) -> Result<Response, AppError> {
    let target = Target::open(&state, &user, id, &name).await?;
    if let Some(chunks) = state.cache.get_values(id, &name) {
        return Ok(json_response(chunks));
    }
    let slot = state.slots.take().await?;
    let output = target.execute(&state, &user).await?;
    let chunks = state.cache.keep_values(target.owner(), &name, output);
    Ok(hold(json_response(chunks), slot))
}

/// A list the user may read, with what running its query needs.
struct Target {
    dashboard_id: i64,
    /// The project the query reads from, which may not be the dashboard's.
    project_id: i64,
    source: ProjectSource,
    sql: String,
}

impl Target {
    /// A list the user may not read is `403` whether or not its project is
    /// active; an admin asking for an inactive project gets
    /// `project_inactive`.
    async fn open(state: &AppState, user: &User, id: i64, name: &str) -> Result<Self, AppError> {
        let pool = &state.pool;
        let dashboard = dashboards::get(pool, id).await?;
        let folder = folders::get(pool, dashboard.folder_id).await?;
        let home = projects::get(pool, folder.project_id).await?;
        let perms = permissions::for_user(pool, user.id).await?;
        // Before the filter is looked up, so someone who may not open the
        // dashboard learns nothing about which filters it has.
        if !rbac::can_open_folder(user.role, &perms, &home, &folder) {
            return Err(AppError::Forbidden);
        }
        let query = dashboard
            .filters
            .into_iter()
            .find(|filter| filter.name == name)
            .and_then(|filter| filter.values_query)
            .ok_or(StoreError::NotFound)?;
        let away = if query.project_id == home.id {
            None
        } else {
            Some(projects::get(pool, query.project_id).await?)
        };
        let project = away.as_ref().unwrap_or(&home);
        if !rbac::can_run_widget(user.role, &perms, &home, &folder, project) {
            return Err(AppError::Forbidden);
        }
        Ok(Self {
            dashboard_id: id,
            project_id: project.id,
            source: query::values_source(state, project)?,
            sql: query.sql,
        })
    }

    fn owner(&self) -> ValuesOwner {
        ValuesOwner {
            dashboard_id: self.dashboard_id,
            project_id: self.project_id,
        }
    }

    /// Runs the list's query and writes its `query_logs` row. No filter
    /// values: a variable in the query has none to take, which is the same
    /// answer the editor's preview gives.
    async fn execute(&self, state: &AppState, user: &User) -> Result<Output, AppError> {
        let query = Query {
            sql: &self.sql,
            vars: &[],
            format: Format::Json,
        };
        let run = RunContext {
            user_id: Some(user.id),
            project_id: self.project_id,
            widget_id: None,
            source: QuerySource::Dashboard,
        };
        query::run_logged(state, &self.source, &query, run).await
    }
}

#[cfg(test)]
mod tests;
