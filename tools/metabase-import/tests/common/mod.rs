//! Helpers shared by the integration tests.

use std::error::Error;
use std::io;
use std::process::Output;

use bi_store::models::{Folder, Project};
use bi_store::repos::folders;
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use sqlx::SqlitePool;

// Helpers return `Result` because clippy allows `unwrap` only inside the
// test functions themselves.
pub type TestResult<T> = Result<T, Box<dyn Error>>;

/// A MySQL project whose slug is also its database name.
pub async fn create_project(pool: &SqlitePool, slug: &str) -> TestResult<Project> {
    let input = ProjectInput {
        name: slug.to_owned(),
        slug: slug.to_owned(),
        kind: "mysql".to_owned(),
        connection: ConnectionInput::EnvUrl(format!("{}_DB_URL", slug.to_uppercase())),
        db_name: slug.to_owned(),
        max_connections: 3,
        max_rows: 5000,
        max_bytes: 8_388_608,
        query_timeout_ms: 10_000,
        is_active: true,
    };
    Ok(projects::create(pool, &input).await?)
}

/// The report of a successful run; a failed run's log is the error.
pub fn stdout(output: io::Result<Output>) -> TestResult<String> {
    let output = output?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).into());
    }
    Ok(String::from_utf8(output.stdout)?)
}

/// The folders the import made for database `project_id`: those in the
/// project named after it.
// Each test file compiles this module, and not every one reads folders.
#[allow(dead_code)]
pub async fn folders_of(pool: &SqlitePool, project_id: i64) -> TestResult<Vec<Folder>> {
    let name = projects::get(pool, project_id).await?.name;
    let tree = folders::tree(pool).await?;
    let project = tree.roots().find(|root| root.name == name);
    Ok(project
        .map(|root| tree.children(root.id).cloned().collect())
        .unwrap_or_default())
}
