use super::{AppState, MIGRATOR, TestResult, permissions, test_support};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection};
use std::path::Path;

const CONTENT: &str = r#"
INSERT INTO projects(id,name,slug,kind,env_url_key,db_name)
    VALUES(1,'Orders','orders','sqlite','MIJHAR_LEGACY_TEST_ORDERS','main');
INSERT INTO folders(id,parent_id,name) VALUES
    (1,NULL,'Retail'),(2,1,'Sales'),(3,1,'People'),(4,2,'Daily');
INSERT INTO dashboards_all(id,folder_id,title) VALUES
    (1,1,'Overview'),(3,3,'Team'),(4,4,'Revenue');
INSERT INTO questions_all(id,project_id,title,chart_type,sql_query,visual_config_json)
    SELECT id,1,'Orders','table','SELECT amount FROM orders ORDER BY amount',
           '{"x":null,"y":[],"money":[]}' FROM dashboards_all;
INSERT INTO widgets(id,dashboard_id,question_id) VALUES(1,1,1),(3,3,3),(4,4,4);
INSERT INTO roles(id,name) VALUES(10,'Readers'),(11,'Analysts'),(12,'Source only');
INSERT INTO role_folders(role_id,folder_id,can_build) VALUES(10,2,0),(11,2,1);
INSERT INTO role_projects(role_id,project_id) VALUES(11,1),(12,1);
INSERT INTO users(id,email,is_active) VALUES
    (1,'admin@example.test',1),(2,'reader@example.test',1),(3,'analyst@example.test',1),
    (4,'source@example.test',1),(5,'disabled@example.test',0);
INSERT INTO user_roles SELECT 1,id FROM roles WHERE is_admin=1;
INSERT INTO user_roles(user_id,role_id) VALUES(2,10),(3,11),(4,12),(5,11);
"#;

#[tokio::test]
async fn inherited_board_runs_on_both_opens() -> TestResult<()> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/qa-tmp");
    std::fs::create_dir_all(&root)?;
    let root = root.canonicalize()?;
    // SQLite sources require a URL variable. Isolate it from parallel tests.
    if std::env::var_os("MIJHAR_LEGACY_TEST_CHILD").is_none() {
        let dir = tempfile::tempdir_in(&root)?;
        let source = dir.path().join("orders.db");
        let (_, module) = module_path!().split_once("::").unwrap();
        let status = std::process::Command::new(std::env::current_exe()?)
            .arg("--exact")
            .arg(format!("{module}::inherited_board_runs_on_both_opens"))
            .env_clear()
            .env("TMPDIR", dir.path())
            .env("MIJHAR_LEGACY_TEST_CHILD", "1")
            .env(
                "MIJHAR_LEGACY_TEST_ORDERS",
                format!("sqlite://{}", source.display()),
            )
            .status()?;
        assert!(status.success() && source.is_file());
        return Ok(());
    }

    let dir = std::env::temp_dir();
    assert_eq!(dir.parent(), Some(root.as_path()));
    let path = dir.join("orders.db");
    assert_eq!(
        std::env::var("MIJHAR_LEGACY_TEST_ORDERS")?,
        format!("sqlite://{}", path.display())
    );
    let mut source = SqliteConnectOptions::new()
        .filename(path)
        .create_if_missing(true)
        .connect()
        .await?;
    sqlx::raw_sql("CREATE TABLE orders(amount INTEGER); INSERT INTO orders VALUES(70),(50);")
        .execute(&mut source)
        .await?;
    source.close().await?;
    for version in [None, Some(22), Some(23), Some(25)] {
        check_install(&dir, version).await?;
    }
    Ok(())
}

async fn check_install(root: &Path, version: Option<i64>) -> TestResult<()> {
    let dir = tempfile::tempdir_in(root)?;
    let path = test_support::config(&dir)?.database_path;
    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await?;
    if let Some(version) = version {
        MIGRATOR.run_to(version, &mut conn).await?;
    } else {
        MIGRATOR.run(&mut conn).await?;
    }
    sqlx::raw_sql(CONTENT).execute(&mut conn).await?;
    let limited = version != Some(22);
    if limited {
        sqlx::query("UPDATE role_projects SET builder_only=1 WHERE role_id=12")
            .execute(&mut conn)
            .await?;
    }
    conn.close().await?;

    for pass in 1..=2 {
        let state = AppState::new(
            bi_store::db::open(&path).await?,
            test_support::config(&dir)?,
        );
        let protected: i64 = sqlx::query_scalar("SELECT count(*) FROM field_sources")
            .fetch_one(&state.pool)
            .await?;
        assert_eq!(protected, 0, "{version:?}, open {pass}");
        permissions::check(&state, limited, pass).await?;
        state.sources.invalidate(1).await;
        state.pool.close().await;
    }
    Ok(())
}
