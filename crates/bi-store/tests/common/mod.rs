// Each test binary compiles this module but uses only some of its helpers.
#![allow(dead_code)]

use std::error::Error;

use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Folder, Project, User};
use bi_store::repos::folders::FolderInput;
use bi_store::repos::projects::{ConnectionInput, ProjectInput};
use bi_store::repos::trash::{self, Kind};
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::repos::{folders, projects, users};
use sqlx::SqlitePool;
use tempfile::TempDir;

// Helpers return `Result` because clippy allows `unwrap` only inside the
// test functions themselves, not in shared helpers.
pub type TestResult<T> = Result<T, Box<dyn Error>>;

/// A fresh database in its own temporary directory. The directory must
/// outlive the pool, so both are returned.
pub async fn fresh_db() -> TestResult<(TempDir, SqlitePool)> {
    let dir = tempfile::tempdir()?;
    let pool = bi_store::db::open(&dir.path().join("app.db")).await?;
    Ok((dir, pool))
}

pub fn project_input(slug: &str) -> ProjectInput {
    ProjectInput {
        name: format!("Project {slug}"),
        slug: slug.to_owned(),
        kind: "mysql".to_owned(),
        connection: ConnectionInput::EnvUrl(format!("DB_URL_{}", slug.to_uppercase())),
        db_name: slug.to_owned(),
        max_connections: 3,
        max_rows: 5000,
        max_bytes: 8_388_608,
        query_timeout_ms: 10_000,
        is_active: true,
    }
}

pub async fn project(pool: &SqlitePool, slug: &str) -> TestResult<Project> {
    Ok(projects::create(pool, &project_input(slug)).await?)
}

pub async fn subfolder(pool: &SqlitePool, parent_id: i64, name: &str) -> TestResult<Folder> {
    let input = FolderInput {
        parent_id: Some(parent_id),
        name: name.to_owned(),
        sort_order: 0,
    };
    Ok(folders::create(pool, &input).await?)
}

/// A project: a folder without a parent.
pub async fn folder(pool: &SqlitePool, name: &str) -> TestResult<Folder> {
    let input = FolderInput {
        parent_id: None,
        name: name.to_owned(),
        sort_order: 0,
    };
    Ok(folders::create(pool, &input).await?)
}

/// The id of the role named `name`; a fresh database holds "مدير" and "مشاهد".
pub async fn role_id(pool: &SqlitePool, name: &str) -> TestResult<i64> {
    let id = sqlx::query_scalar("SELECT id FROM roles WHERE name = ?")
        .bind(name)
        .fetch_one(pool)
        .await?;
    Ok(id)
}

/// Deleting a dashboard for good: to the trash, then out of it.
pub async fn delete_dashboard(pool: &SqlitePool, id: i64) -> TestResult<()> {
    trash::trash_dashboard(pool, id).await?;
    trash::purge(pool, Kind::Dashboard, id).await?;
    Ok(())
}

/// A user on the role that grants nothing.
pub async fn viewer(pool: &SqlitePool, email: &str) -> TestResult<User> {
    let role = role_id(pool, "مشاهد").await?;
    Ok(users::create(pool, email, "", role).await?)
}

/// Dashboards have no repository yet, so tests insert them directly.
pub async fn dashboard(pool: &SqlitePool, folder_id: i64) -> TestResult<i64> {
    let id = sqlx::query_scalar(
        "INSERT INTO dashboards_all (folder_id, title) VALUES (?, 'd') RETURNING id",
    )
    .bind(folder_id)
    .fetch_one(pool)
    .await?;
    Ok(id)
}

/// A `kpi` card written as SQL on the dashboard, reading `project_id`.
/// Returns its id.
pub async fn card(
    pool: &SqlitePool,
    dashboard_id: i64,
    tab_id: Option<i64>,
    project_id: i64,
) -> TestResult<i64> {
    let input = WidgetInput {
        question_id: None,
        tab_id,
        title: "w".to_owned(),
        chart_type: ChartType::Kpi,
        sql_query: "SELECT 1".to_owned(),
        body: None,
        visual_config: VisualConfig::default(),
        rows_sql: None,
        position: 0,
        width: 1,
        height: 1,
        project_id: Some(project_id),
        builder: None,
    };
    Ok(widgets::create(pool, dashboard_id, &input).await?.id)
}
