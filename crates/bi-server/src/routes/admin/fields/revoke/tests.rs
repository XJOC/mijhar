use sqlx::{Executor, SqlitePool};

use super::super::model::TableInput;
use super::*;

const SETUP: &str = r#"
INSERT INTO projects(id,name,slug,db_name,env_url_key,is_active)
 VALUES(1,'Offline','offline','offline','UNAVAILABLE',0),(2,'Legacy','legacy','legacy','UNAVAILABLE2',0);
INSERT INTO roles(id,name) VALUES(10,'Reader'),(11,'Writer');
INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(10,1,1),(11,1,0),(10,2,0);
INSERT INTO field_sources VALUES(1,7,0);
INSERT INTO field_origins VALUES(1,zeroblob(28));
INSERT INTO role_field_scopes VALUES
 (10,1,'selected','[{"name":"orders","columns":[{"name":"total","column_type":"decimal(8,2)"},{"name":"city","column_type":"varchar(32)"}]}]'),
 (11,1,'all',NULL);
INSERT INTO users(id,email) VALUES(1,'writer@example.test');
INSERT INTO user_roles VALUES(1,11);
UPDATE roles SET assistant_policy='{"project_id":1}' WHERE id=11;
INSERT INTO sessions(id,user_id,expires_at,assistant_hash,assistant_scope,assistant_review,assistant_until)
 VALUES('session',1,'2099-01-01','hash','{"role_id":11}','review',4000000000);
"#;

async fn setup() -> (tempfile::TempDir, SqlitePool, i64) {
    let dir = tempfile::tempdir().unwrap();
    let pool = bi_store::db::open(&dir.path().join("fields.sqlite"))
        .await
        .unwrap();
    pool.execute(SETUP).await.unwrap();
    let revision = sqlx::query_scalar("SELECT revision FROM field_state")
        .fetch_one(&pool)
        .await
        .unwrap();
    (dir, pool, revision)
}

fn columns(revision: i64, names: &[&str]) -> Revoke {
    Revoke {
        revision,
        role_id: 10,
        remove: Remove::Tables(vec![TableInput {
            name: "orders".into(),
            columns: names.iter().map(|s| s.to_string()).collect(),
        }]),
    }
}

