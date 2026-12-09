//! Runs one query in a fixed order: the filter template, the SQL guard, a
//! concurrency slot, then the rows read straight into the output. Every run
//! ends in an `Execution` the server writes to `query_logs`.

use std::time::{Duration, Instant};

use crate::EngineError;
use crate::csv::CsvWriter;
use crate::drill::{self, RowsBy};
use crate::guard;
use crate::json::JsonWriter;
use crate::limits::{Cell, Limits, Output, QueryLimiter};
use crate::source::{ProjectSource, Sources};
use crate::template::{self, Variable};
use crate::xlsx::Sheet;

/// The server stops a query at the project's timeout. Rust stops waiting this
/// much later, for a server that did not.
const SERVER_GRACE: Duration = Duration::from_secs(1);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Json,
    Csv,
}

/// One query to run: its SQL as saved, and the filter values sent with it.
#[derive(Debug)]
pub struct Query<'a> {
    pub sql: &'a str,
    pub vars: &'a [Variable<'a>],
    pub format: Format,
}

/// The `status` column of `query_logs`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Ok,
    Truncated,
    Timeout,
    Blocked,
    Error,
}

impl Status {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Ok => "ok",
            Self::Truncated => "truncated",
            Self::Timeout => "timeout",
            Self::Blocked => "blocked",
            Self::Error => "error",
        }
    }
}

#[derive(Debug)]
pub struct Execution {
    pub status: Status,
    /// Present when the status is `Ok` or `Truncated`.
    pub output: Option<Output>,
    pub rows: u64,
    pub duration: Duration,
    pub error: Option<EngineError>,
}

pub async fn execute(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &Query<'_>,
) -> Execution {
    let started = Instant::now();
    let sink = Sink::Buffer(query.format);
    let result = run(sources, limiter, project, query, None, sink).await;
    finish(project, started, result)
}

/// `execute` with the rows written into `sheet`, which keeps them; the
/// `Output` of the `Execution` carries the row count and whether the sheet
/// was cut, and no chunks. The query's `format` is not read.
pub async fn execute_sheet(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &Query<'_>,
    sheet: &mut Sheet,
) -> Execution {
    let started = Instant::now();
    let result = run(sources, limiter, project, query, None, Sink::Sheet(sheet)).await;
    finish(project, started, result)
}

/// `execute` for the rows behind a clicked mark: the query is the card's
/// rows source, and `by` is the condition wrapped around it after the
/// template and before the guard, so the guard reads what the database runs.
pub async fn execute_by(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &Query<'_>,
    by: &RowsBy<'_>,
) -> Execution {
    let started = Instant::now();
    let sink = Sink::Buffer(query.format);
    let result = run(sources, limiter, project, query, Some(by), sink).await;
    finish(project, started, result)
}

/// Builds the run's `Execution` and logs it; every query path ends here.
pub(crate) fn finish(
    project: &ProjectSource,
    started: Instant,
    result: Result<Output, EngineError>,
) -> Execution {
    let duration = started.elapsed();
    let execution = match result {
        Ok(output) => Execution {
            status: if output.truncated {
                Status::Truncated
            } else {
                Status::Ok
            },
            rows: output.rows,
            output: Some(output),
            duration,
            error: None,
        },
        Err(error) => Execution {
            status: status_of(&error),
            output: None,
            rows: 0,
            duration,
            error: Some(error),
        },
    };
    // Never the SQL or a filter value: both may hold personal data.
    tracing::info!(
        project_id = project.id,
        status = execution.status.as_str(),
        rows = execution.rows,
        duration_ms = u64::try_from(duration.as_millis()).unwrap_or(u64::MAX),
        error_code = execution.error.as_ref().map(EngineError::code),
        "query finished"
    );
    execution
}

async fn run(
    sources: &Sources,
    limiter: &QueryLimiter,
    project: &ProjectSource,
    query: &Query<'_>,
    by: Option<&RowsBy<'_>>,
    sink: Sink<'_>,
) -> Result<Output, EngineError> {
    let mut rendered = template::render_for(query.sql, query.vars, project.kind)?;
    if let Some(by) = by {
        rendered = drill::wrap(rendered, by, project.kind)?;
    }
    guard::check_for(&rendered.sql, &project.db_name, project.kind)?;
    let _slot = limiter.acquire().await?;
    let pool = sources.pool(project)?;
    let fetched = pool
        .read(&rendered, project.limits, sink, None, deadline(project))
        .await?;
    Ok(fetched.output)
}

/// When Rust stops waiting for a query that starts now.
pub(crate) fn deadline(project: &ProjectSource) -> tokio::time::Instant {
    tokio::time::Instant::now() + project.query_timeout + SERVER_GRACE
}

/// A guard refusal is `blocked`: the query never reached the database.
fn status_of(error: &EngineError) -> Status {
    use EngineError::*;
    match error {
        SqlEmpty
        | SqlUnsupported
        | SqlMultipleStatements
        | SqlNotSelect
        | SqlForeignDatabase
        | SqlForbiddenFunction
        | SqlInto
        | SqlLocking
        | SqlExecutableComment => Status::Blocked,
        QueryTimeout => Status::Timeout,
        _ => Status::Error,
    }
}

/// What a read produced. `has_next` is only ever set for an explorer page.
#[derive(Debug)]
pub(crate) struct Fetched {
    pub(crate) output: Output,
    pub(crate) has_next: bool,
}

/// Where a read puts its rows: into a buffer in one of the formats, or into
/// a sheet the caller owns.
#[derive(Debug)]
pub(crate) enum Sink<'a> {
    Buffer(Format),
    Sheet(&'a mut Sheet),
}

