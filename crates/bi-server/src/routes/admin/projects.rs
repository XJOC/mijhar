//! `/admin/projects`. A project reaches its database in one of two ways:
//! `env_url_key`, the name of the environment variable that holds the URL
//! (its value is never read here), or `connection`, fields entered on the
//! admin screen whose password is encrypted before it is stored. No response
//! carries a password; `connection` answers `has_password` instead.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_engine::source::SourceKind;
use bi_store::models::Project;
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use serde::{Deserialize, Deserializer, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::query;
use crate::routes::input::{JsonBody, PathParams, not_blank, require};
use crate::secret::SecretKey;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct ConnectionBody {
    host: String,
    port: i64,
    user: String,
    has_password: bool,
}

#[derive(Debug, Serialize)]
pub struct ProjectBody {
    id: i64,
    name: String,
    slug: String,
    kind: String,
    env_url_key: Option<String>,
    connection: Option<ConnectionBody>,
    db_name: String,
    max_connections: i64,
    max_rows: i64,
    max_bytes: i64,
    query_timeout_ms: i64,
    is_active: bool,
}

impl From<Project> for ProjectBody {
    fn from(project: Project) -> Self {
        // The schema keeps the three fields together; a half-filled row
        // would show as no connection rather than as a wrong one.
        let connection = match (project.db_host, project.db_port, project.db_user) {
            (Some(host), Some(port), Some(user)) => Some(ConnectionBody {
                host,
                port,
                user,
                has_password: project.db_password_enc.is_some(),
            }),
            _ => None,
        };
        Self {
            id: project.id,
            name: project.name,
            slug: project.slug,
            kind: project.kind,
            env_url_key: project.env_url_key,
            connection,
            db_name: project.db_name,
            max_connections: project.max_connections,
            max_rows: project.max_rows,
            max_bytes: project.max_bytes,
            query_timeout_ms: project.query_timeout_ms,
            is_active: project.is_active,
        }
    }
}

/// A field that must be present but may be `null`: serde would otherwise
/// read a missing `Option` as `None`, and the contract has no optional keys.
fn present<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    Option::deserialize(deserializer)
}

/// The request's `connection`. Not `Debug`-derived, so the password cannot
/// reach a log line through a struct dump.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ConnectionFields {
    host: String,
    port: i64,
    user: String,
    #[serde(deserialize_with = "present")]
    password: Option<String>,
}

impl std::fmt::Debug for ConnectionFields {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ConnectionFields")
            .field("host", &self.host)
            .field("port", &self.port)
            .field("user", &self.user)
            .finish_non_exhaustive()
    }
}

/// The body of both `POST` and `PUT`: a project without its id.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectFields {
    name: String,
    slug: String,
    kind: String,
    #[serde(deserialize_with = "present")]
    env_url_key: Option<String>,
    #[serde(deserialize_with = "present")]
    connection: Option<ConnectionFields>,
    db_name: String,
    max_connections: i64,
    max_rows: i64,
    max_bytes: i64,
    query_timeout_ms: i64,
    is_active: bool,
}

impl ProjectFields {
    /// Checks every field, then seals the password. A request that fails
    /// either way has written nothing yet.
    fn validate(self, key: Option<&SecretKey>) -> Result<ProjectInput, AppError> {
        // Fields from the screen are for MySQL and MariaDB only: PostgreSQL
        // needs a database name other than the schema (plan 2.22), and SQLite
        // is a file whose path the server's environment holds (plan 2.34).
        require(
            !(matches!(self.kind.as_str(), "postgres" | "sqlite") && self.connection.is_some()),
        )?;
        // The schema accepts every planned kind (section 6 of the plan), so
        // the engine is what refuses those it cannot run yet.
        SourceKind::from_name(&self.kind)?;
        // The one database of a SQLite file is called `main`.
        require(self.kind != "sqlite" || self.db_name == "main")?;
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
                && limits.iter().all(|limit| *limit > 0),
        )?;
        let connection = match (self.env_url_key, self.connection) {
            (Some(key), None) => {
                require(is_env_key(&key))?;
                ConnectionInput::EnvUrl(key)
            }
            (None, Some(fields)) => fields.checked(key)?,
            _ => return Err(AppError::InvalidInput),
        };
        Ok(ProjectInput {
            name: self.name,
            slug: self.slug,
            kind: self.kind,
            connection,
            db_name: self.db_name,
            max_connections: self.max_connections,
            max_rows: self.max_rows,
            max_bytes: self.max_bytes,
            query_timeout_ms: self.query_timeout_ms,
            is_active: self.is_active,
        })
    }
}

