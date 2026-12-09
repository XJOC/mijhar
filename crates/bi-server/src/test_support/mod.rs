//! Helpers shared by the unit tests of several modules.

pub mod smtp;

use std::error::Error;
use std::time::Duration;

use axum::body::{Body, to_bytes};
use axum::http::{Method, Request, StatusCode, header};
use bi_store::models::{Role, User};
use bi_store::repos::{sessions, users};
use sqlx::SqlitePool;
use sqlx::types::chrono::Utc;
use tempfile::TempDir;
use tower::ServiceExt;

use crate::config::Config;
use crate::secret::SecretKey;
use crate::state::AppState;

pub type TestResult<T> = Result<T, Box<dyn Error>>;

pub const PUBLIC_URL: &str = "https://bi.example.com";

pub fn config(dir: &TempDir) -> TestResult<Config> {
    Ok(Config {
        bind_addr: "127.0.0.1:0".parse()?,
        database_path: dir.path().join("app.db"),
        public_url: PUBLIC_URL.parse()?,
        oidc: None,
        allowed_email_domains: Vec::new(),
        max_concurrent_queries: 4,
        secret_key: None,
        mail: None,
        utc_offset: crate::dates::UtcOffset::UTC,
    })
}

/// A 64-digit key for tests that save or read a project password.
pub const SECRET_KEY: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

/// A state over a fresh database, with `SECRET_KEY` set to `key`.
pub async fn state_with_key(key: &str) -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let mut config = config(&dir)?;
    config.secret_key = SecretKey::from_hex(key);
    let pool = bi_store::db::open(&config.database_path).await?;
    Ok((dir, AppState::new(pool, config)))
}

/// A state over a fresh database whose server mails through `mail`.
pub async fn state_with_mail(mail: crate::mail::config::MailConfig) -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let mut config = config(&dir)?;
    config.mail = Some(mail);
    let pool = bi_store::db::open(&config.database_path).await?;
    Ok((dir, AppState::new(pool, config)))
}

/// A state over a fresh database. The directory must outlive the pool.
pub async fn state() -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let config = config(&dir)?;
    let pool = bi_store::db::open(&config.database_path).await?;
    Ok((dir, AppState::new(pool, config)))
}

/// A user with a session that expires `ttl_secs` from now (negative means
/// already expired). Returns the user and the `Cookie` header value.
pub async fn signed_in(
    pool: &SqlitePool,
    email: &str,
    role: Role,
    ttl_secs: i64,
) -> TestResult<(User, String)> {
    let user = users::create(pool, email, "Test", role).await?;
    let id = format!("test-session-{}", user.id);
    let now = Utc::now().naive_utc();
    let delta = Duration::from_secs(ttl_secs.unsigned_abs());
    let expires_at = if ttl_secs < 0 {
        now - delta
    } else {
        now + delta
    };
    sessions::create(pool, &crate::auth::stored_id(&id), user.id, expires_at).await?;
    Ok((user, format!("mijhar_session={id}")))
}

/// Sends `request` through the full router and returns the status, the
/// `Location` and `Set-Cookie` headers and the body parsed as JSON (`Null` when empty).
pub async fn send(state: &AppState, request: Request<Body>) -> TestResult<Sent> {
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await?;
    let status = response.status();
    let set_cookies = response
        .headers()
        .get_all(header::SET_COOKIE)
        .iter()
        .map(|value| value.to_str().map(str::to_owned))
        .collect::<Result<_, _>>()?;
    let location = response
        .headers()
        .get(header::LOCATION)
        .map(|value| value.to_str().map(str::to_owned))
        .transpose()?;
    let retry_after = response
        .headers()
        .get(header::RETRY_AFTER)
        .map(|value| value.to_str().map(str::to_owned))
        .transpose()?;
    let bytes = to_bytes(response.into_body(), 64 * 1024).await?;
    let body = if bytes.is_empty() {
        serde_json::Value::Null
    } else {
        serde_json::from_slice(&bytes)?
    };
    Ok(Sent {
        status,
        location,
        retry_after,
        set_cookies,
        body,
    })
}

/// A request as the web page sends it: same `Origin`, the session cookie
/// when given, and a JSON body when given.
pub fn api_request(
    method: Method,
    uri: &str,
    cookie: Option<&str>,
    body: Option<serde_json::Value>,
) -> Request<Body> {
    let mut request = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::ORIGIN, PUBLIC_URL);
    if let Some(cookie) = cookie {
        request = request.header(header::COOKIE, cookie);
    }
    let body = match body {
        Some(json) => {
            request = request.header(header::CONTENT_TYPE, "application/json");
            Body::from(json.to_string())
        }
        None => Body::empty(),
    };
    request.body(body).unwrap()
}

