use std::{sync::Arc, time::Duration};

use bi_engine::EngineError;
use bi_engine::executor::{Execution, Status};
use bi_engine::explorer::selected::{self, GrantColumn, GrantTable};
use bi_engine::explorer::{self, Catalog, PageRequest, Table, TableQuery};
use bi_engine::limits::{Limits, QueryLimiter};
use bi_engine::source::{Connection, ProjectSource, SourceKind, Sources};
use serde_json::{Value, json};
use sqlx::mysql::{MySqlConnectOptions, MySqlPoolOptions};
use sqlx::{Executor, MySqlPool};

const DB: &str = "projection_race";
const READER: &str = "MIJHAR_TEST_URL";

#[derive(Clone, Copy)]
pub(super) enum Server {
    Mysql8,
    MariaDb11,
}

pub(super) struct Fixture {
    pub(super) server: Server,
    reader: MySqlPool,
    writer: MySqlPool,
    sources: Sources,
    project: ProjectSource,
    limiter: QueryLimiter,
}

async fn pool(key: &str) -> MySqlPool {
    let options = std::env::var(key)
        .unwrap_or_else(|_| panic!("missing live-db fixture URL"))
        .parse::<MySqlConnectOptions>()
        .unwrap_or_else(|_| panic!("invalid fixture URL"));
    let pool = MySqlPoolOptions::new()
        .max_connections(1)
        .connect_with(options.database(DB))
        .await
        .unwrap_or_else(|_| panic!("fixture connection failed"));
    let database: String = sqlx::query_scalar("SELECT DATABASE()")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(database, DB);
    pool
}

pub(super) fn column<'a>(name: &'a str, column_type: &'a str) -> GrantColumn<'a> {
    GrantColumn { name, column_type }
}

fn body(execution: Execution) -> String {
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert_eq!(execution.rows, 1);
    String::from_utf8(execution.output.unwrap().chunks.concat()).unwrap()
}

impl Fixture {
    pub(super) async fn open() -> Self {
        let reader = pool(READER).await;
        let version: String = sqlx::query_scalar("SELECT VERSION()")
            .fetch_one(&reader)
            .await
            .unwrap();
        let server = if version.starts_with("11.") && version.contains("MariaDB") {
            Server::MariaDb11
        } else if version.starts_with("8.") && !version.contains("MariaDB") {
            Server::Mysql8
        } else {
            panic!("unsupported projection fixture server")
        };
        Self {
            reader,
            server,
            writer: pool("MIJHAR_TEST_DDL_URL").await,
            sources: Sources::new(),
            limiter: QueryLimiter::new(1),
            project: ProjectSource {
                id: 1,
                kind: SourceKind::MySql,
                connection: Connection::EnvUrl(READER.into()),
                db_name: DB.into(),
                max_connections: 1,
                query_timeout: Duration::from_secs(10),
                limits: Limits {
                    max_rows: 10,
                    max_bytes: 4096,
                },
            },
        }
    }

