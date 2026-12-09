//! `/admin/projects`. `env_url_key` is the name of the environment variable
//! that holds the connection URL. Its value is never read here, so it can
//! never reach a response.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_engine::source::SourceKind;
use bi_store::models::Project;
use bi_store::repos::projects::{self, ProjectInput};
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::query;
use crate::routes::input::{JsonBody, PathParams, not_blank, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct ProjectBody {
    id: i64,
    name: String,
    slug: String,
    kind: String,
    env_url_key: String,
    db_name: String,
    max_connections: i64,
    max_rows: i64,
    max_bytes: i64,
    query_timeout_ms: i64,
    is_active: bool,
}

impl From<Project> for ProjectBody {
    fn from(project: Project) -> Self {
        Self {
            id: project.id,
            name: project.name,
            slug: project.slug,
            kind: project.kind,
            env_url_key: project.env_url_key,
            db_name: project.db_name,
            max_connections: project.max_connections,
            max_rows: project.max_rows,
            max_bytes: project.max_bytes,
            query_timeout_ms: project.query_timeout_ms,
            is_active: project.is_active,
        }
    }
}

/// The body of both `POST` and `PUT`: a project without its id.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectFields {
    name: String,
    slug: String,
    kind: String,
    env_url_key: String,
    db_name: String,
    max_connections: i64,
    max_rows: i64,
    max_bytes: i64,
    query_timeout_ms: i64,
    is_active: bool,
}

impl ProjectFields {
    fn validate(self) -> Result<ProjectInput, AppError> {
        // The schema accepts every planned kind (section 6 of the plan), so
        // the engine is what refuses those it cannot run yet.
        SourceKind::from_name(&self.kind)?;
        let limits = [
            self.max_connections,
            self.max_rows,
            self.max_bytes,
            self.query_timeout_ms,
        ];
        require(
            not_blank(&self.name)
                && not_blank(&self.db_name)
                && is_slug(&self.slug)
                && is_env_key(&self.env_url_key)
                && limits.iter().all(|limit| *limit > 0),
        )?;
        Ok(ProjectInput {
            name: self.name,
            slug: self.slug,
            kind: self.kind,
            env_url_key: self.env_url_key,
            db_name: self.db_name,
            max_connections: self.max_connections,
            max_rows: self.max_rows,
            max_bytes: self.max_bytes,
            query_timeout_ms: self.query_timeout_ms,
            is_active: self.is_active,
        })
    }
}

pub async fn list(
    _admin: AdminUser,
    State(state): State<AppState>,
) -> Result<Json<Vec<ProjectBody>>, AppError> {
    let projects = projects::list(&state.pool).await?;
    Ok(Json(projects.into_iter().map(ProjectBody::from).collect()))
}

pub async fn create(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(fields): JsonBody<ProjectFields>,
) -> Result<(StatusCode, Json<ProjectBody>), AppError> {
    let project = projects::create(&state.pool, &fields.validate()?).await?;
    Ok((StatusCode::CREATED, Json(project.into())))
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(fields): JsonBody<ProjectFields>,
) -> Result<Json<ProjectBody>, AppError> {
    let project = projects::update(&state.pool, id, &fields.validate()?).await?;
    query::forget_project(&state, id);
    Ok(Json(project.into()))
}

pub async fn delete(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    projects::delete(&state.pool, id).await?;
    query::forget_project(&state, id);
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Serialize)]
pub struct TestResult {
    ok: bool,
}

