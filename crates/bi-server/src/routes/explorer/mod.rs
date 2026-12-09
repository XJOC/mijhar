//! The table explorer: `GET /projects/:id/schema`, and a table's rows and
//! CSV export. Every request checks, in order: the session (the extractor),
//! `can_browse_tables` through `rbac`, the project being active, then the
//! engine. Nothing here is cached; the engine keeps the catalog itself.

mod names;
mod params;
mod schema;

use axum::Json;
use axum::extract::State;
use axum::http::{HeaderName, HeaderValue};
use axum::response::{IntoResponse, Response};
use bi_engine::explorer;
use bi_engine::source::ProjectSource;
use bi_store::StoreError;
use bi_store::models::{Project, QuerySource, User};
use bi_store::repos::recent_views::Kind;
use bi_store::repos::{permissions, projects};

use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_response};
use crate::rbac;
use crate::routes::input::{PathParams, QueryParams};
use crate::routes::me;
use crate::state::AppState;

pub use self::names::labels;
use self::params::TableParams;
use self::schema::SchemaBody;

const HAS_NEXT: HeaderName = HeaderName::from_static("x-has-next");

/// Not written to `query_logs`: it reads the catalog, not the user's data.
pub async fn schema(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let source = browsable_source(&state, &user, id).await?;
    let catalog = explorer::schema(&state.sources, &state.limiter, &source).await?;
    Ok(Json(SchemaBody::from(&*catalog)).into_response())
}

/// One page of the table: the engine's JSON as it is, and `X-Has-Next`
/// beside it, since the body is written before the engine knows.
pub async fn rows(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams((id, table)): PathParams<(i64, String)>,
    QueryParams(params): QueryParams<TableParams>,
) -> Result<Response, AppError> {
    let source = browsable_source(&state, &user, id).await?;
    let query = params.query(&table)?;
    let page = params.page()?;
    let slot = state.slots.take().await?;
    let page = explorer::browse(&state.sources, &state.limiter, &source, &query, page).await;
    let has_next = page.has_next;
    let run = run_context(&user, &source, QuerySource::Explorer);
    let output = query::logged(&state, run, page.execution).await?;
    if params.opens_the_table() {
        let target = format!("{}/{table}", source.id);
        me::note_view(&state, user.id, Kind::Table, &target).await;
    }
    let mut response = json_response(output.chunks.into_iter().map(Into::into).collect());
    let has_next = HeaderValue::from_static(if has_next { "true" } else { "false" });
    response.headers_mut().insert(HAS_NEXT, has_next);
    Ok(hold(response, slot))
}

/// The whole table with the same sort, search and filter as a page, cut at
/// the project's limits. The file takes the table's name only after the
/// engine found the table in the catalog.
pub async fn export(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams((id, table)): PathParams<(i64, String)>,
    QueryParams(params): QueryParams<TableParams>,
) -> Result<Response, AppError> {
    let source = browsable_source(&state, &user, id).await?;
    let query = params.query(&table)?;
    let slot = state.slots.take().await?;
    let execution = explorer::export(&state.sources, &state.limiter, &source, &query).await;
    let run = run_context(&user, &source, QuerySource::Export);
    let output = query::logged(&state, run, execution).await?;
    Ok(hold(
        query::csv_response(&disposition(&table), output)?,
        slot,
    ))
}

/// RFC 6266 `filename*`: a table name may hold any character, so every byte
/// outside `attr-char` is percent-encoded and the header stays ASCII.
fn disposition(table: &str) -> String {
    let mut value = String::from("attachment; filename*=UTF-8''");
    for byte in table.bytes() {
        if byte.is_ascii_alphanumeric() || b"!#$&+-.^_`|~".contains(&byte) {
            value.push(char::from(byte));
        } else {
            value.push_str(&format!("%{byte:02X}"));
        }
    }
    value.push_str(".csv");
    value
}

fn run_context(user: &User, source: &ProjectSource, kind: QuerySource) -> RunContext {
    RunContext {
        user_id: Some(user.id),
        project_id: source.id,
        widget_id: None,
        source: kind,
    }
}

/// The project the user may browse. A project the user may not browse is
/// `403` whether or not it exists, so a viewer cannot tell which ids are
/// taken; only an admin sees `404`.
async fn browsable_project(
    state: &AppState,
    user: &User,
    project_id: i64,
) -> Result<Project, AppError> {
    let perms = permissions::for_user(&state.pool, user.id).await?;
    let project = match projects::get(&state.pool, project_id).await {
        Err(StoreError::NotFound) if !rbac::is_admin(user.role) => {
            return Err(AppError::Forbidden);
        }
        found => found?,
    };
    if !rbac::can_browse_project(user.role, &perms, &project) {
        return Err(AppError::Forbidden);
    }
    Ok(project)
}

/// The source of a project the user may browse, and that may run queries.
async fn browsable_source(
    state: &AppState,
    user: &User,
    project_id: i64,
) -> Result<ProjectSource, AppError> {
    let project = browsable_project(state, user, project_id).await?;
    query::runnable_source(state, &project)
}

#[cfg(test)]
mod tests;

/// Needs `just test-db`.
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;
