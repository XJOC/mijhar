//! Helpers shared by the integration tests.

// Each test file compiles this module, and not every one imports questions.
#[allow(dead_code)]
pub mod questions;

use std::error::Error;
use std::io;
use std::process::Output;

use bi_store::models::{Folder, Project};
use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use bi_store::repos::{dashboards, folders};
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

/// The top folders, in the order the sidebar shows them.
#[allow(dead_code)]
pub async fn roots(pool: &SqlitePool) -> TestResult<Vec<Folder>> {
    Ok(folders::tree(pool).await?.roots().cloned().collect())
}

/// Every folder in the order the sidebar shows it, as `A / B: title, title`.
// Each test file compiles this module, and not every one reads folders.
#[allow(dead_code)]
pub async fn contents(pool: &SqlitePool) -> TestResult<Vec<String>> {
    let tree = folders::tree(pool).await?;
    let mut out = Vec::new();
    let mut next: Vec<_> = tree.roots().map(|f| (f.name.clone(), f.id)).collect();
    next.reverse();
    while let Some((path, id)) = next.pop() {
        let held = dashboards::list(pool, id).await?;
        let titles: Vec<_> = held.into_iter().map(|d| d.title).collect();
        let line = format!("{path}: {}", titles.join(", "));
        out.push(line.trim_end().to_owned());
        let children = tree.children(id);
        let mut under: Vec<_> = children
            .map(|f| (format!("{path} / {}", f.name), f.id))
            .collect();
        under.reverse();
        next.extend(under);
    }
    Ok(out)
}
