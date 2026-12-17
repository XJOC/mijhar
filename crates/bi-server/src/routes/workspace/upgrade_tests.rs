//! A database of before the one role a person (`015_roles_only.sql`), opened
//! as the server opens it: the admin's tree is whole, a written role shows and
//! builds what it did, and a grant of one's own shows nothing.

mod legacy;
mod permissions;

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
const BEFORE: i64 = 14;

/// "Retail" holds "Sales"; "People" stands apart. The first viewer holds a
/// role that builds in "Sales" and uses the database; the second was granted
/// both alone.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name)
    VALUES ('Store', 'store', 'UPGRADE_STORE_URL', 'store');
INSERT INTO folders (id, parent_id, name) VALUES
    (1, NULL, 'Retail'), (2, 1, 'Sales'), (3, NULL, 'People');
INSERT INTO dashboards (folder_id, title) VALUES (2, 'Revenue'), (3, 'Headcount');
INSERT INTO roles (id, name) VALUES (1, 'Analyst');
INSERT INTO role_folders (role_id, folder_id, can_build) VALUES (1, 2, 1);
INSERT INTO role_projects (role_id, project_id) VALUES (1, 1);
INSERT INTO users (id, email, name, role, role_id) VALUES
    (1, 'admin@x.com', '', 'admin', NULL),
    (2, 'role@x.com', '', 'viewer', 1),
    (3, 'own@x.com', '', 'viewer', NULL);
INSERT INTO folder_permissions (user_id, folder_id) VALUES (3, 2);
INSERT INTO project_permissions (user_id, project_id) VALUES (3, 1);
";

async fn write_old(path: &Path) -> TestResult<()> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    MIGRATOR.run_to(BEFORE, &mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    conn.close().await?;
    Ok(())
}

/// Each folder as `(name, path_only, can_build, dashboard titles, folders)`.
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
async fn the_upgraded_database_opens_with_what_the_roles_grant() {
    let dir = tempfile::tempdir().unwrap();
    let config = test_support::config(&dir).unwrap();
    write_old(&config.database_path).await.unwrap();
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
    let (by_role, databases) = tree_of(&state, 2).await.unwrap();
    assert_eq!(
        by_role,
        json!([[
            "Retail",
            true,
            false,
            [],
            [["Sales", false, true, ["Revenue"], []]]
        ]])
    );
    assert_eq!(databases, json!(["Store"]));
    let (own, databases) = tree_of(&state, 3).await.unwrap();
    assert_eq!((own, databases), (json!([]), json!([])));
}