/// Sends `api_request(...)` and returns what came back.
pub async fn call(
    state: &AppState,
    method: Method,
    uri: &str,
    cookie: &str,
    body: Option<serde_json::Value>,
) -> TestResult<Sent> {
    send(state, api_request(method, uri, Some(cookie), body)).await
}

#[derive(Debug)]
pub struct Sent {
    pub status: StatusCode,
    pub location: Option<String>,
    pub retry_after: Option<String>,
    pub set_cookies: Vec<String>,
    pub body: serde_json::Value,
}

/// Rows created straight through `bi-store`, for tests that need them in place.
pub mod fixtures {
    use bi_store::json_fields::{DashboardFilter, FilterKind, ValuesQuery, VisualConfig};
    use bi_store::models::{ChartType, Dashboard, Folder, Layout, Project, Widget};
    use bi_store::repos::dashboards::{self, DashboardInput};
    use bi_store::repos::folders;
    use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
    use bi_store::repos::widgets::{self, WidgetInput};
    use sqlx::SqlitePool;

    /// The name is the slug, and `env_url_key` is derived from it, so two
    /// projects with different slugs never collide.
    pub async fn project(pool: &SqlitePool, slug: &str, is_active: bool) -> Project {
        let input = ProjectInput {
            name: slug.to_owned(),
            slug: slug.to_owned(),
            kind: "mysql".to_owned(),
            connection: ConnectionInput::EnvUrl(format!(
                "{}_URL",
                slug.to_uppercase().replace('-', "_")
            )),
            db_name: slug.to_owned(),
            max_connections: 3,
            max_rows: 5000,
            max_bytes: 8_388_608,
            query_timeout_ms: 10_000,
            is_active,
        };
        projects::create(pool, &input).await.unwrap()
    }

    /// A project on the database `just test-db` starts, whose URL is in
    /// `MIJHAR_TEST_URL`, reading at most `max_rows` rows.
    #[cfg(feature = "live-db")]
    pub async fn live_project(pool: &SqlitePool, max_rows: i64) -> Project {
        let project = project(pool, "live", true).await;
        let input = ProjectInput {
            connection: ConnectionInput::EnvUrl("MIJHAR_TEST_URL".to_owned()),
            db_name: "mijhar_test".to_owned(),
            max_rows,
            ..input(&project)
        };
        projects::update(pool, project.id, &input).await.unwrap()
    }

    /// The body `PUT /admin/projects/:id` takes, holding the project as it is.
    #[cfg(feature = "live-db")]
    pub fn project_fields(project: &Project) -> serde_json::Value {
        serde_json::json!({
            "name": project.name, "slug": project.slug, "kind": project.kind,
            "env_url_key": project.env_url_key,
            "connection": project.db_host.as_ref().map(|host| serde_json::json!({
                "host": host, "port": project.db_port, "user": project.db_user, "password": null,
            })),
            "db_name": project.db_name,
            "max_connections": project.max_connections, "max_rows": project.max_rows,
            "max_bytes": project.max_bytes, "query_timeout_ms": project.query_timeout_ms,
            "is_active": project.is_active,
        })
    }

    #[cfg(feature = "live-db")]
    fn input(project: &Project) -> ProjectInput {
        ProjectInput {
            name: project.name.clone(),
            slug: project.slug.clone(),
            kind: project.kind.clone(),
            connection: match (&project.env_url_key, &project.db_host) {
                (Some(key), _) => ConnectionInput::EnvUrl(key.clone()),
                (None, host) => ConnectionInput::Fields {
                    host: host.clone().unwrap_or_default(),
                    port: project.db_port.unwrap_or(3306),
                    user: project.db_user.clone().unwrap_or_default(),
                    password: None,
                },
            },
            db_name: project.db_name.clone(),
            max_connections: project.max_connections,
            max_rows: project.max_rows,
            max_bytes: project.max_bytes,
            query_timeout_ms: project.query_timeout_ms,
            is_active: project.is_active,
        }
    }

    pub async fn folder(pool: &SqlitePool, project_id: i64, name: &str, sort_order: i64) -> Folder {
        folders::create(pool, project_id, name, sort_order)
            .await
            .unwrap()
    }

    pub async fn dashboard(pool: &SqlitePool, folder_id: i64, title: &str) -> Dashboard {
        let input = DashboardInput {
            title: title.to_owned(),
            description: String::new(),
            layout: Layout::Seamed,
            filters: Vec::new(),
        };
        dashboards::create(pool, folder_id, &input).await.unwrap()
    }