/// `POST /admin/projects/:id/test`. Runs on an inactive project too, so the
/// admin can check it before turning it on. A failure is its code only.
pub async fn test(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<TestResult>, AppError> {
    let project = projects::get(&state.pool, id).await?;
    query::test_connection(&state, &project).await?;
    Ok(Json(TestResult { ok: true }))
}

fn is_slug(text: &str) -> bool {
    !text.is_empty()
        && text
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn is_env_key(text: &str) -> bool {
    !text.is_empty()
        && text
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use bi_store::repos::projects;
    use serde_json::{Value, json};

    use super::{is_env_key, is_slug};
    use crate::test_support::{self, api_request, call, fixtures, send, signed_in};

    const URI: &str = "/api/v1/admin/projects";

    fn fields(slug: &str, env_url_key: &str) -> Value {
        json!({
            "name": "Sales", "slug": slug, "kind": "mysql", "env_url_key": env_url_key,
            "db_name": "sales", "max_connections": 3, "max_rows": 5000,
            "max_bytes": 8_388_608, "query_timeout_ms": 10_000, "is_active": true
        })
    }

    #[test]
    fn slug_and_env_key_charsets() {
        assert!(is_slug("sales-2"));
        assert!(!is_slug("") && !is_slug("Sales") && !is_slug("a b") && !is_slug("a_b"));
        assert!(is_env_key("SALES_DB_URL2"));
        assert!(!is_env_key("") && !is_env_key("sales") && !is_env_key("A-B"));
    }

    #[tokio::test]
    async fn create_update_list_and_delete() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let sent = call(
            &state,
            Method::POST,
            URI,
            &cookie,
            Some(fields("sales", "SALES_URL")),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let id = sent.body["id"].as_i64().unwrap();
        let mut expected = fields("sales", "SALES_URL");
        expected["id"] = json!(id);
        assert_eq!(sent.body, expected);

        let mut changed = fields("sales", "SALES_URL");
        changed["is_active"] = json!(false);
        let uri = format!("{URI}/{id}");
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(changed))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["is_active"], json!(false));

        let list = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(list.body.as_array().unwrap().len(), 1);

        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
        assert_eq!(sent.body, Value::Null);
        assert!(projects::list(&state.pool).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn duplicate_slug_is_a_conflict() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let sent = call(
            &state,
            Method::POST,
            URI,
            &cookie,
            Some(fields("sales", "A_URL")),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let sent = call(
            &state,
            Method::POST,
            URI,
            &cookie,
            Some(fields("sales", "B_URL")),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({ "code": "conflict" }));
    }

    #[tokio::test]
    async fn kind_other_than_mysql_and_postgres_is_unsupported() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        for kind in ["sqlite", "oracle", "Postgres", ""] {
            let mut body = fields("sales", "SALES_URL");
            body["kind"] = json!(kind);
            let sent = call(&state, Method::POST, URI, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{kind}");
            assert_eq!(sent.body, json!({ "code": "source_kind_unsupported" }));
        }
    }

    #[tokio::test]
    async fn a_postgres_project_is_created_with_its_schema_as_db_name() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let mut body = fields("sales", "SALES_URL");
        body["kind"] = json!("postgres");
        body["db_name"] = json!("public");
        let sent = call(&state, Method::POST, URI, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        assert_eq!(sent.body["kind"], "postgres");
        assert_eq!(sent.body["db_name"], "public");
    }

    #[tokio::test]
    async fn bad_project_input_is_invalid() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let cases = [
            ("name", json!(" ")),
            ("db_name", json!("")),
            ("slug", json!("Not A Slug")),
            ("env_url_key", json!("lower")),
            ("max_rows", json!(0)),
            ("query_timeout_ms", json!(-1)),
            ("extra", json!(1)),
        ];
        for (key, value) in cases {
            let mut body = fields("sales", "SALES_URL");
            body[key] = value;
            let sent = call(&state, Method::POST, URI, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{key}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{key}");
        }
    }

    #[tokio::test]
    async fn post_without_origin_is_forbidden() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let mut request = api_request(
            Method::POST,
            URI,
            Some(&cookie),
            Some(fields("sales", "SALES_URL")),
        );
        request.headers_mut().remove(axum::http::header::ORIGIN);
        let sent = send(&state, request).await.unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert!(projects::list(&state.pool).await.unwrap().is_empty());
    }

    #[tokio::test]
    async fn project_with_a_folder_is_not_empty() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let uri = format!("{URI}/{}", project.id);
        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({ "code": "not_empty" }));
    }

    #[tokio::test]
    async fn missing_project_is_not_found() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let body = fields("sales", "SALES_URL");
        let sent = call(
            &state,
            Method::PUT,
            &format!("{URI}/99"),
            &cookie,
            Some(body),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
        let sent = call(&state, Method::DELETE, &format!("{URI}/abc"), &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({ "code": "invalid_input" }));
    }
}
