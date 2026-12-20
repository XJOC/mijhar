//! Rows created straight through `bi-store`, for tests that need them in place.

use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, FilterKind, ValuesQuery, VisualConfig};
use bi_store::models::{ChartType, Dashboard, Folder, Project, Role, User, Widget};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::folders::{self, FolderInput};
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use bi_store::repos::roles::{self, RoleDatabase, RoleFolder, RoleInput, WrittenRole};
use bi_store::repos::users;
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

/// A project: a folder without a parent.
pub async fn folder(pool: &SqlitePool, name: &str, sort_order: i64) -> Folder {
    save_folder(pool, None, name, sort_order).await
}

pub async fn subfolder(pool: &SqlitePool, parent_id: i64, name: &str, sort_order: i64) -> Folder {
    save_folder(pool, Some(parent_id), name, sort_order).await
}

async fn save_folder(
    pool: &SqlitePool,
    parent_id: Option<i64>,
    name: &str,
    sort_order: i64,
) -> Folder {
    let input = FolderInput {
        parent_id,
        name: name.to_owned(),
        sort_order,
    };
    folders::create(pool, &input).await.unwrap()
}

/// A user on the admin role, or a viewer on "مشاهد", which grants nothing.
pub async fn user(
    pool: &SqlitePool,
    email: &str,
    name: &str,
    role: Role,
) -> Result<User, StoreError> {
    match role {
        Role::Admin => users::create_admin(pool, email, name).await,
        Role::Viewer => users::create(pool, email, name, role_id(pool, "مشاهد").await).await,
    }
}

/// The id of the role named `name`; every database holds "مدير" and "مشاهد".
pub async fn role_id(pool: &SqlitePool, name: &str) -> i64 {
    sqlx::query_scalar("SELECT id FROM roles WHERE name = ?")
        .bind(name)
        .fetch_one(pool)
        .await
        .unwrap()
}

/// The user keeps their role and may not sign in.
pub async fn deactivate(pool: &SqlitePool, user_id: i64) -> Result<(), StoreError> {
    let role_id = users::get(pool, user_id).await?.role_id;
    users::update(pool, user_id, role_id, false).await?;
    Ok(())
}

/// The role of `user_id` alone, made at their first grant, so that a grant to
/// one person never reaches another.
async fn own_role(pool: &SqlitePool, user_id: i64) -> WrittenRole {
    let user = users::get(pool, user_id).await.unwrap();
    assert!(user.role != Role::Admin, "an admin takes no grants");
    let name = format!("own {user_id}");
    let all = roles::list(pool).await.unwrap();
    if let Some(role) = all.into_iter().find(|role| role.name == name) {
        return role;
    }
    let input = RoleInput {
        name,
        grants: Default::default(),
    };
    let role = roles::create(pool, &input).await.unwrap();
    users::update(pool, user_id, role.id, user.is_active)
        .await
        .unwrap();
    role
}

async fn save(pool: &SqlitePool, role: WrittenRole) {
    let input = RoleInput {
        name: role.name,
        grants: role.grants,
    };
    roles::update(pool, role.id, &input).await.unwrap();
}

/// The folder and everything under it, seen by this user.
pub async fn grant_folder(pool: &SqlitePool, user_id: i64, folder_id: i64) {
    let mut role = own_role(pool, user_id).await;
    role.grants.folders.push(RoleFolder {
        folder_id,
        can_build: false,
    });
    save(pool, role).await;
}

/// Takes back a grant of `grant_folder`.
pub async fn revoke_folder(pool: &SqlitePool, user_id: i64, folder_id: i64) {
    let mut role = own_role(pool, user_id).await;
    let before = role.grants.folders.len();
    role.grants.folders.retain(|g| g.folder_id != folder_id);
    assert!(role.grants.folders.len() < before, "no such grant");
    save(pool, role).await;
}

/// Using the database, for this user.
pub async fn grant_database(pool: &SqlitePool, user_id: i64, project_id: i64) {
    let mut role = own_role(pool, user_id).await;
    role.grants.databases.push(RoleDatabase {
        builder_only: false,
        project_id,
    });
    save(pool, role).await;
}

pub async fn dashboard(pool: &SqlitePool, folder_id: i64, title: &str) -> Dashboard {
    let input = DashboardInput {
        title: title.to_owned(),
        description: String::new(),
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
        default_values: Vec::new(),
        values_query: None,
        range_to: None,
        depends_on: None,
    }
}

/// A date filter that takes one value.
pub fn date_filter(name: &str) -> DashboardFilter {
    DashboardFilter {
        kind: FilterKind::Date,
        multiple: false,
        depends_on: None,
        ..text_filter(name)
    }
}

/// A text filter whose list of values is `sql` run on project `project_id`.
pub fn values_filter(name: &str, project_id: i64, sql: &str) -> DashboardFilter {
    DashboardFilter {
        values_query: Some(ValuesQuery {
            project_id,
            sql: sql.to_owned(),
        }),
        depends_on: None,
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
        filters,
    };
    dashboards::create(pool, folder_id, &input).await.unwrap()
}

/// A table widget at position 0 that runs `sql` on database `project_id`.
pub async fn sql_widget(
    pool: &SqlitePool,
    dashboard_id: i64,
    project_id: i64,
    sql: &str,
) -> Widget {
    let widget = widget(pool, dashboard_id, project_id, "Query", 0).await;
    let id = widget.id;
    let input = WidgetInput {
        sql_query: sql.to_owned(),
        ..input_of(widget)
    };
    widgets::update(pool, id, &input).await.unwrap()
}

/// A `sql_widget` that also has `rows_sql` as its rows source.
pub async fn rows_widget(
    pool: &SqlitePool,
    dashboard_id: i64,
    project_id: i64,
    sql: &str,
    rows_sql: &str,
) -> Widget {
    let widget = sql_widget(pool, dashboard_id, project_id, sql).await;
    let id = widget.id;
    let input = WidgetInput {
        rows_sql: Some(rows_sql.to_owned()),
        ..input_of(widget)
    };
    widgets::update(pool, id, &input).await.unwrap()
}

pub fn input_of(widget: Widget) -> WidgetInput {
    WidgetInput {
        question_id: None,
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
    project_id: i64,
    title: &str,
    position: i64,
) -> Widget {
    let input = WidgetInput {
        question_id: None,
        builder: None,
        title: title.to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        visual_config: VisualConfig::default(),
        position,
        width: 2,
        height: 2,
        project_id: Some(project_id),
        tab_id: None,
        body: None,
        rows_sql: None,
    };
    widgets::create(pool, dashboard_id, &input).await.unwrap()
}