impl<'a> Sink<'a> {
    /// How dates are spelled while reading: a sheet takes the CSV spelling,
    /// with a space, which its date cells parse.
    pub(crate) fn format(&self) -> Format {
        match self {
            Self::Buffer(format) => *format,
            Self::Sheet(_) => Format::Csv,
        }
    }

    pub(crate) fn writer<'c>(
        self,
        limits: Limits,
        columns: impl IntoIterator<Item = &'c str>,
    ) -> Result<Writer<'a>, EngineError> {
        Ok(match self {
            Self::Buffer(Format::Json) => Writer::Json(JsonWriter::new(limits, columns)?),
            Self::Buffer(Format::Csv) => Writer::Csv(CsvWriter::new(limits, columns)?),
            Self::Sheet(sheet) => {
                sheet.begin(limits, columns)?;
                Writer::Sheet(sheet)
            }
        })
    }
}

/// The output being written.
#[derive(Debug)]
pub(crate) enum Writer<'a> {
    Json(JsonWriter),
    Csv(CsvWriter),
    Sheet(&'a mut Sheet),
}

impl Writer<'_> {
    /// Returns false when the output is cut: stop reading rows.
    pub(crate) fn begin_row(&mut self) -> bool {
        match self {
            Self::Json(w) => w.begin_row(),
            Self::Csv(w) => w.begin_row(),
            Self::Sheet(w) => w.begin_row(),
        }
    }

    pub(crate) fn cell(&mut self, cell: Cell<'_>) {
        match self {
            Self::Json(w) => w.cell(cell),
            Self::Csv(w) => w.cell(cell),
            Self::Sheet(w) => w.cell(cell),
        }
    }

    /// Returns false when the row did not fit and the output is cut.
    pub(crate) fn end_row(&mut self) -> bool {
        match self {
            Self::Json(w) => w.end_row(),
            Self::Csv(w) => w.end_row(),
            Self::Sheet(w) => w.end_row(),
        }
    }

    pub(crate) fn finish(self) -> Output {
        match self {
            Self::Json(w) => w.finish(),
            Self::Csv(w) => w.finish(),
            Self::Sheet(w) => w.finish(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::source::{Connection, SourceKind};

    fn project() -> ProjectSource {
        ProjectSource {
            id: 7,
            kind: SourceKind::MySql,
            // Never set: a query that got past the guard would fail with
            // `source_not_configured`, not with the guard's code.
            connection: Connection::EnvUrl("MIJHAR_TEST_VARIABLE_THAT_IS_NEVER_SET".to_owned()),
            db_name: "shop".to_owned(),
            max_connections: 1,
            limits: Limits {
                max_rows: 10,
                max_bytes: 1 << 16,
            },
            query_timeout: Duration::from_secs(5),
        }
    }

    async fn run_sql(sql: &str) -> Execution {
        let query = Query {
            sql,
            vars: &[],
            format: Format::Json,
        };
        execute(&Sources::new(), &QueryLimiter::new(1), &project(), &query).await
    }

    #[tokio::test]
    async fn a_write_is_blocked_before_any_connection() {
        let execution = run_sql("DELETE FROM orders").await;
        assert_eq!(execution.status, Status::Blocked);
        assert_eq!(execution.error, Some(EngineError::SqlNotSelect));
        assert!(execution.output.is_none());
    }

    #[tokio::test]
    async fn a_template_error_is_an_error_not_a_block() {
        let execution = run_sql("SELECT * FROM orders WHERE id = {{id}}").await;
        assert_eq!(execution.status, Status::Error);
        assert_eq!(
            execution.error,
            Some(EngineError::TemplateUndefinedVariable)
        );
    }

    #[tokio::test]
    async fn a_query_that_passes_the_guard_reaches_the_source() {
        let execution = run_sql("SELECT 1").await;
        assert_eq!(execution.status, Status::Error);
        assert_eq!(execution.error, Some(EngineError::SourceNotConfigured));
    }

    async fn run_by(sql: &str, column: &str) -> Execution {
        let query = Query {
            sql,
            vars: &[],
            format: Format::Json,
        };
        let by = RowsBy { column, value: "x" };
        execute_by(
            &Sources::new(),
            &QueryLimiter::new(1),
            &project(),
            &query,
            &by,
        )
        .await
    }

    #[tokio::test]
    async fn rows_pass_through_the_guard_wrapped_and_reach_the_source() {
        let execution = run_by("SELECT city FROM orders;  ", "city").await;
        assert_eq!(execution.error, Some(EngineError::SourceNotConfigured));
    }

    #[tokio::test]
    async fn a_rows_source_that_is_not_one_select_is_blocked_whatever_it_hides() {
        for (sql, expected) in [
            ("DELETE FROM orders", EngineError::SqlNotSelect),
            ("SELECT 1; DELETE FROM orders", EngineError::SqlUnsupported),
            (
                "SELECT * FROM other.orders",
                EngineError::SqlForeignDatabase,
            ),
            ("SELECT SLEEP(5) AS a", EngineError::SqlForbiddenFunction),
            ("", EngineError::SqlEmpty),
        ] {
            let execution = run_by(sql, "a").await;
            assert_eq!(execution.error, Some(expected), "{sql:?}");
            assert_eq!(execution.status, Status::Blocked, "{sql:?}");
        }
    }

    #[test]
    fn statuses_match_the_query_logs_check() {
        let all = [
            Status::Ok,
            Status::Truncated,
            Status::Timeout,
            Status::Blocked,
            Status::Error,
        ];
        let names: Vec<_> = all.iter().map(|s| s.as_str()).collect();
        assert_eq!(names, ["ok", "truncated", "timeout", "blocked", "error"]);
    }
}
