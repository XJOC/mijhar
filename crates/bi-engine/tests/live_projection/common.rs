use std::time::Duration;

use bi_engine::explorer::TableQuery;
use bi_engine::explorer::selected::GrantColumn;
use bi_engine::limits::Limits;
use bi_engine::source::{Connection, ProjectSource, SourceKind};
use futures_util::TryStreamExt;
use sqlx::mysql::MySqlPoolOptions;

pub(super) const NAMES: [&str; 13] = [
    "id",
    "c_int",
    "c_ubig",
    "c_dec",
    "c_double",
    "c_bool",
    "c_varchar",
    "c_text",
    "c_date",
    "c_datetime",
    "c_ts",
    "c_json",
    "c_bit",
];

pub(super) const QUERY: TableQuery<'static> = TableQuery {
    table: "types",
    sort: None,
    search: None,
    filter: None,
};

pub(super) fn project() -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: Connection::EnvUrl("MIJHAR_TEST_URL".to_owned()),
        db_name: "mijhar_test".to_owned(),
        max_connections: 1,
        limits: Limits {
            max_rows: 5000,
            max_bytes: 1 << 20,
        },
        query_timeout: Duration::from_secs(10),
    }
}

pub(super) struct Metadata {
    pub(super) data_types: Vec<String>,
    column_types: Vec<String>,
}

impl Metadata {
    pub(super) fn grants(&self) -> Vec<GrantColumn<'_>> {
        NAMES
            .into_iter()
            .zip(&self.column_types)
            .rev()
            .map(|(name, column_type)| GrantColumn { name, column_type })
            .collect()
    }
}

pub(super) async fn metadata() -> Metadata {
    let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL required");
    let pool = MySqlPoolOptions::new()
        .max_connections(1)
        .connect(&url)
        .await
        .map_err(|_| ())
        .expect("test reader connection failed");
    // Display widths and the physical type behind JSON differ by server.
    let mut rows = sqlx::query_as::<_, (String, String, String, String, String)>(
        "SELECT TABLE_SCHEMA, TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_TYPE \
         FROM information_schema.COLUMNS \
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_SCHEMA = ? AND TABLE_NAME = ? \
         ORDER BY ORDINAL_POSITION LIMIT 14",
    )
    .bind("mijhar_test")
    .bind("types")
    .fetch(&pool);
    let mut fields = Metadata {
        data_types: Vec::with_capacity(NAMES.len()),
        column_types: Vec::with_capacity(NAMES.len()),
    };
    for expected in NAMES {
        let (database, table, name, data_type, column_type) = rows
            .try_next()
            .await
            .unwrap()
            .expect("missing fixture column");
        assert_eq!(database, "mijhar_test");
        assert_eq!(table, "types");
        assert_eq!(name, expected);
        assert!(!column_type.is_empty());
        fields.data_types.push(data_type);
        fields.column_types.push(column_type);
    }
    assert!(rows.try_next().await.unwrap().is_none());
    drop(rows);
    pool.close().await;
    fields
}
