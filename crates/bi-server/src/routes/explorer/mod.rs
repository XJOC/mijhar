//! The table explorer: `GET /projects/:id/schema`, and a table's rows and
//! CSV export. Every request checks, in order: the session (the extractor),
//! the grant on the database through `rbac`, the database being on, then the
//! engine. Nothing here is cached; the engine keeps the catalog itself.

pub(crate) mod discovery;
mod names;
mod params;
mod schema;
mod selected;

use axum::Json;
use axum::extract::State;
use axum::http::{HeaderName, HeaderValue};
use axum::response::{IntoResponse, Response};
use bi_engine::explorer;
use bi_engine::source::ProjectSource;
use bi_store::models::{QuerySource, User};
use bi_store::repos::recent_views::Kind;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_response};
use crate::rbac::browse::{self, BrowseScope};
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
    let (project, scope) = browse::load(&state.pool, &access.user, id).await?;
    let response = match scope {
        BrowseScope::Full => {
            let source = query::runnable_source(&state, &project)?;
            access.recheck(&state.pool).await?;
            let catalog = explorer::schema(&state.sources, &state.limiter, &source).await?;
            Json(SchemaBody::from(&*catalog)).into_response()
        }
        BrowseScope::Selected(selection) => {
            let catalog =
                discovery::selected_catalog(&state, &access, &project, &selection).await?;
            Json(SchemaBody::from(&catalog)).into_response()
        }
    };
    deliver(state, access, response, None).await
}

/// One page of the table: the engine's JSON as it is, and `X-Has-Next`
/// beside it, since the body is written before the engine knows.
pub async fn rows(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams((id, table)): PathParams<(i64, String)>,
    QueryParams(params): QueryParams<TableParams>,
) -> Result<Response, AppError> {
    let (project, scope) = browse::load(&state.pool, &access.user, id).await?;
    let (output, has_next, slot) = match scope {
        BrowseScope::Selected(selection) => {
            let query = params.query(&table)?;
            selected::execute(
                &state,
                &access,
                &project,
                &selection,
                &query,
                Some(params.page()?),
            )
            .await?
        }
        BrowseScope::Full => {
            let source = query::runnable_source(&state, &project)?;
            let query = params.query(&table)?;
            let page = params.page()?;
            let slot = execution_slot(&state, &access).await?;
            let page =
                explorer::browse(&state.sources, &state.limiter, &source, &query, page).await;
            let run = run_context(&access.user, &source, QuerySource::Explorer);
            let output = query::logged(&state, run, page.execution).await?;
            (output, page.has_next, slot)
        }
    };
    let visit = params.opens_the_table().then(|| format!("{id}/{table}"));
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
    let (project, scope) = browse::load(&state.pool, &access.user, id).await?;
    let (output, slot) = match scope {
        BrowseScope::Selected(selection) => {
            let query = params.query(&table)?;
            let (output, _, slot) =
                selected::execute(&state, &access, &project, &selection, &query, None).await?;
            (output, slot)
        }
        BrowseScope::Full => {
            let source = query::runnable_source(&state, &project)?;
            let query = params.query(&table)?;
            let slot = execution_slot(&state, &access).await?;
            let execution = explorer::export(&state.sources, &state.limiter, &source, &query).await;
            let run = run_context(&access.user, &source, QuerySource::Export);
            (query::logged(&state, run, execution).await?, slot)
        }
    };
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

async fn deliver(
    state: AppState,
    access: BrowserAccess,
    response: Response,
    visit: Option<String>,
) -> Result<Response, AppError> {
    let Some(target) = visit else {
        return access.deliver(&state.pool, response).await;
    };
    let pool = state.pool.clone();
    let record = pending_visit(state, access.user.id, target).await;
    // The delivery guard rechecks access after the snapshot and again at EOF.
    access
        .deliver_with_completion(&pool, response, record)
        .await
}

async fn pending_visit(
    state: AppState,
    user_id: i64,
    target: String,
) -> Option<impl Future<Output = ()> + Send + 'static> {
    // A new revision between the last delivery check and the write must
    // invalidate this visit, even if the same grant was restored.
    let Ok(revision) = query::cache::generation(&state.pool).await else {
        tracing::warn!(user_id, "recent view not noted");
        return None;
    };
    Some(async move {
        if me::record_open(&state, user_id, Kind::Table, &target, revision)
            .await
            .is_err()
        {
            tracing::warn!(user_id, "recent view not noted");
        }
    })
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

#[cfg(test)]
mod tests;

/// Needs `just test-db`.
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;

#[cfg(test)]
mod revision_tests;

#[cfg(test)]
mod delivery_tests {
    use super::*;
    use crate::test_support::{self, api_request, signed_in};
    use axum::body::Body;
    use axum::extract::FromRequestParts;
    use axum::http::Method;
    use bi_store::models::Role;
    use bi_store::repos::recent_views;
    use futures_util::{StreamExt, stream};

    #[tokio::test]
    async fn dropped_or_failed_page_does_not_record_a_visit() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (user, cookie) = signed_in(&state.pool, "reader@example.com", Role::Viewer, 3600)
            .await
            .unwrap();
        for read_error in [false, true] {
            let request = api_request(Method::GET, "/", Some(&cookie), None);
            let access = BrowserAccess::from_request_parts(&mut request.into_parts().0, &state)
                .await
                .unwrap();
            let chunks = stream::iter([Ok("[1,"), Err(std::io::Error::other("read failed"))]);
            let page = Response::new(Body::from_stream(chunks));
            let response = deliver(state.clone(), access, page, Some("1/orders".into()))
                .await
                .unwrap();
            let mut data = response.into_body().into_data_stream();
            assert_eq!(data.next().await.unwrap().unwrap(), "[1,");
            if read_error {
                assert!(data.next().await.unwrap().is_err());
                assert!(data.next().await.is_none());
            }
            drop(data);
            assert!(
                recent_views::list(&state.pool, user.id)
                    .await
                    .unwrap()
                    .is_empty()
            );
        }
    }
}