    /// A text filter that takes many values and has no allowed list.
    pub fn text_filter(name: &str) -> DashboardFilter {
        DashboardFilter {
            name: name.to_owned(),
            label: name.to_owned(),
            kind: FilterKind::Text,
            multiple: true,
            allowed_values: Vec::new(),
            values_query: None,
        }
    }

    /// A text filter whose list of values is `sql` run on project `project_id`.
    pub fn values_filter(name: &str, project_id: i64, sql: &str) -> DashboardFilter {
        DashboardFilter {
            values_query: Some(ValuesQuery {
                project_id,
                sql: sql.to_owned(),
            }),
            ..text_filter(name)
        }
    }

    pub async fn dashboard_with_filters(
        pool: &SqlitePool,
        folder_id: i64,
        filters: Vec<DashboardFilter>,
    ) -> Dashboard {
        let input = DashboardInput {
            title: "Filtered".to_owned(),
            description: String::new(),
            layout: Layout::Seamed,
            filters,
        };
        dashboards::create(pool, folder_id, &input).await.unwrap()
    }

    /// A table widget at position 0 that runs `sql`.
    pub async fn sql_widget(pool: &SqlitePool, dashboard_id: i64, sql: &str) -> Widget {
        let widget = widget(pool, dashboard_id, "Query", 0).await;
        let id = widget.id;
        let input = WidgetInput {
            sql_query: sql.to_owned(),
            ..input_of(widget)
        };
        widgets::update(pool, id, &input).await.unwrap()
    }

    /// A card of `chart_type` that runs `SELECT 1`.
    pub async fn widget_of(pool: &SqlitePool, dashboard_id: i64, chart_type: ChartType) -> Widget {
        let widget = widget(pool, dashboard_id, "Card", 0).await;
        let id = widget.id;
        let input = WidgetInput {
            chart_type,
            body: chart_type.is_text().then(|| "text".to_owned()),
            sql_query: if chart_type.is_text() { String::new() } else { "SELECT 1".to_owned() },
            ..input_of(widget)
        };
        widgets::update(pool, id, &input).await.unwrap()
    }

    /// A `sql_widget` that also has `rows_sql` as its rows source.
    pub async fn rows_widget(
        pool: &SqlitePool,
        dashboard_id: i64,
        sql: &str,
        rows_sql: &str,
    ) -> Widget {
        let widget = sql_widget(pool, dashboard_id, sql).await;
        let id = widget.id;
        let input = WidgetInput {
            rows_sql: Some(rows_sql.to_owned()),
            ..input_of(widget)
        };
        widgets::update(pool, id, &input).await.unwrap()
    }

    /// `sql_widget` reading from `project_id` instead of its dashboard's
    /// project.
    pub async fn sql_widget_on(
        pool: &SqlitePool,
        dashboard_id: i64,
        sql: &str,
        project_id: i64,
    ) -> Widget {
        let widget = sql_widget(pool, dashboard_id, sql).await;
        let id = widget.id;
        let input = WidgetInput {
            project_id: Some(project_id),
            ..input_of(widget)
        };
        widgets::update(pool, id, &input).await.unwrap()
    }

    fn input_of(widget: Widget) -> WidgetInput {
        WidgetInput {
            builder: widget.builder,
            title: widget.title,
            chart_type: widget.chart_type,
            sql_query: widget.sql_query,
            visual_config: widget.visual_config,
            position: widget.position,
            width: widget.width,
            height: widget.height,
            project_id: widget.project_id,
            tab_id: widget.tab_id,
            body: widget.body,
            rows_sql: widget.rows_sql,
        }
    }

    /// One `query_logs` row, without its id, duration and time.
    #[derive(Debug, PartialEq, Eq, sqlx::FromRow)]
    pub struct LogRow {
        pub user_id: Option<i64>,
        pub project_id: i64,
        pub widget_id: Option<i64>,
        pub source: String,
        pub status: String,
        pub error_code: Option<String>,
        pub row_count: i64,
    }

    pub async fn query_logs(pool: &SqlitePool) -> Vec<LogRow> {
        sqlx::query_as(
            "SELECT user_id, project_id, widget_id, source, status, error_code, row_count \
             FROM query_logs ORDER BY id",
        )
        .fetch_all(pool)
        .await
        .unwrap()
    }

    pub async fn widget(
        pool: &SqlitePool,
        dashboard_id: i64,
        title: &str,
        position: i64,
    ) -> Widget {
        let input = WidgetInput {
            builder: None,
            title: title.to_owned(),
            chart_type: ChartType::Table,
            sql_query: "SELECT 1".to_owned(),
            visual_config: VisualConfig::default(),
            position,
            width: 2,
            height: 2,
            project_id: None,
            tab_id: None,
            body: None,
            rows_sql: None,
        };
        widgets::create(pool, dashboard_id, &input).await.unwrap()
    }
}
