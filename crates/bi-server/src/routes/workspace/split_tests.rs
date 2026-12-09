//! `014_split.sql` as the people who use the server meet it: what each user
//! could see and browse before it, asked of the old schema with the old rule,
//! is what the API shows them after it. The two changes the plan makes on
//! purpose are asserted for themselves: a database that is off no longer hides
//! its project, and a card of another database runs for whoever sees the board.

use std::collections::BTreeSet;
use std::path::Path;
use std::time::Duration;

use axum::http::{Method, StatusCode};
use bi_store::repos::sessions;
use serde_json::{Value, json};
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::types::chrono::Utc;
use sqlx::{ConnectOptions, Connection, SqliteConnection, SqlitePool};

use crate::state::AppState;
use crate::test_support::{self, TestResult, call};

static MIGRATOR: Migrator = sqlx::migrate!("../bi-store/migrations");

/// Databases 1 and 2 are on and 3 is off. Folders 1 and 2 are in project 1,
/// 3 in project 2 and 4 in project 3. Card 2 sits on a board of project 1 and
/// reads database 2.
const ROWS: &str = "
INSERT INTO projects (name, slug, env_url_key, db_name, is_active) VALUES
    ('Store', 'store', 'SPLIT_STORE_URL', 'store', 1),
    ('People', 'people', 'SPLIT_PEOPLE_URL', 'people', 1),
    ('Archive', 'archive', 'SPLIT_ARCHIVE_URL', 'archive', 0);
INSERT INTO folders (id, project_id, name) VALUES
    (1, 1, 'Sales'), (2, 1, 'Stock'), (3, 2, 'Staff'), (4, 3, 'Old');
INSERT INTO dashboards (id, folder_id, title) VALUES
    (1, 1, 'Revenue'), (2, 2, 'Shelves'), (3, 3, 'Headcount'), (4, 4, 'History');
INSERT INTO widgets (id, dashboard_id, title, chart_type, sql_query, visual_config_json, project_id) VALUES
    (1, 1, 'own', 'table', 'SELECT 1', '{\"x\":null,\"y\":[]}', NULL),
    (2, 1, 'away', 'table', 'SELECT 1', '{\"x\":null,\"y\":[]}', 2),
    (3, 4, 'old', 'table', 'SELECT 1', '{\"x\":null,\"y\":[]}', NULL);
INSERT INTO users (id, email, name, role) VALUES
    (1, 'admin@x.com', '', 'admin'),
    (2, 'all@x.com', '', 'viewer'),
    (3, 'single@x.com', '', 'viewer'),
    (4, 'narrow@x.com', '', 'viewer'),
    (5, 'orphan@x.com', '', 'viewer'),
    (6, 'browser@x.com', '', 'viewer'),
    (7, 'archive@x.com', '', 'viewer');
INSERT INTO project_permissions (user_id, project_id, all_folders, can_browse_tables) VALUES
    (2, 1, 1, 0), (2, 2, 0, 1),
    (3, 1, 0, 0), (3, 2, 0, 1),
    (4, 1, 1, 0),
    (6, 1, 0, 1), (6, 3, 0, 1),
    (7, 3, 1, 1);
INSERT INTO folder_permissions (user_id, folder_id) VALUES (3, 2), (3, 3), (5, 1);
";

const USERS: [i64; 7] = [1, 2, 3, 4, 5, 6, 7];

/// The old rule: an admin sees all; anyone else an active project they hold a
/// grant on, and in it every folder with `all_folders`, else the folders
/// granted one by one.
const SAW: &str = "
SELECT d.id FROM dashboards d
  JOIN folders f ON f.id = d.folder_id
  JOIN projects p ON p.id = f.project_id
 WHERE (SELECT role FROM users WHERE id = ?1) = 'admin'
    OR (p.is_active AND EXISTS (
        SELECT 1 FROM project_permissions g
         WHERE g.user_id = ?1 AND g.project_id = p.id
           AND (g.all_folders OR EXISTS (
               SELECT 1 FROM folder_permissions fp
                WHERE fp.user_id = ?1 AND fp.folder_id = f.id))))";

/// The old rule for the explorer.
const BROWSED: &str = "
SELECT p.id FROM projects p
 WHERE (SELECT role FROM users WHERE id = ?1) = 'admin'
    OR (p.is_active AND EXISTS (
        SELECT 1 FROM project_permissions g
         WHERE g.user_id = ?1 AND g.project_id = p.id AND g.can_browse_tables))";

#[derive(Debug, Default, PartialEq, Eq)]
struct View {
    dashboards: BTreeSet<i64>,
    databases: BTreeSet<i64>,
}

async fn old_view(conn: &mut SqliteConnection, user: i64) -> TestResult<View> {
    let dashboards: Vec<i64> = sqlx::query_scalar(SAW)
        .bind(user)
        .fetch_all(&mut *conn)
        .await?;
    let databases: Vec<i64> = sqlx::query_scalar(BROWSED)
        .bind(user)
        .fetch_all(&mut *conn)
        .await?;
    Ok(View {
        dashboards: dashboards.into_iter().collect(),
        databases: databases.into_iter().collect(),
    })
}

