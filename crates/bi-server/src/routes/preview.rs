//! `POST /projects/:id/preview-sql`: the editor runs SQL that is not saved
//! yet, with filters and values from the body, under the project's own
//! limits. Admins only; never cached.

use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::{Format, Query};
use bi_store::json_fields::DashboardFilter;
use bi_store::models::QuerySource;
use bi_store::repos::projects;
use serde::Deserialize;

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::log::RunContext;
use crate::query::slot::hold;
use crate::query::{self, json_response};
use crate::routes::input::{JsonBody, PathParams, require};
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PreviewBody {
    sql: String,
    filters: Vec<DashboardFilter>,
    values: FilterValues,
}

pub async fn preview(
    AdminUser(admin): AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<PreviewBody>,
) -> Result<Response, AppError> {
    require(filters::names_are_valid(&body.filters))?;
    let project = projects::get(&state.pool, id).await?;
    let source = query::runnable_source(&state, &project)?;
    let values = filters::resolve_today(&state, &body.filters, &body.values)?;
    let vars = filters::variables(&body.filters, &values)?;
    let query = Query {
        sql: &body.sql,
        vars: &vars,
        format: Format::Json,
    };
    let run = RunContext {
        user_id: Some(admin.id),
        project_id: project.id,
        widget_id: None,
        source: QuerySource::Editor,
    };
    let slot = state.slots.take().await?;
    let output = query::run_logged(&state, &source, &query, run).await?;
    let chunks = output.chunks.into_iter().map(Into::into).collect();
    Ok(hold(json_response(chunks), slot))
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
    async fn a_viewer_cannot_preview() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let uri = format!("/api/v1/projects/{}/preview-sql", project.id);
        let sent = call(
            &state,
            Method::POST,
            &uri,
            &cookie,
            Some(body("SELECT 1", json!({}))),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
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
