//! Run on each disposable MySQL 8 and MariaDB 11 projection fixture.
#![cfg(test)]
#![cfg(feature = "live-db")]

use std::{sync::Arc, time::Duration};

use bi_engine::EngineError;
use bi_engine::explorer::{self, selected};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};
use sqlx::{Executor, MySqlPool};

async fn fixture() -> (MySqlPool, &'static str) {
    let url = std::env::var("MIJHAR_TEST_DDL_URL").expect("missing fixture");
    let writer = MySqlPool::connect(&url).await.map_err(|_| ()).unwrap();
    let (db, version): (String, String) = sqlx::query_as("SELECT DATABASE(), VERSION()")
        .fetch_one(&writer)
        .await
        .unwrap();
    assert_eq!(db, "projection_race");
    let physical = if version.starts_with("11.") && version.contains("MariaDB") {
        "int(11)"
    } else {
        assert!(version.starts_with("8.") && !version.contains("MariaDB"));
        "int"
    };
    for sql in [
        "DROP VIEW IF EXISTS choice_view",
        "DROP TABLE IF EXISTS choice_base, choice_memory",
        "CREATE TABLE choice_base (z INT, hidden_col INT INVISIBLE,
         virtual_col INT GENERATED ALWAYS AS (z+1) VIRTUAL,
         stored_col INT GENERATED ALWAYS AS (z+2) STORED,
         unsupported DECIMAL(8,2) UNSIGNED, a VARCHAR(20)) ENGINE=InnoDB",
        "CREATE TABLE choice_memory (id INT) ENGINE=MEMORY",
        "CREATE VIEW choice_view AS SELECT z FROM choice_base",
    ] {
        writer.execute(sql).await.unwrap();
    }
    (writer, physical)
}

fn project() -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: Connection::EnvUrl("MIJHAR_TEST_URL".into()),
        db_name: "projection_race".into(),
        max_connections: 1,
        limits: Limits {
            max_rows: 1,
            max_bytes: 4096,
        },
        query_timeout: Duration::from_secs(10),
    }
}

#[tokio::test]
async fn fresh_physical_fields_only_without_replacing_shared_catalog() {
    let (writer, physical) = fixture().await;
    let sources = Sources::new();
    let limiter = QueryLimiter::new(1);
    let project = project();
    let cached = explorer::schema(&sources, &limiter, &project)
        .await
        .unwrap();
    assert!(cached.table("choice_view").unwrap().view);
    let slot = limiter.acquire().await.unwrap();
    let tables = selected::choices(&sources, &slot, &project).await.unwrap();
    assert!(tables.windows(2).all(|w| w[0].name < w[1].name));
    assert!(
        !tables
            .iter()
            .any(|t| matches!(t.name.as_str(), "choice_view" | "choice_memory"))
    );
    let base = tables.iter().find(|t| t.name == "choice_base").unwrap();
    assert!(
        base.columns
            .iter()
            .map(|c| (c.name.as_str(), c.column_type.as_str()))
            .eq([("z", physical), ("a", "varchar(20)")])
    );
    writer
        .execute("ALTER TABLE choice_base MODIFY a VARCHAR(20) INVISIBLE")
        .await
        .unwrap();
    let fresh = selected::choices(&sources, &slot, &project).await.unwrap();
    let base = fresh.iter().find(|t| t.name == "choice_base").unwrap();
    assert!(base.columns.iter().map(|c| c.name.as_str()).eq(["z"]));
    // A changed connection must not inherit the warm pool for this same id.
    let mut disconnected = project.clone();
    disconnected.connection = Connection::Fields {
        host: String::new(),
        port: 0,
        user: String::new(),
        password: None,
    };
    assert_eq!(
        selected::choices(&sources, &slot, &disconnected).await,
        Err(EngineError::SourceNotConfigured)
    );
    drop(slot);
    assert!(Arc::ptr_eq(
        &cached,
        &explorer::schema(&sources, &limiter, &project)
            .await
            .unwrap()
    ));
    writer.execute("DROP VIEW choice_view").await.unwrap();
    writer
        .execute("DROP TABLE choice_base, choice_memory")
        .await
        .unwrap();
}