impl ConnectionFields {
    fn checked(self, key: Option<&SecretKey>) -> Result<ConnectionInput, AppError> {
        require(
            (1..=255).contains(&self.host.chars().count())
                && !self.host.chars().any(char::is_whitespace)
                && (1..=65535).contains(&self.port)
                && not_blank(&self.user)
                && self.user.chars().count() <= 80
                && self
                    .password
                    .as_ref()
                    .is_none_or(|password| (1..=256).contains(&password.chars().count())),
        )?;
        let password = match self.password {
            None => None,
            Some(password) => {
                let key = key.ok_or(AppError::SecretKeyMissing)?;
                Some(
                    key.seal(&password)
                        .map_err(|_| AppError::Internal("password could not be sealed"))?,
                )
            }
        };
        Ok(ConnectionInput::Fields {
            host: self.host,
            port: self.port,
            user: self.user,
            password,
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
    let input = fields.validate(state.config.secret_key.as_ref())?;
    let project = projects::create(&state.pool, &input).await?;
    Ok((StatusCode::CREATED, Json(project.into())))
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(fields): JsonBody<ProjectFields>,
) -> Result<Json<ProjectBody>, AppError> {
    let input = fields.validate(state.config.secret_key.as_ref())?;
    let stored = projects::get(&state.pool, id).await?;
    refuse_stored_password_for_new_address(&stored, &input)?;
    let project = projects::update(&state.pool, id, &input).await?;
    query::forget_project(&state, id);
    Ok(Json(project.into()))
}

/// A saved password only ever goes to the address it was entered for. Without
/// this, an admin session could point `host` elsewhere and have the server
/// send the stored password to a machine of their choosing.
fn refuse_stored_password_for_new_address(
    stored: &Project,
    input: &ProjectInput,
) -> Result<(), AppError> {
    let ConnectionInput::Fields {
        host,
        port,
        user,
        password: None,
    } = &input.connection
    else {
        return Ok(());
    };
    let same_address = stored.db_host.as_ref() == Some(host)
        && stored.db_port == Some(*port)
        && stored.db_user.as_ref() == Some(user);
    require(same_address || stored.db_password_enc.is_none())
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
            "connection": null, "db_name": "sales", "max_connections": 3, "max_rows": 5000,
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
    async fn kind_other_than_mysql_postgres_and_sqlite_is_unsupported() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        for kind in ["oracle", "Postgres", "SQLite", "sqlite3", ""] {
            let mut body = fields("sales", "SALES_URL");
            body["kind"] = json!(kind);
            let sent = call(&state, Method::POST, URI, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{kind}");
            assert_eq!(sent.body, json!({ "code": "source_kind_unsupported" }));
        }
    }

    fn sqlite_fields(slug: &str, env_url_key: &str) -> Value {
        let mut body = fields(slug, env_url_key);
        body["kind"] = json!("sqlite");
        body["db_name"] = json!("main");
        body
    }

    #[tokio::test]
    async fn a_sqlite_project_is_created_with_a_variable_and_main_as_its_database() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let sent = call(
            &state,
            Method::POST,
            URI,
            &cookie,
            Some(sqlite_fields("lite", "LITE_URL")),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
        assert_eq!(sent.body["kind"], "sqlite");
        assert_eq!(sent.body["db_name"], "main");
        assert_eq!(sent.body["env_url_key"], "LITE_URL");
        assert_eq!(sent.body["connection"], Value::Null);
        // The same rules on an edit.
        let uri = format!("{URI}/{}", sent.body["id"].as_i64().unwrap());
        let mut changed = sqlite_fields("lite", "LITE_URL");
        changed["is_active"] = json!(false);
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(changed))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["is_active"], json!(false));
    }

    #[tokio::test]
    async fn a_sqlite_project_has_no_fields_from_the_screen_and_no_other_database_name() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let mut with_fields = sqlite_fields("lite", "LITE_URL");
        with_fields["env_url_key"] = Value::Null;
        with_fields["connection"] = json!({ "host": "h", "port": 1, "user": "u", "password": "p" });
        let mut with_both = sqlite_fields("lite", "LITE_URL");
        with_both["connection"] = with_fields["connection"].clone();
        let mut neither = sqlite_fields("lite", "LITE_URL");
        neither["env_url_key"] = Value::Null;
        let mut wrong_name = sqlite_fields("lite", "LITE_URL");
        wrong_name["db_name"] = json!("sales");
        let mut capitals = sqlite_fields("lite", "LITE_URL");
        capitals["db_name"] = json!("MAIN");
        let mut temp = sqlite_fields("lite", "LITE_URL");
        temp["db_name"] = json!("temp");
        for (case, body) in [
            ("fields", with_fields),
            ("both", with_both),
            ("neither", neither),
            ("another name", wrong_name),
            ("capitals", capitals),
            ("temp", temp),
        ] {
            let sent = call(&state, Method::POST, URI, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{case}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{case}");
        }
        assert!(projects::list(&state.pool).await.unwrap().is_empty());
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
    async fn a_database_that_cards_read_from_is_not_empty() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, "Main", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        fixtures::widget(&state.pool, dashboard.id, project.id, "Total", 0).await;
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
