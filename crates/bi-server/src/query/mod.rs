//! Where the server meets the engine: a project row becomes the engine's
//! `ProjectSource` here and nowhere else, a run's result becomes a response
//! body here, and a project's pool is dropped here when the project changes.

pub mod cache;
pub mod exports;
pub mod filters;
pub mod log;
pub(crate) mod pivot;
pub mod rate;
#[cfg(test)]
mod saved_filter_tests;
pub mod scan;
pub mod slot;
pub mod unattended;

use std::convert::Infallible;
use std::time::Duration;

use axum::body::{Body, Bytes};
use axum::http::{HeaderMap, HeaderName, HeaderValue, header};
use axum::response::{IntoResponse, Response};
use bi_engine::drill::RowsBy;
use bi_engine::executor::{self, Execution, Format, Query};
use bi_engine::limits::{Limits, Output};
use bi_engine::source::{Connection, Password, ProjectSource, SourceKind};
use bi_engine::xlsx::Sheet;
use bi_store::models::Project;

use crate::error::AppError;
use crate::query::log::RunContext;
use crate::state::AppState;

/// The project's settings as the engine takes them. The admin routes only
/// store values above zero, so a value that does not fit is a broken row.
///
/// This is the one place a stored password is decrypted, so every way of
/// running a query (run, export, preview, test, explorer, value lists) meets
/// the same rules about the key.
pub fn project_source(state: &AppState, project: &Project) -> Result<ProjectSource, AppError> {
    let out_of_range = |_| AppError::Internal("project limits out of range");
    Ok(ProjectSource {
        id: project.id,
        kind: SourceKind::from_name(&project.kind)?,
        connection: connection(state, project)?,
        db_name: project.db_name.clone(),
        max_connections: u32::try_from(project.max_connections).map_err(out_of_range)?,
        limits: Limits {
            max_rows: u64::try_from(project.max_rows).map_err(out_of_range)?,
            max_bytes: usize::try_from(project.max_bytes).map_err(out_of_range)?,
        },
        query_timeout: Duration::from_millis(
            u64::try_from(project.query_timeout_ms).map_err(out_of_range)?,
        ),
    })
}

fn connection(state: &AppState, project: &Project) -> Result<Connection, AppError> {
    if let Some(key) = &project.env_url_key {
        return Ok(Connection::EnvUrl(key.clone()));
    }
    let (Some(host), Some(port), Some(user)) =
        (&project.db_host, project.db_port, &project.db_user)
    else {
        return Err(AppError::Internal("project has no connection"));
    };
    let password = match &project.db_password_enc {
        None => None,
        Some(sealed) => {
            let key = state
                .config
                .secret_key
                .as_ref()
                .ok_or(AppError::SecretKeyMissing)?;
            let plain = key.open(sealed).map_err(|_| {
                tracing::warn!(project_id = project.id, "stored password cannot be opened");
                AppError::SecretKeyMismatch
            })?;
            Some(Password::new(plain))
        }
    };
    Ok(Connection::Fields {
        host: host.clone(),
        port: u16::try_from(port).map_err(|_| AppError::Internal("project port out of range"))?,
        user: user.clone(),
        password,
    })
}

/// The source of a project that may run queries: an inactive one runs none.
pub fn runnable_source(state: &AppState, project: &Project) -> Result<ProjectSource, AppError> {
    if !project.is_active {
        return Err(AppError::ProjectInactive);
    }
    project_source(state, project)
}

/// The most a value list or a page of rows reads, whatever its project
/// allows: the page takes the whole answer in at once, so a longer one is cut.
const PAGE_MAX_ROWS: u64 = 1000;
const PAGE_MAX_BYTES: usize = 256 * 1024;

/// `source` with the limits of a page, or its own when they are tighter.
pub fn capped_to_page(mut source: ProjectSource) -> ProjectSource {
    source.limits.max_rows = source.limits.max_rows.min(PAGE_MAX_ROWS);
    source.limits.max_bytes = source.limits.max_bytes.min(PAGE_MAX_BYTES);
    source
}

/// `runnable_source` with the limits of a value list.
pub fn values_source(state: &AppState, project: &Project) -> Result<ProjectSource, AppError> {
    runnable_source(state, project).map(capped_to_page)
}

