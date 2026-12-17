//! The table explorer: `GET /projects/:id/schema`, and a table's rows and
//! CSV export. Every request checks, in order: the session (the extractor),
//! the grant on the database through `rbac`, the database being on, then the
//! engine. Nothing here is cached; the engine keeps the catalog itself.

mod names;
mod params;
mod schema;

use axum::Json;
use axum::body::Body;
use axum::extract::State;
use axum::http::header;
use axum::http::{HeaderName, HeaderValue};
use axum::response::{IntoResponse, Response};
use bi_engine::explorer;
use bi_engine::source::ProjectSource;
use bi_store::models::{Project, QuerySource, User};
use bi_store::repos::permissions;
use bi_store::repos::recent_views::Kind;
use futures_util::{StreamExt, stream};

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_response};
use crate::routes::access;
use crate::routes::input::{PathParams, QueryParams};
use crate::routes::me;
use crate::state::AppState;

pub use self::names::labels;
use self::params::TableParams;
use self::schema::SchemaBody;

const HAS_NEXT: HeaderName = HeaderName::from_static("x-has-next");

/// Not written to `query_logs`: it reads the catalog, not the user's data.
pub async fn schema(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Response, AppError> {
    let source = used_source(&state, &access.user, id).await?;
    access.recheck(&state.pool).await?;
    let catalog = explorer::schema(&state.sources, &state.limiter, &source).await?;
    deliver(
        state,
        access,
        Json(SchemaBody::from(&*catalog)).into_response(),
        None,
    )
    .await
}

/// One page of the table: the engine's JSON as it is, and `X-Has-Next`
/// beside it, since the body is written before the engine knows.
pub async fn rows(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams((id, table)): PathParams<(i64, String)>,
    QueryParams(params): QueryParams<TableParams>,
) -> Result<Response, AppError> {
    let source = used_source(&state, &access.user, id).await?;
    let query = params.query(&table)?;
    let page = params.page()?;
    let slot = execution_slot(&state, &access).await?;
    let page = explorer::browse(&state.sources, &state.limiter, &source, &query, page).await;
    let has_next = page.has_next;
    let run = run_context(&access.user, &source, QuerySource::Explorer);
    let output = query::logged(&state, run, page.execution).await?;
    let visit = params
        .opens_the_table()
        .then(|| format!("{}/{table}", source.id));
    let mut response = json_response(output.chunks.into_iter().map(Into::into).collect());
    let has_next = HeaderValue::from_static(if has_next { "true" } else { "false" });
    response.headers_mut().insert(HAS_NEXT, has_next);
    deliver(state, access, hold(response, slot), visit).await
}

/// The whole table with the same sort, search and filter as a page, cut at
/// the project's limits. The file takes the table's name only after the
/// engine found the table in the catalog.
pub async fn export(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams((id, table)): PathParams<(i64, String)>,
    QueryParams(params): QueryParams<TableParams>,
) -> Result<Response, AppError> {
    let source = used_source(&state, &access.user, id).await?;
    let query = params.query(&table)?;
    let slot = execution_slot(&state, &access).await?;
    let execution = explorer::export(&state.sources, &state.limiter, &source, &query).await;
    let run = run_context(&access.user, &source, QuerySource::Export);
    let output = query::logged(&state, run, execution).await?;
    let response = query::csv_response(&disposition(&table), output)?;
    deliver(state, access, hold(response, slot), None).await
}

async fn execution_slot(
    state: &AppState,
    access: &BrowserAccess,
) -> Result<query::slot::Slot, AppError> {
    #[cfg(test)]
    revision_tests::waiting();
    let slot = state.slots.take().await?;
    access.recheck(&state.pool).await?;
    Ok(slot)
}

// Before headers we can still return 401/403. Once headers are committed,
// abort the stream on a changed review, including before its first chunk.
async fn deliver(
    state: AppState,
    access: BrowserAccess,
    mut response: Response,
    visit: Option<String>,
) -> Result<Response, AppError> {
    access.recheck(&state.pool).await?;
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    Ok(response.map(move |body| {
        let pending = (body.into_data_stream(), state, access, visit);
        Body::from_stream(stream::try_unfold(
            pending,
            |(mut data, state, access, visit)| async move {
                let Some(chunk) = data.next().await else {
                    // A partially denied page must not enter recent views.
                    if let Some(target) = visit
                        && access.recheck(&state.pool).await.is_ok()
                    {
                        me::note_view(&state, access.user.id, Kind::Table, &target).await;
                    }
                    return Ok::<_, std::io::Error>(None);
                };
                let chunk = chunk.map_err(std::io::Error::other)?;
                access
                    .recheck(&state.pool)
                    .await
                    .map_err(|_| std::io::Error::other("access ended"))?;
                Ok(Some((chunk, (data, state, access, visit))))
            },
        ))
    }))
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

/// `access::used_project` with the user's grants read for it.
async fn used_project(state: &AppState, user: &User, project_id: i64) -> Result<Project, AppError> {
    let perms = permissions::for_user(&state.pool, user.id).await?;
    access::used_project(&state.pool, user.role, &perms, project_id).await
}

/// The source of a project the user uses, and that may run queries.
async fn used_source(
    state: &AppState,
    user: &User,
    project_id: i64,
) -> Result<ProjectSource, AppError> {
    let project = used_project(state, user, project_id).await?;
    query::runnable_source(state, &project)
}

#[cfg(test)]
mod tests;

/// Needs `just test-db`.
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;

#[cfg(test)]
mod revision_tests;
