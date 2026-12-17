use super::*;
use serde_json::{Value, json};
use sqlx::{Executor, Sqlite, Transaction};

async fn fixture() -> (tempfile::TempDir, Transaction<'static, Sqlite>) {
    let dir = tempfile::tempdir().unwrap();
    let pool = bi_store::db::open(&dir.path().join("snapshot.db"))
        .await
        .unwrap();
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    tx.execute(
        "INSERT INTO projects(id,name,slug,db_name,env_url_key)
         VALUES(1,'Fixture','fixture','private_db','PRIVATE_KEY');
         INSERT INTO roles(id,name) VALUES(100,'Readers'),(101,'Empty'),(102,'Editors');
         INSERT INTO users(id,email,is_active) VALUES
            (1,'a@example.test',1),(2,'b@example.test',0),(3,'c@example.test',1);
         INSERT INTO user_roles VALUES(1,100),(2,100),(3,101);
         INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(100,1,1),(102,1,0);
         UPDATE field_state SET lock_revision=7 WHERE id=1;",
    )
    .await
    .unwrap();
    (dir, tx)
}

fn response(snapshot: &Snapshot, role: Option<i64>) -> Value {
    serde_json::to_value(body(snapshot, role).unwrap()).unwrap()
}

#[tokio::test]
async fn legacy_includes_active_counts_and_ungranted_roles_only_outside_admin() {
    let (_dir, mut tx) = fixture().await;
    let snapshot = load(&mut tx, 1).await.unwrap();
    assert!(snapshot.state == State::Legacy);
    assert_eq!(snapshot.source_revision, 0);
    assert_eq!(snapshot.write_revision, snapshot.revision + 7);
    let result = response(&snapshot, None);
    let roles = result["roles"].as_array().unwrap();
    let admin: i64 = sqlx::query_scalar("SELECT id FROM roles WHERE is_admin=1")
        .fetch_one(&mut *tx)
        .await
        .unwrap();
    assert!(roles.iter().all(|r| r["id"] != admin));
    assert!(body(&snapshot, Some(admin)).is_err());
    let role = |id: i64| roles.iter().find(|r| r["id"] == id).unwrap();
    assert_eq!(role(100)["users"], 1);
    assert_eq!(role(100)["mode"], "all");
    assert_eq!(role(100)["builder_only"], true);
    assert_eq!(role(101)["users"], 1);
    assert_eq!(role(101)["mode"], "none");
    assert!(role(101)["builder_only"].is_null());
    assert_eq!(role(102)["users"], 0);
    assert_eq!(role(102)["builder_only"], false);
}

#[tokio::test]
async fn suspended_offline_settings_expose_only_requested_names() {
    let (_dir, mut tx) = fixture().await;
    tx.execute(r#"UPDATE projects SET is_active=0;
        INSERT INTO field_sources VALUES(1,5,1);
        INSERT INTO role_field_scopes VALUES
          (100,1,'selected','[{"name":"orders","columns":[{"name":"city","column_type":"varchar(42)"}]}]'),
          (102,1,'all',NULL);"#).await.unwrap();
    let snapshot = load(&mut tx, 1).await.unwrap();
    assert_eq!(snapshot.source_revision, 5);
    for role in [None, Some(101), Some(100)] {
        let result = response(&snapshot, role);
        assert_eq!(result["state"], "suspended");
        assert_eq!(result["revision"], snapshot.revision);
        assert_eq!(result.as_object().unwrap().len(), 3);
        let encoded = result.to_string();
        for hidden in ["PRIVATE_KEY", "private_db", "varchar", "example.test"] {
            assert!(!encoded.contains(hidden));
        }
        let reader = result["roles"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["id"] == 100)
            .unwrap();
        assert_eq!(reader["mode"], "selected");
        if role == Some(100) {
            assert_eq!(
                reader["tables"],
                json!([{"name":"orders","columns":["city"]}])
            );
        } else {
            assert!(!encoded.contains("orders"));
        }
    }
}

#[tokio::test]
async fn rejects_missing_scope_positional_table_and_duplicate_column() {
    let (_dir, mut tx) = fixture().await;
    tx.execute(
        "INSERT INTO field_sources VALUES(1,1,0);
        INSERT INTO role_field_scopes VALUES(102,1,'all',NULL);",
    )
    .await
    .unwrap();
    assert!(load(&mut tx, 1).await.is_err());
    for invalid in [
        r#"[["orders",[{"name":"id","column_type":"int"}]]]"#,
        r#"[{"name":"orders","columns":[{"name":"id","column_type":"int"},{"name":"id","column_type":"int"}]}]"#,
    ] {
        sqlx::query("INSERT OR REPLACE INTO role_field_scopes VALUES(100,1,'selected',?)")
            .bind(invalid)
            .execute(&mut *tx)
            .await
            .unwrap();
        assert!(load(&mut tx, 1).await.is_err());
    }
    tx.execute("DELETE FROM role_projects WHERE role_id=100")
        .await
        .unwrap();
    let snapshot = load(&mut tx, 1).await.unwrap();
    assert!(snapshot.state == State::Protected);
    assert!(
        snapshot
            .roles
            .iter()
            .find(|r| r.id == 100)
            .unwrap()
            .grant
            .mode
            == Mode::None
    );
}

#[tokio::test]
async fn rejects_excess_roles_instead_of_truncating() {
    let (_dir, mut tx) = fixture().await;
    tx.execute(
        "WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<500)
        INSERT INTO roles(name) SELECT 'extra-' || i FROM n",
    )
    .await
    .unwrap();
    assert!(load(&mut tx, 1).await.is_err());
}