/// Runs one query, writes its `query_logs` row, and returns its output or
/// the engine's error. Every query a user runs goes through here.
pub async fn run_logged(
    state: &AppState,
    source: &ProjectSource,
    query: &Query<'_>,
    run: RunContext,
) -> Result<Output, AppError> {
    let execution = executor::execute(&state.sources, &state.limiter, source, query).await;
    logged(state, run, execution).await
}

/// `run_logged` with the rows written into `sheet`. The returned output
/// carries the row count and the cut flag, and no chunks.
pub async fn run_logged_sheet(
    state: &AppState,
    source: &ProjectSource,
    query: &Query<'_>,
    sheet: &mut Sheet,
    run: RunContext,
) -> Result<Output, AppError> {
    let execution =
        executor::execute_sheet(&state.sources, &state.limiter, source, query, sheet).await;
    logged(state, run, execution).await
}

/// `run_logged` for the rows behind a clicked mark.
pub async fn run_logged_by(
    state: &AppState,
    source: &ProjectSource,
    query: &Query<'_>,
    by: &RowsBy<'_>,
    run: RunContext,
) -> Result<Output, AppError> {
    let execution = executor::execute_by(&state.sources, &state.limiter, source, query, by).await;
    logged(state, run, execution).await
}

/// Writes the `query_logs` row of a finished run and returns its output or
/// the engine's error. Every run ends here, whichever engine call made it.
pub async fn logged(
    state: &AppState,
    run: RunContext,
    execution: Execution,
) -> Result<Output, AppError> {
    log::write(&state.pool, run, &execution).await;
    into_output(execution)
}

/// The run's output, or the engine's error as the response.
fn into_output(execution: Execution) -> Result<Output, AppError> {
    match (execution.output, execution.error) {
        (Some(output), None) => Ok(output),
        (_, Some(error)) => Err(error.into()),
        (None, None) => Err(AppError::Internal("execution without output or error")),
    }
}

/// The output's chunks as one body, each chunk a frame of its own: they are
/// never joined into one buffer.
pub fn chunked_body(chunks: Vec<Bytes>) -> Body {
    Body::from_stream(futures_util::stream::iter(
        chunks.into_iter().map(Ok::<_, Infallible>),
    ))
}

/// A run's JSON result (`{"columns", "rows", "truncated"}`) as the engine
/// wrote it.
pub fn json_response(chunks: Vec<Bytes>) -> Response {
    (
        [(header::CONTENT_TYPE, "application/json")],
        chunked_body(chunks),
    )
        .into_response()
}

/// `json_response` for an output that is not kept in the cache.
pub fn json_output(output: Output) -> Response {
    json_response(output.chunks.into_iter().map(Bytes::from).collect())
}

const ROW_COUNT: HeaderName = HeaderName::from_static("x-row-count");
const TRUNCATED: HeaderName = HeaderName::from_static("x-truncated");

/// `X-Row-Count`, and `X-Truncated` when the export was cut. Every export
/// says the same, whatever its format.
pub fn count_headers(headers: &mut HeaderMap, output: &Output) {
    headers.insert(ROW_COUNT, HeaderValue::from(output.rows));
    if output.truncated {
        headers.insert(TRUNCATED, HeaderValue::from_static("true"));
    }
}

/// A CSV export under `disposition`. The file holds the data only; a cut
/// export says so in `X-Truncated`, which the page reads because it
/// downloads through `fetch`.
pub fn csv_response(disposition: &str, output: Output) -> Result<Response, AppError> {
    file_response("text/csv; charset=utf-8", disposition, output)
}

/// `csv_response` for a run's JSON result, which the page rewrites as one
/// object per row before it saves the file.
pub fn json_file(disposition: &str, output: Output) -> Result<Response, AppError> {
    file_response("application/json", disposition, output)
}

fn file_response(
    content_type: &'static str,
    disposition: &str,
    output: Output,
) -> Result<Response, AppError> {
    let disposition = HeaderValue::try_from(disposition)
        .map_err(|_| AppError::Internal("export file name is not a header value"))?;
    let mut headers = HeaderMap::new();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
    headers.insert(header::CONTENT_DISPOSITION, disposition);
    count_headers(&mut headers, &output);
    let chunks = output.chunks.into_iter().map(Bytes::from).collect();
    Ok((headers, chunked_body(chunks)).into_response())
}