#[tokio::test]
async fn offline_suspension_then_subtraction_preserves_types_and_protection() {
    let (_dir, pool, revision) = setup().await;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    let paused = suspend(&mut tx, 1, &Suspend { revision }).await.unwrap();
    assert!(paused > revision);
    assert!(matches!(
        revoke(&mut tx, 1, &columns(revision, &["city"])).await,
        Err(AppError::Conflict)
    ));
    let next = revoke(&mut tx, 1, &columns(paused, &["city"]))
        .await
        .unwrap();
    assert!(next > paused);
    let row: (String, i64) = sqlx::query_as(
        "SELECT selection_json,builder_only FROM role_field_scopes
         JOIN role_projects USING(role_id,project_id) WHERE role_id=10",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    assert_eq!(
        row.0,
        r#"[{"name":"orders","columns":[{"name":"total","column_type":"decimal(8,2)"}]}]"#
    );
    assert_eq!(row.1, 1);
    let end = revoke(&mut tx, 1, &columns(next, &["total"]))
        .await
        .unwrap();
    assert!(end > next);
    let state: (i64, i64, i64, i64, i64) = sqlx::query_as(
        "SELECT suspended,source_revision,(SELECT count(*) FROM field_origins),
         (SELECT count(*) FROM role_projects WHERE role_id=10 AND project_id=1),
         (SELECT count(assistant_hash) FROM sessions) FROM field_sources",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    assert_eq!(state, (1, 8, 0, 0, 0));
}

#[tokio::test]
async fn rejects_non_deletions_legacy_and_stale_writes() {
    let (_dir, pool, revision) = setup().await;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    for names in [&[][..], &["City"], &["city", "missing"], &["city", "city"]] {
        assert!(revoke(&mut tx, 1, &columns(revision, names)).await.is_err());
    }
    let mut input = columns(revision, &["city"]);
    input.role_id = 11;
    assert!(revoke(&mut tx, 1, &input).await.is_err());
    input.role_id = 10;
    input.remove = Remove::All;
    assert!(revoke(&mut tx, 2, &input).await.is_err());
    assert!(suspend(&mut tx, 2, &Suspend { revision }).await.is_err());
    assert!(revoke(&mut tx, 1, &input).await.unwrap() > revision);
    assert!(matches!(
        suspend(&mut tx, 1, &Suspend { revision }).await,
        Err(AppError::Conflict)
    ));
}

#[tokio::test]
async fn restoring_sql_level_cannot_restore_the_link_or_review() {
    let (_dir, pool, revision) = setup().await;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    let input = Revoke {
        revision,
        role_id: 11,
        remove: Remove::All,
    };
    let next = revoke(&mut tx, 1, &input).await.unwrap();
    assert!(next > revision);
    tx.execute(
        "INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(11,1,0);
        INSERT INTO role_field_scopes VALUES(11,1,'all',NULL)",
    )
    .await
    .unwrap();
    let cleared: bool = sqlx::query_scalar(
        "SELECT assistant_policy IS NULL AND assistant_hash IS NULL
        AND assistant_scope IS NULL AND assistant_review IS NULL
        FROM roles CROSS JOIN sessions WHERE roles.id=11",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    assert!(cleared);
    assert!(revoke(&mut tx, 1, &input).await.is_err());
}

#[tokio::test]
async fn skipped_session_cleanup_rolls_back_both_operations() {
    let (_dir, pool, revision) = setup().await;
    pool.execute("CREATE TRIGGER skip BEFORE UPDATE ON sessions BEGIN SELECT RAISE(IGNORE); END")
        .await
        .unwrap();
    for pause in [false, true] {
        let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
        let result = if pause {
            suspend(&mut tx, 1, &Suspend { revision }).await
        } else {
            revoke(
                &mut tx,
                1,
                &Revoke {
                    revision,
                    role_id: 11,
                    remove: Remove::All,
                },
            )
            .await
        };
        assert!(result.is_err());
        tx.rollback().await.unwrap();
        let actual: (i64, i64, i64, i64, i64) = sqlx::query_as(
            "SELECT revision,suspended,source_revision,
            (SELECT count(*) FROM role_field_scopes),(SELECT count(assistant_hash) FROM sessions)
            FROM field_state CROSS JOIN field_sources",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(actual, (revision, 0, 7, 2, 1));
    }
}

#[tokio::test]
async fn missing_scope_still_allows_whole_revocation_and_advances_revision() {
    let (_dir, pool, _) = setup().await;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    tx.execute("DELETE FROM role_field_scopes WHERE role_id=10")
        .await
        .unwrap();
    let revision = sqlx::query_scalar("SELECT revision FROM field_state")
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    let input = Revoke {
        revision,
        role_id: 10,
        remove: Remove::All,
    };
    assert!(revoke(&mut tx, 1, &input).await.unwrap() > revision);
}

#[tokio::test]
async fn malformed_selection_cannot_be_repaired_by_subtraction() {
    let (_dir, pool, _) = setup().await;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    tx.execute(r#"UPDATE role_field_scopes SET selection_json='[["orders",[
        {"name":"city","column_type":"text"},{"name":"total","column_type":"int"}]]]' WHERE role_id=10"#).await.unwrap();
    let revision = sqlx::query_scalar("SELECT revision FROM field_state")
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert!(
        revoke(&mut tx, 1, &columns(revision, &["city"]))
            .await
            .is_err()
    );
    let input = Revoke {
        revision,
        role_id: 10,
        remove: Remove::All,
    };
    assert!(revoke(&mut tx, 1, &input).await.unwrap() > revision);
}
