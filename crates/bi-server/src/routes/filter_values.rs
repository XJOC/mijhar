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
use bi_store::models::{Dashboard, QuerySource, User};
use bi_store::repos::{dashboards, projects, users};
use serde::Deserialize;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::cache::{self, ValuesOwner};
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_response};
use crate::rbac;
use crate::rbac::content::ContentAccess;
use crate::routes::access::grants_and_folders;
use crate::routes::input::{PathParams, QueryParams, require};
use crate::state::AppState;

pub(crate) mod linked;
mod pair;

pub(crate) use linked::{check_board, check_values};
pub(crate) use pair::validate;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Options {
    parent: Option<String>,
}

pub(super) async fn values(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams((id, name)): PathParams<(i64, String)>,
    QueryParams(options): QueryParams<Options>,
) -> Result<Response, AppError> {
    let target = Target::open(&state, &access.user, id, &name).await;
    access.recheck(&state.pool).await?;
    let target = target?;
    if let Some(relation) = &target.relation {
        return relation
            .list(&state, &target, access, &name, options.parent.as_ref())
            .await;
    }
    require(options.parent.is_none())?;
    if let Some(chunks) = target.cached(&state, &name) {
        target.recheck(&state, &access.user, &name).await?;
        return access.deliver(&state.pool, json_response(chunks)).await;
    }
    target.run(&state, access, &name).await
}

async fn check_reader(state: &AppState, user: &User) -> Result<(), AppError> {
    let current = users::get(&state.pool, user.id).await?;
    if !current.is_active || (current.role, current.role_id) != (user.role, user.role_id) {
        return Err(AppError::Forbidden);
    }
    Ok(())
}

struct Board {
    dashboard: Dashboard,
    access: rbac::FolderAccess,
    revision: i64,
    protected: bool,
}

impl Board {
    async fn open(state: &AppState, user: &User, id: i64) -> Result<Self, AppError> {
        let pool = &state.pool;
        let revision = cache::generation(pool).await?;
        let (perms, access) = grants_and_folders(pool, user.role, user.id).await?;
        let content = ContentAccess::load(pool, user.role, &perms).await?;
        if !content.dashboard(id) {
            return Err(AppError::Forbidden);
        }
        let dashboard = dashboards::get(pool, id).await?;
        // Authorize before looking up a name, including a missing one.
        rbac::run_check(user.role, &access, dashboard.folder_id, None)?;
        let protected = content.protected_dashboard(id);
        if dashboard.filters.iter().any(|f| f.depends_on.is_some()) {
            // A protected board cannot retain the evidence required by a pair.
            if protected {
                return Err(AppError::Forbidden);
            }
            check_reader(state, user).await?;
        }
        Ok(Self {
            dashboard,
            access,
            protected,
            revision,
        })
    }

    async fn target(&self, state: &AppState, user: &User, name: &str) -> Result<Target, AppError> {
        let board = &self.dashboard;
        let query = board
            .filters
            .iter()
            .find(|filter| filter.name == name)
            .and_then(|filter| filter.values_query.as_ref())
            .ok_or(StoreError::NotFound)?;
        let database = projects::get(&state.pool, query.project_id).await?;
        rbac::run_check(user.role, &self.access, board.folder_id, Some(&database))?;
        let source = query::values_source(state, &database)?;
        let (sql, relation) = linked::for_list(&board.filters, name, &source, query)?;
        let definition = if relation.is_some() {
            cache::definition(
                &database,
                (&board.filters, board.updated_at.to_string(), user.role_id),
            )?
        } else {
            cache::definition(&database, &board.filters)?
        };
        if cache::generation(&state.pool).await? != self.revision {
            return Err(AppError::Forbidden);
        }
        Ok(Target {
            dashboard_id: board.id,
            revision: self.revision,
            definition,
            protected: self.protected,
            project_id: database.id,
            source,
            sql: sql.to_owned(),
            relation,
        })
    }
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
    // Never the unconstrained child query. Only its guarded template may run.
    sql: String,
    relation: Option<linked::Relation>,
}

impl Target {
    /// A list on a dashboard the user does not see is `403`; one whose
    /// database is off is `project_inactive`.
    async fn open(state: &AppState, user: &User, id: i64, name: &str) -> Result<Self, AppError> {
        Board::open(state, user, id)
            .await?
            .target(state, user, name)
            .await
    }

    // A folder move or a source edit may not advance the field revision.
    async fn recheck(&self, state: &AppState, user: &User, name: &str) -> Result<(), AppError> {
        if self.relation.is_none() {
            check_reader(state, user).await?;
        }
        let current = Self::open(state, user, self.dashboard_id, name).await?;
        if current.revision != self.revision || current.protected != self.protected {
            return Err(AppError::Forbidden);
        }
        if current.definition != self.definition {
            return Err(AppError::Conflict);
        }
        Ok(())
    }

    fn cached(&self, state: &AppState, name: &str) -> Option<Vec<Bytes>> {
        if self.protected || self.relation.is_some() {
            return None;
        }
        state
            .cache
            .get_values_at(self.revision, self.definition, self.dashboard_id, name)
    }

    fn context(&self, user: &User) -> RunContext {
        RunContext {
            user_id: Some(user.id),
            project_id: self.project_id,
            widget_id: None,
            source: QuerySource::Dashboard,
        }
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
        require(self.relation.is_none())?;
        let slot = state.slots.take().await?;
        self.recheck(state, &access.user, name).await?;
        access.recheck(&state.pool).await?;
        let run = self.context(&access.user);
        let result = read_list(state, &self.source, &self.sql, run).await;
        access.recheck(&state.pool).await?;
        self.recheck(state, &access.user, name).await?;
        let chunks = self.chunks(state, name, result?);
        access
            .deliver(&state.pool, hold(json_response(chunks), slot))
            .await
    }

    fn chunks(&self, state: &AppState, name: &str, output: Output) -> Vec<Bytes> {
        if self.protected || self.relation.is_some() {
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
mod data_tests;
#[cfg(test)]
mod linked_tests;
#[cfg(test)]
mod tests;
