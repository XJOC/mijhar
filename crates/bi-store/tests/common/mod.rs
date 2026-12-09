// Each test binary compiles this module but uses only some of its helpers.
#![allow(dead_code)]

use std::error::Error;

use bi_store::models::{Folder, Project, Role, User};
use bi_store::repos::projects::{ConnectionInput, ProjectInput};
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

pub async fn folder(pool: &SqlitePool, project_id: i64, name: &str) -> TestResult<Folder> {
    Ok(folders::create(pool, project_id, name, 0).await?)
}

pub async fn viewer(pool: &SqlitePool, email: &str) -> TestResult<User> {
    Ok(users::create(pool, email, "", Role::Viewer).await?)
}

/// Dashboards have no repository yet, so tests insert them directly.
pub async fn dashboard(pool: &SqlitePool, folder_id: i64) -> TestResult<i64> {
    let id = sqlx::query_scalar(
        "INSERT INTO dashboards (folder_id, title) VALUES (?, 'd') RETURNING id",
    )
    .bind(folder_id)
    .fetch_one(pool)
    .await?;
    Ok(id)
}