/// The database at the last schema before the split, and what each user saw.
async fn write_old(path: &Path) -> TestResult<Vec<View>> {
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .connect()
        .await?;
    MIGRATOR.run_to(13, &mut conn).await?;
    sqlx::raw_sql(ROWS).execute(&mut conn).await?;
    let mut views = Vec::new();
    for user in USERS {
        views.push(old_view(&mut conn, user).await?);
    }
    conn.close().await?;
    Ok(views)
}

async fn cookie(pool: &SqlitePool, user: i64) -> TestResult<String> {
    let id = format!("split-session-{user}");
    let expires = Utc::now().naive_utc() + Duration::from_secs(3600);
    sessions::create(pool, &crate::auth::stored_id(&id), user, expires).await?;
    Ok(format!("mijhar_session={id}"))
}

fn collect(folders: &Value, dashboards: &mut BTreeSet<i64>) {
    for folder in folders.as_array().into_iter().flatten() {
        let own = folder["dashboards"].as_array().into_iter().flatten();
        dashboards.extend(own.filter_map(|d| d["id"].as_i64()));
        collect(&folder["folders"], dashboards);
    }
}

async fn new_view(state: &AppState, cookie: &str) -> TestResult<View> {
    let tree = call(state, Method::GET, "/api/v1/workspace/tree", cookie, None).await?;
    let mut view = View::default();
    collect(&tree.body["projects"], &mut view.dashboards);
    let databases = tree.body["databases"].as_array().into_iter().flatten();
    view.databases = databases.filter_map(|d| d["id"].as_i64()).collect();
    Ok(view)
}

/// The migrated server, each user's cookie and what each saw before.
struct World {
    _dir: tempfile::TempDir,
    state: AppState,
    cookies: Vec<String>,
    before: Vec<View>,
}

async fn migrated() -> TestResult<World> {
    let dir = tempfile::tempdir()?;
    let config = test_support::config(&dir)?;
    let before = write_old(&config.database_path).await?;
    let pool = bi_store::db::open(&config.database_path).await?;
    let state = AppState::new(pool, config);
    let mut cookies = Vec::new();
    for user in USERS {
        cookies.push(cookie(&state.pool, user).await?);
    }
    Ok(World {
        _dir: dir,
        state,
        cookies,
        before,
    })
}

fn view(dashboards: &[i64], databases: &[i64]) -> View {
    View {
        dashboards: dashboards.iter().copied().collect(),
        databases: databases.iter().copied().collect(),
    }
}

#[tokio::test]
async fn every_user_sees_and_browses_what_they_did_before() {
    let world = migrated().await.unwrap();
    // The old rule, spelled out, so the comparison cannot pass on two empty
    // answers.
    assert_eq!(
        world.before,
        [
            view(&[1, 2, 3, 4], &[1, 2, 3]),
            view(&[1, 2], &[2]),
            view(&[2, 3], &[2]),
            view(&[1, 2], &[]),
            view(&[], &[]),
            view(&[], &[1]),
            view(&[], &[]),
        ]
    );
    for (at, user) in USERS.into_iter().enumerate() {
        let now = new_view(&world.state, &world.cookies[at]).await.unwrap();
        // The one change: the project of a database that is off stays.
        let mut expected = view(&[], &[]);
        expected.dashboards.clone_from(&world.before[at].dashboards);
        expected.databases.clone_from(&world.before[at].databases);
        if user == 7 {
            expected.dashboards.insert(4);
        }
        assert_eq!(now, expected, "user {user}");

        for dashboard in 1..=4 {
            let uri = format!("/api/v1/dashboards/{dashboard}");
            let sent = call(&world.state, Method::GET, &uri, &world.cookies[at], None)
                .await
                .unwrap();
            let open = expected.dashboards.contains(&dashboard);
            let status = if open {
                StatusCode::OK
            } else {
                StatusCode::FORBIDDEN
            };
            assert_eq!(sent.status, status, "user {user}, dashboard {dashboard}");
        }
    }
}

/// The code a run answers with; a card that passed the permission check fails
/// only on its database's unset variable.
async fn run(world: &World, user: usize, widget: i64) -> Value {
    let uri = format!("/api/v1/widgets/{widget}/run");
    let body = Some(json!({ "filters": {} }));
    let cookie = &world.cookies[user - 1];
    let sent = call(&world.state, Method::POST, &uri, cookie, body)
        .await
        .unwrap();
    sent.body["code"].clone()
}

#[tokio::test]
async fn the_board_decides_who_runs_a_card_and_a_database_that_is_off_says_so() {
    let world = migrated().await.unwrap();
    // "narrow" holds no grant on database 2 and runs its card all the same.
    assert_eq!(run(&world, 4, 1).await, json!("source_not_configured"));
    assert_eq!(run(&world, 4, 2).await, json!("source_not_configured"));
    // "orphan" had a folder grant without a project grant: still nothing.
    assert_eq!(run(&world, 5, 1).await, json!("forbidden"));
    // The board of a database that is off opens, and its card says why not.
    assert_eq!(run(&world, 7, 3).await, json!("project_inactive"));
}