/// Runs `SELECT 1` through the full query path, so a pass means the URL, the
/// network, the login and the session setup all work.
pub async fn test_connection(state: &AppState, project: &Project) -> Result<(), AppError> {
    let source = project_source(state, project)?;
    let query = Query {
        sql: "SELECT 1",
        vars: &[],
        format: Format::Json,
    };
    let execution = executor::execute(&state.sources, &state.limiter, &source, &query).await;
    match execution.error {
        Some(error) => Err(error.into()),
        None => Ok(()),
    }
}

/// Called after a project is changed or deleted: its cached results go, and
/// its pool closes, so the next query connects with the new settings.
pub fn forget_project(state: &AppState, project_id: i64) {
    state.cache.forget_project(project_id);
    // Closing waits for running queries (each within its timeout); the admin
    // who saved the project does not wait for them.
    tokio::spawn(state.sources.invalidate(project_id));
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use bi_store::repos::projects;
    use serde_json::json;

    use super::*;
    use crate::test_support::{self, call, fixtures, signed_in};

    #[tokio::test]
    async fn project_limits_reach_the_engine() {
        let (_dir, state) = test_support::state().await.unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let source = project_source(&state, &project).unwrap();
        assert_eq!(source.kind, SourceKind::MySql);
        assert_eq!(
            source.connection,
            Connection::EnvUrl("ALPHA_URL".to_owned())
        );
        assert_eq!(source.max_connections, 3);
        assert_eq!(source.limits.max_rows, 5000);
        assert_eq!(source.limits.max_bytes, 8_388_608);
        assert_eq!(source.query_timeout, Duration::from_secs(10));
    }

    #[tokio::test]
    async fn a_value_list_reads_at_most_a_thousand_rows_and_256_kb() {
        let (_dir, state) = test_support::state().await.unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let source = values_source(&state, &project).unwrap();
        assert_eq!(source.limits.max_rows, 1000);
        assert_eq!(source.limits.max_bytes, 256 * 1024);
        assert_eq!(source.max_connections, 3);

        // A project that allows less keeps its own limits.
        let mut tight = project.clone();
        tight.max_rows = 20;
        tight.max_bytes = 4096;
        let source = values_source(&state, &tight).unwrap();
        assert_eq!(
            (source.limits.max_rows, source.limits.max_bytes),
            (20, 4096)
        );

        tight.is_active = false;
        assert!(matches!(
            values_source(&state, &tight),
            Err(AppError::ProjectInactive)
        ));
    }

    #[tokio::test]
    async fn an_inactive_project_runs_nothing() {
        let (_dir, state) = test_support::state().await.unwrap();
        let project = fixtures::project(&state.pool, "alpha", false).await;
        assert!(matches!(
            runnable_source(&state, &project),
            Err(AppError::ProjectInactive)
        ));
        let mut broken = project;
        broken.is_active = true;
        broken.max_rows = -1;
        assert!(matches!(
            runnable_source(&state, &broken),
            Err(AppError::Internal(_))
        ));
    }

    #[tokio::test]
    async fn a_missing_variable_answers_a_code_without_its_name() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let uri = format!("/api/v1/admin/projects/{}/test", project.id);
        let sent = call(&state, Method::POST, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
        assert!(
            !sent
                .body
                .to_string()
                .contains(project.env_url_key.as_deref().unwrap())
        );

        let sent = call(
            &state,
            Method::POST,
            "/api/v1/admin/projects/999/test",
            &cookie,
            None,
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
        assert!(projects::get(&state.pool, 999).await.is_err());
    }

    /// Needs `just test-db`: a project on the live database passes the test,
    /// then points at a variable that is never set. Only a dropped pool can
    /// notice, since the old one still holds a working URL.
    #[cfg(feature = "live-db")]
    #[tokio::test]
    async fn changing_a_project_drops_its_pool() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::live_project(&state.pool, 5000).await;
        let test_uri = format!("/api/v1/admin/projects/{}/test", project.id);
        let sent = call(&state, Method::POST, &test_uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::OK, json!({ "ok": true }))
        );

        let mut fields = fixtures::project_fields(&project);
        fields["env_url_key"] = json!("MIJHAR_TEST_NEVER_SET_URL");
        let uri = format!("/api/v1/admin/projects/{}", project.id);
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(fields))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);

        let sent = call(&state, Method::POST, &test_uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    }
}