    pub(super) fn int_type(&self) -> &'static str {
        match self.server {
            Server::Mysql8 => "int",
            Server::MariaDb11 => "int(11)",
        }
    }

    pub(super) async fn ddl(&mut self, sql: &'static str) {
        self.writer.execute(sql).await.unwrap();
    }

    pub(super) async fn column_type(&self, table: &str, name: &str) -> String {
        sqlx::query_scalar(
            "SELECT COLUMN_TYPE FROM information_schema.COLUMNS \
            WHERE TABLE_SCHEMA = DATABASE() AND BINARY TABLE_NAME = ? AND BINARY COLUMN_NAME = ?",
        )
        .bind(table)
        .bind(name)
        .fetch_one(&self.reader)
        .await
        .unwrap()
    }

    pub(super) async fn catalog(&self) -> Arc<Catalog> {
        explorer::schema(&self.sources, &self.limiter, &self.project)
            .await
            .unwrap()
    }

    pub(super) async fn invalidate(&self) {
        self.sources.invalidate(self.project.id).await;
    }

    async fn schema(&self, grant: &GrantTable<'_>) -> Catalog {
        self.selection(std::slice::from_ref(grant)).await
    }

    pub(super) async fn selection(&self, grants: &[GrantTable<'_>]) -> Catalog {
        let slot = self.limiter.acquire().await.unwrap();
        selected::schema(&self.sources, &slot, &self.project, grants)
            .await
            .unwrap()
    }

    pub(super) async fn csv(
        &self,
        grant: &GrantTable<'_>,
        max_rows: u64,
        max_bytes: usize,
    ) -> Execution {
        let project = ProjectSource {
            limits: Limits {
                max_rows,
                max_bytes,
            },
            ..self.project.clone()
        };
        let query = TableQuery {
            table: grant.name,
            sort: Some(explorer::Sort {
                column: "amount",
                direction: explorer::SortDirection::Asc,
            }),
            search: None,
            filter: None,
        };
        let slot = self.limiter.acquire().await.unwrap();
        selected::export(&self.sources, &slot, &project, grant, &query).await
    }

    pub(super) async fn table(&self, grant: &GrantTable<'_>) -> Table {
        let mut catalog = self.schema(grant).await;
        assert_eq!(catalog.tables.len(), 1);
        let table = catalog.tables.pop().unwrap();
        assert_eq!(table.name, grant.name);
        assert!(!table.view && table.relations.is_empty() && table.approx_rows.is_none());
        assert_eq!(table.columns.len(), grant.columns.len());
        table
    }

    async fn read(&self, grant: &GrantTable<'_>, page: Option<u64>) -> Execution {
        let slot = self.limiter.acquire().await.unwrap();
        let query = TableQuery {
            table: grant.name,
            sort: None,
            filter: None,
            search: None,
        };
        if let Some(number) = page {
            let request = PageRequest { number, size: 1 };
            let result =
                selected::browse(&self.sources, &slot, &self.project, grant, &query, request).await;
            assert!(!result.has_next);
            result.execution
        } else {
            selected::export(&self.sources, &slot, &self.project, grant, &query).await
        }
    }

    pub(super) async fn warm(&self, grant: &GrantTable<'_>) -> Arc<Catalog> {
        let cached = self.catalog().await;
        assert!(!cached.table(grant.name).unwrap().view);
        self.table(grant).await;
        for page in [Some(1), None] {
            assert!(!body(self.read(grant, page).await).is_empty());
        }
        let empty = self.read(grant, Some(2)).await;
        assert_eq!(empty.status, Status::Ok);
        assert_eq!(empty.rows, 0);
        cached
    }

    pub(super) async fn denied(&self, grant: &GrantTable<'_>) {
        // Fetch before refreshing the selected schema so it cannot repair stale state.
        for page in [Some(1), Some(2), None] {
            let result = self.read(grant, page).await;
            assert!(
                matches!(result.error, Some(EngineError::ExplorerUnknownTable)),
                "{} {page:?}: {:?}",
                grant.name,
                result.error
            );
            assert!(result.output.is_none());
            assert_eq!(result.rows, 0);
        }
        assert!(self.schema(grant).await.tables.is_empty());
    }

    pub(super) async fn visible(
        &self,
        grant: &GrantTable<'_>,
        names: &[&str],
        row: Value,
        csv: &str,
    ) {
        let table = self.table(grant).await;
        assert!(
            table
                .columns
                .iter()
                .map(|c| c.name.as_str())
                .eq(names.iter().copied())
        );
        let page: Value = serde_json::from_str(&body(self.read(grant, Some(1)).await)).unwrap();
        assert_eq!(
            page,
            json!({"columns":names,"rows":[row],"truncated":false})
        );
        assert_eq!(
            body(self.read(grant, None).await),
            format!("\u{feff}{csv}\r\n")
        );
    }
}
