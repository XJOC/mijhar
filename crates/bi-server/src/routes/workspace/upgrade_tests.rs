//! The upgrade that brings written roles (`011_roles.sql`): an admin and a
//! viewer of before it see the tree their grants gave them.

use std::path::Path;
use std::time::Duration;

use axum::http::Method;
use bi_store::repos::sessions;
use serde_json::{Value, json};
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::types::chrono::Utc;
use sqlx::{ConnectOptions, Connection};

use crate::state::AppState;
use crate::test_support::{self, TestResult, call};

static MIGRATOR: Migrator = sqlx::migrate!("../bi-store/migrations");
const ROLES_VERSION: i64 = 11;
/// The first schema that needs the roles to be there.
const ROLES_ONLY: i64 = 15;

/// "Retail" holds "Sales"; "People" stands apart. The viewer was granted
/// "Sales" and the browsing of one database.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name)
    VALUES ('Store', 'store', 'UPGRADE_STORE_URL', 'store');
INSERT INTO folders (id, parent_id, name) VALUES
    (1, NULL, 'Retail'), (2, 1, 'Sales'), (3, NULL, 'People');
INSERT INTO dashboards (folder_id, title) VALUES (2, 'Revenue'), (3, 'Headcount');
INSERT INTO users (id, email, name, role)
    VALUES (1, 'admin@x.com', '', 'admin'), (2, 'viewer@x.com', '', 'viewer');
INSERT INTO folder_permissions (user_id, folder_id) VALUES (2, 2);
INSERT INTO project_permissions (user_id, project_id) VALUES (2, 1);
";

async fn write_without_roles(path: &Path) -> TestResult<()> {
    let others = MIGRATOR
        .iter()
        .filter(|m| m.version != ROLES_VERSION && m.version < ROLES_ONLY)
        .cloned()
        .collect();
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    Migrator::with_migrations(others).run(&mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    conn.close().await?;
    Ok(())
}

/// Each folder as `(name, path_only, can_build, dashboard titles, folders)`,
/// and the names of the databases.
fn seen(folders: &Value) -> Value {
    let folder = |f: &Value| {
        let titles: Vec<&Value> = f["dashboards"]
            .as_array()
            .unwrap()
            .iter()
            .map(|d| &d["title"])
            .collect();
        json!([
            f["name"],
            f["path_only"],
            f["can_build"],
            titles,
            seen(&f["folders"])
        ])
    };
    folders.as_array().unwrap().iter().map(folder).collect()
}

async fn tree_of(state: &AppState, user: i64) -> TestResult<(Value, Value)> {
    let id = format!("upgrade-session-{user}");
    let expires = Utc::now().naive_utc() + Duration::from_secs(3600);
    sessions::create(&state.pool, &crate::auth::stored_id(&id), user, expires).await?;
    let cookie = format!("mijhar_session={id}");
    let sent = call(state, Method::GET, "/api/v1/workspace/tree", &cookie, None).await?;
    let databases = sent.body["databases"].as_array().unwrap();
    let names: Value = databases.iter().map(|d| d["name"].clone()).collect();
    Ok((seen(&sent.body["projects"]), names))
}

#[tokio::test]
async fn an_admin_and_a_viewer_see_the_same_tree_after_it() {
    let dir = tempfile::tempdir().unwrap();
    let config = test_support::config(&dir).unwrap();
    write_without_roles(&config.database_path).await.unwrap();
    let pool = bi_store::db::open(&config.database_path).await.unwrap();
    let state = AppState::new(pool, config);

    let (admin, databases) = tree_of(&state, 1).await.unwrap();
    assert_eq!(
        admin,
        json!([
            ["People", false, true, ["Headcount"], []],
            [
                "Retail",
                false,
                true,
                [],
                [["Sales", false, true, ["Revenue"], []]]
            ],
        ])
    );
    assert_eq!(databases, json!(["Store"]));
    let (viewer, databases) = tree_of(&state, 2).await.unwrap();
    assert_eq!(
        viewer,
        json!([[
            "Retail",
            true,
            false,
            [],
            [["Sales", false, false, ["Revenue"], []]]
        ]])
    );
    assert_eq!(databases, json!(["Store"]));
}
