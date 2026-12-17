use super::*;
use crate::explorer::selected::GrantColumn;
use crate::limits::Limits;
use crate::mysql::session;
use crate::source::{Connection as SourceConnection, SourceKind};
use sqlx::mysql::{MySqlConnection, MySqlDatabaseError};
use sqlx::{Connection, Executor};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::Barrier;
use tokio::time::timeout;

const DB: &str = "projection_race";
const TABLE: &str = "locked_data";
const WAIT: Duration = Duration::from_secs(10);
const COLUMNS: &[GrantColumn<'static>] = &[GrantColumn {
    name: "city",
    column_type: "varchar(80)",
}];
const GRANT: GrantTable<'static> = GrantTable {
    name: TABLE,
    columns: COLUMNS,
};
const QUERY: TableQuery<'static> = TableQuery {
    table: TABLE,
    sort: None,
    search: None,
    filter: None,
};

tokio::task_local! {
    static GATE: Arc<Gate>;
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Stage {
    Inspected,
    Pinned,
    Consumed,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Outcome {
    Read,
    Truncate,
    Cancel,
    Expire,
    Drift,
    Moved,
}

struct Gate {
    stage: Stage,
    reached: Barrier,
    resume: Barrier,
    id: std::sync::OnceLock<u64>,
}

async fn connection_id(conn: &mut MySqlConnection) -> u64 {
    sqlx::query_scalar("SELECT CAST(CONNECTION_ID() AS UNSIGNED)")
        .fetch_one(conn)
        .await
        .unwrap()
}

pub(super) async fn checkpoint(conn: &mut MySqlConnection, stage: Stage) {
    let Ok(gate) = GATE.try_with(Arc::clone) else {
        return;
    };
    let id = connection_id(conn).await;
    assert_eq!(*gate.id.get_or_init(|| id), id);
    if gate.stage == Stage::Inspected && stage == Stage::Pinned {
        panic!("changed projection passed verification");
    }
    if gate.stage == stage {
        gate.reached.wait().await;
        gate.resume.wait().await;
    }
}

fn project(slots: u32) -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: SourceConnection::EnvUrl("MIJHAR_TEST_URL".into()),
        db_name: DB.into(),
        max_connections: slots,
        limits: Limits {
            max_rows: 10,
            max_bytes: 4096,
        },
        query_timeout: WAIT,
    }
}

async fn blocked(writer: &mut MySqlConnection, ddl: &'static str) {
    let error = writer.execute(ddl).await.unwrap_err();
    let db = error
        .as_database_error()
        .unwrap()
        .downcast_ref::<MySqlDatabaseError>();
    assert_eq!(db.number(), 1205);
}

async fn attempt_ddl(writer: &mut MySqlConnection, ddl: &'static str, outcome: Outcome) {
    match outcome {
        Outcome::Moved => {
            writer
                .execute("ALTER TABLE locked_data RENAME COLUMN city TO old_city")
                .await
                .unwrap();
            writer.execute(ddl).await.unwrap();
            let moved: String = sqlx::query_scalar("SELECT city FROM locked_data LIMIT 1")
                .fetch_one(&mut *writer)
                .await
                .unwrap();
            assert_eq!(moved, "HIDDEN_PHONE_71");
        }
        Outcome::Drift => {
            writer.execute(ddl).await.unwrap();
        }
        _ => blocked(writer, ddl).await,
    }
}

async fn drive_read(
    pool: &MySqlPool,
    source: &ProjectSource,
    gate: &Arc<Gate>,
    writer: &mut MySqlConnection,
    ddl: &'static str,
    outcome: Outcome,
) {
    let budget = if outcome == Outcome::Expire {
        Duration::from_secs(3)
    } else {
        WAIT
    };
    let read = GATE.scope(
        Arc::clone(gate),
        fetch(pool, source, &GRANT, &QUERY, None, Instant::now() + budget),
    );
    tokio::pin!(read);
    tokio::select! {
        _ = gate.reached.wait() => {}
        _ = &mut read => panic!("read finished before checkpoint"),
    }
    attempt_ddl(writer, ddl, outcome).await;
    match outcome {
        Outcome::Cancel => {}
        Outcome::Expire => assert!(matches!(read.await, Err(EngineError::QueryTimeout))),
        Outcome::Read | Outcome::Truncate | Outcome::Drift | Outcome::Moved => {
            let (result, _) = tokio::join!(read, gate.resume.wait());
            if matches!(outcome, Outcome::Drift | Outcome::Moved) {
                assert!(matches!(result, Err(EngineError::ExplorerUnknownTable)));
            } else {
                let output = result.unwrap().output;
                assert_eq!(output.truncated, outcome == Outcome::Truncate);
                assert_eq!(output.rows, if output.truncated { 1 } else { 2 });
                assert!(
                    String::from_utf8(output.chunks.concat())
                        .unwrap()
                        .contains("allowed")
                );
            }
        }
    }
}

