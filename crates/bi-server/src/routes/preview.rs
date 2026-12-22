//! `POST /projects/:id/preview-sql`: the editor runs a query that is not
//! saved yet, with filters and values from the body, under the project's own
//! limits; never cached. Whoever builds somewhere and uses the database sends
//! SQL or a builder question. `export.<format>` under it takes the same body
//! and answers with the result as a file.

use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_engine::source::ProjectSource;
use bi_store::builder::BuilderDef;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::QuerySource;
use serde::Deserialize;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_response};
use crate::routes::build::{BuildUser, require_no_sql, written};
use crate::routes::export::result::{self, FileFormat, FileName};
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PreviewBody {
    /// Exactly one of `sql` and `builder`.
    #[serde(default)]
    sql: Option<String>,
    #[serde(default)]
    builder: Option<BuilderDef>,
    filters: Vec<DashboardFilter>,
    values: FilterValues,
}

pub async fn preview(
    access: BrowserAccess,
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<PreviewBody>,
) -> Result<Response, AppError> {
    let ready = Ready::check(&state, &user, id, body).await?;
    let vars = filters::variables(&ready.filters, &ready.values)?;
    let query = Query {
        sql: &ready.sql,
        vars: &vars,
        format: Format::Json,
    };
    run(&state, access, &ready.source, &query).await
}

/// Whoever may preview the query may take its result as a file.
pub async fn export(
    access: BrowserAccess,
    user: BuildUser,
    State(state): State<AppState>,
    PathParams((id, format)): PathParams<(i64, FileFormat)>,
    JsonBody(body): JsonBody<PreviewBody>,
) -> Result<Response, AppError> {
    let ready = Ready::check(&state, &user, id, body).await?;
    let vars = filters::variables(&ready.filters, &ready.values)?;
    // Not saved, so it has no title of its own here.
    let name = FileName {
        stem: "results",
        sheet: "",
    };
    let asked = (ready.sql.as_str(), vars.as_slice());
    result::send(&state, access, &ready.source, asked, (name, format)).await
}

/// A query this user may run on the database, with its filters and values.
struct Ready {
    sql: String,
    filters: Vec<DashboardFilter>,
    values: FilterValues,
    source: ProjectSource,
}

impl Ready {
    async fn check(
        state: &AppState,
        user: &BuildUser,
        id: i64,
        body: PreviewBody,
    ) -> Result<Self, AppError> {
        let project = user.used_database(&state.pool, id).await?;
        // A filter's values query beside the preview is SQL too, of its database.
        let mut queries = body.filters.iter().filter_map(|f| f.values_query.as_ref());
        require_no_sql(queries.any(|query| !user.writes_sql(query.project_id)))?;
        require(filters::names_are_valid(&body.filters))?;
        if !user.writes_sql(id) {
            require_no_sql(
                body.sql.is_some()
                    || body
                        .builder
                        .as_ref()
                        .is_some_and(|def| !crate::rbac::structured(def)),
            )?;
        }
        let sql = match (body.sql, body.builder) {
            (Some(sql), None) => sql,
            (None, Some(def)) => written(&def, &project)?,
            _ => return Err(AppError::InvalidInput),
        };
        let source = query::runnable_source(state, &project)?;
        let values = filters::resolve_today(state, &body.filters, &body.values)?;
        Ok(Self {
            sql,
            filters: body.filters,
            values,
            source,
        })
    }
}

pub(super) async fn run(
    state: &AppState,
    access: BrowserAccess,
    source: &ProjectSource,
    query: &Query<'_>,
) -> Result<Response, AppError> {
    let run = RunContext {
        user_id: Some(access.user.id),
        project_id: source.id,
        widget_id: None,
        source: QuerySource::Editor,
    };
    let slot = super::widgets::checked_slot(state, &access).await?;
    let output = query::run_logged(state, source, query, run).await?;
    let chunks = output.chunks.into_iter().map(Into::into).collect();
    access
        .deliver(&state.pool, hold(json_response(chunks), slot))
        .await
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::{Value, json};

    use crate::test_support::{self, call, fixtures, signed_in};

    fn body(sql: &str, values: Value) -> Value {
        json!({
            "sql": sql,
            "filters": [{ "name": "city", "label": "City", "kind": "text",
                          "multiple": false, "allowed_values": [] }],
            "values": values,
        })
    }

    #[tokio::test]
    async fn a_viewer_cannot_preview_or_take_a_file() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        for file in ["", "/export.csv", "/export.xlsx", "/export.json"] {
            let uri = format!("/api/v1/projects/{}/preview-sql{file}", project.id);
            let sent = call(
                &state,
                Method::POST,
                &uri,
                &cookie,
                Some(body("SELECT 1", json!({}))),
            )
            .await
            .unwrap();
            assert_eq!(sent.status, StatusCode::FORBIDDEN, "{uri}");
        }
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }

    #[tokio::test]
    async fn a_file_of_the_editors_query_passes_the_guard_and_is_logged_as_export() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let uri = format!("/api/v1/projects/{}/preview-sql/export.csv", project.id);
        let sql = "SELECT * FROM other_db.orders";
        let sent = call(
            &state,
            Method::POST,
            &uri,
            &cookie,
            Some(body(sql, json!({}))),
        )
        .await
        .unwrap();
        assert_eq!(sent.body, json!({ "code": "sql_foreign_database" }));
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!(
            (logs[0].source.as_str(), logs[0].status.as_str()),
            ("export", "blocked")
        );
    }

    #[tokio::test]
    async fn a_relative_date_is_resolved_for_a_date_filter_only() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let uri = format!("/api/v1/projects/{}/preview-sql", project.id);
        let with = |kind: &str, value: &str| {
            json!({
                "sql": "SELECT 1 [[WHERE d >= {{d}}]]",
                "filters": [{ "name": "d", "label": "d", "kind": kind,
                              "multiple": false, "allowed_values": [] }],
                "values": { "d": [value] },
            })
        };
        // The date reaches the engine, which has no URL for this project.
        let sent = call(
            &state,
            Method::POST,
            &uri,
            &cookie,
            Some(with("date", "@month_end:1")),
        )
        .await
        .unwrap();
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
        for bad in [with("text", "@day:0"), with("date", "@day:367")] {
            let sent = call(&state, Method::POST, &uri, &cookie, Some(bad))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
            assert_eq!(sent.body, json!({ "code": "invalid_input" }));
        }
    }

    #[tokio::test]
    async fn a_preview_runs_under_the_project_and_is_logged_as_editor() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let uri = format!("/api/v1/projects/{}/preview-sql", project.id);

        // `alpha` is the project's database; another one is refused.
        let sql = "SELECT * FROM other_db.orders [[WHERE city = {{city}}]]";
        let sent = call(
            &state,
            Method::POST,
            &uri,
            &cookie,
            Some(body(sql, json!({ "city": ["x"] }))),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({ "code": "sql_foreign_database" }));
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!(logs.len(), 1);
        assert_eq!(
            (
                logs[0].user_id,
                logs[0].widget_id,
                logs[0].source.as_str(),
                logs[0].status.as_str()
            ),
            (Some(admin.id), None, "editor", "blocked")
        );

        let unknown = body("SELECT 1", json!({ "country": ["SA"] }));
        let sent = call(&state, Method::POST, &uri, &cookie, Some(unknown))
            .await
            .unwrap();
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
}
