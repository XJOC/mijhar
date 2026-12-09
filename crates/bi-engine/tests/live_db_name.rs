//! The project's `db_name` picks the database, whatever the URL names:
//! `just test-db` runs this on MySQL 8 and MariaDB 11 with MIJHAR_TEST_URL
//! pointing at the reader user and `mijhar_test`.
//!
//! One test in its own file, because it sets environment variables: no
//! other test thread may read the environment at the same time.
#![cfg(feature = "live-db")]

use std::time::Duration;

use bi_engine::executor::{Format, Query, Status, execute};
use bi_engine::explorer::{PageRequest, TableQuery, browse, schema};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};

const NO_DB_KEY: &str = "MIJHAR_TEST_URL_NO_DB";
const OTHER_DB_KEY: &str = "MIJHAR_TEST_URL_OTHER_DB";

fn project(id: i64, env_url_key: &str) -> ProjectSource {
    ProjectSource {
        id,
        kind: SourceKind::MySql,
        connection: Connection::EnvUrl(env_url_key.to_owned()),
        db_name: "mijhar_test".to_owned(),
        max_connections: 1,
        limits: Limits {
            max_rows: 5000,
            max_bytes: 1 << 20,
        },
        query_timeout: Duration::from_secs(10),
    }
}

async fn query_body(sources: &Sources, project: &ProjectSource, sql: &str) -> String {
    let query = Query {
        sql,
        vars: &[],
        format: Format::Json,
    };
    let execution = execute(sources, &QueryLimiter::new(4), project, &query).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    // Empty when there is no output, so the caller's assertion reports it.
    let bytes = execution
        .output
        .map(|output| output.chunks.concat())
        .unwrap_or_default();
    String::from_utf8_lossy(&bytes).into_owned()
}

#[tokio::test]
async fn db_name_picks_the_database_whatever_the_url_names() {
    // Two variants of MIJHAR_TEST_URL: one without a database, and one that
    // names `other_db`, which has none of the project's tables.
    let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL");
    let (server, db) = url.rsplit_once('/').expect("a URL with a path");
    assert_eq!(db, "mijhar_test", "MIJHAR_TEST_URL must name mijhar_test");
    // SAFETY: this is the only test in the binary and no connection is open
    // yet, so no other thread reads the environment meanwhile.
    unsafe {
        std::env::set_var(NO_DB_KEY, server);
        std::env::set_var(OTHER_DB_KEY, format!("{server}/other_db"));
    }
    let sources = Sources::new();
    let limiter = QueryLimiter::new(4);

    // A URL without a database: no MySQL error 1046.
    let no_db = project(1, NO_DB_KEY);
    let body = query_body(&sources, &no_db, "SELECT COUNT(*) AS n FROM numbers").await;
    assert!(body.contains("[[1000]]"), "{body}");

    // A URL that names another database: the query runs on db_name.
    let other = project(2, OTHER_DB_KEY);
    let body = query_body(&sources, &other, "SELECT DATABASE() AS db").await;
    assert!(body.contains("mijhar_test"), "{body}");
    assert!(!body.contains("other_db"), "{body}");

    // The catalog and the explorer read the same database.
    let catalog = schema(&sources, &limiter, &other).await.unwrap();
    assert!(catalog.table("customers").is_some());
    assert!(catalog.table("secret").is_none());
    let customers = TableQuery {
        table: "customers",
        sort: None,
        search: None,
        filter: None,
    };
    let page = PageRequest { number: 1, size: 5 };
    let page = browse(&sources, &limiter, &other, &customers, page).await;
    assert_eq!(
        page.execution.status,
        Status::Ok,
        "{:?}",
        page.execution.error
    );
    assert_eq!(page.execution.rows, 5);
}