async fn race(
    writer: &mut MySqlConnection,
    slots: u32,
    ddl: &'static str,
    stage: Stage,
    outcome: Outcome,
) {
    let options = session::connect_options(&std::env::var("MIJHAR_TEST_URL").unwrap()).unwrap();
    let pool = session::pool(options.database(DB), slots, WAIT);
    let mut source = project(slots);
    if outcome == Outcome::Truncate {
        source.limits.max_rows = 1;
        let absent = GrantTable {
            name: "missing_locked_data",
            ..GRANT
        };
        let catalog = schema(&pool, &source, &[absent, GRANT], Instant::now() + WAIT)
            .await
            .unwrap();
        assert_eq!(catalog.tables.len(), 1);
        assert_eq!(catalog.tables[0].name, TABLE);
    }
    let gate = Arc::new(Gate {
        stage,
        reached: Barrier::new(2),
        resume: Barrier::new(2),
        id: Default::default(),
    });
    drive_read(&pool, &source, &gate, writer, ddl, outcome).await;
    if outcome == Outcome::Moved {
        // A new request has no pre-rename sample. Remove the replacement
        // before checking that the next reader rejects a missing column.
        writer
            .execute("ALTER TABLE locked_data DROP COLUMN city")
            .await
            .unwrap();
    } else if outcome != Outcome::Drift {
        writer
            .execute("SET SESSION lock_wait_timeout = 5")
            .await
            .unwrap();
        writer.execute(ddl).await.unwrap();
    }
    let mut next = pool.acquire().await.unwrap();
    assert_ne!(connection_id(&mut next).await, *gate.id.get().unwrap());
    drop(next);
    assert!(matches!(
        fetch(&pool, &source, &GRANT, &QUERY, None, Instant::now() + WAIT).await,
        Err(EngineError::ExplorerUnknownTable | EngineError::ExplorerUnknownColumn)
    ));
}

#[tokio::test]
async fn ddl_waits_for_read_or_cancellation_then_changes_the_table() {
    let options = session::connect_options(&std::env::var("MIJHAR_TEST_DDL_URL").unwrap()).unwrap();
    let mut writer = MySqlConnection::connect_with(&options.database(DB))
        .await
        .unwrap();
    for slots in [1, 2] {
        let alter = "ALTER TABLE locked_data MODIFY city VARCHAR(81)";
        for (ddl, stage, outcome) in [
            (alter, Stage::Inspected, Outcome::Drift),
            (
                "ALTER TABLE locked_data RENAME COLUMN phone TO city",
                Stage::Inspected,
                Outcome::Moved,
            ),
            (alter, Stage::Pinned, Outcome::Read),
            (alter, Stage::Pinned, Outcome::Truncate),
            (alter, Stage::Consumed, Outcome::Read),
            (
                "RENAME TABLE locked_data TO locked_data_old",
                Stage::Pinned,
                Outcome::Cancel,
            ),
            ("DROP TABLE locked_data", Stage::Pinned, Outcome::Expire),
        ] {
            writer
                .execute("SET SESSION lock_wait_timeout = 1")
                .await
                .unwrap();
            writer
                .execute(
                    "CREATE TABLE locked_data (city VARCHAR(80), phone VARCHAR(80)) ENGINE=InnoDB",
                )
                .await
                .unwrap();
            writer
                .execute("INSERT INTO locked_data VALUES ('allowed', 'HIDDEN_PHONE_71'), ('allowed', 'HIDDEN_PHONE_71')")
                .await
                .unwrap();
            timeout(WAIT, race(&mut writer, slots, ddl, stage, outcome))
                .await
                .unwrap();
            writer
                .execute("DROP TABLE IF EXISTS locked_data, locked_data_old")
                .await
                .unwrap();
        }
    }
}
