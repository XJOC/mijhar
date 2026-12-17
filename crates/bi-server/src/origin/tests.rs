use super::*;
use bi_store::repos::projects::origin::record_origin_in;
use sqlx::Executor;

const VALUE: &str = "mysql://reader:generated@first.invalid/test?option=a";

fn key() -> SecretKey {
    SecretKey::from_hex(&"ab".repeat(32)).unwrap()
}

async fn fixture(count: i64) -> (tempfile::TempDir, SqlitePool) {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../target/qa-tmp");
    std::fs::create_dir_all(&root).unwrap();
    let dir = tempfile::tempdir_in(root).unwrap();
    let pool = bi_store::db::open(&dir.path().join("boot.db"))
        .await
        .unwrap();
    sqlx::query(
        "WITH RECURSIVE ids(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM ids WHERE i < ?)
         INSERT INTO projects(id,name,slug,env_url_key,db_name)
         SELECT i,'Generated','test-'||i,'SOURCE_'||i,'test' FROM ids",
    )
    .bind(count)
    .execute(&pool)
    .await
    .unwrap();
    pool.execute("INSERT INTO field_sources SELECT id,7,0 FROM projects")
        .await
        .unwrap();
    (dir, pool)
}

async fn approve(pool: &SqlitePool, id: i64) {
    let input = OriginInput {
        project_id: id,
        source_revision: 7,
        kind: "mysql",
        db_name: "test",
        env_url_key: &format!("SOURCE_{id}"),
        value: VALUE,
    };
    let tag = key().origin_tag(&input).unwrap();
    let mut tx = pool.begin().await.unwrap();
    record_origin_in(&mut tx, id, 7, &tag).await.unwrap();
    tx.commit().await.unwrap();
}

async fn state(pool: &SqlitePool, id: i64) -> (bool, i64, i64) {
    sqlx::query_as(
        "SELECT suspended,source_revision,revision FROM field_sources
        CROSS JOIN field_state WHERE project_id=?",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .unwrap()
}

#[tokio::test]
async fn restart_requires_the_same_value_and_never_resumes_a_suspension() {
    let (dir, pool) = fixture(4).await;
    for id in 1..=4 {
        approve(&pool, id).await;
    }
    reconcile(&pool, &key(), |_| Some(VALUE.into()))
        .await
        .unwrap();
    assert_eq!(state(&pool, 1).await, (false, 7, 0));
    pool.close().await;
    let path = dir.path().join("boot.db");
    let pool = bi_store::db::open(&path).await.unwrap();
    reconcile(&pool, &key(), |name| {
        Some(match name {
            "SOURCE_1" => VALUE.replace("generated", "rotated"),
            "SOURCE_2" => VALUE.replace("first", "second"),
            "SOURCE_3" => VALUE.replace("option=a", "option=b"),
            _ => VALUE.into(),
        })
    })
    .await
    .unwrap();
    for id in 1..=3 {
        assert_eq!(state(&pool, id).await, (true, 8, 3));
    }
    assert_eq!(state(&pool, 4).await, (false, 7, 3));
    pool.close().await;
    let pool = bi_store::db::open(&path).await.unwrap();
    reconcile(&pool, &key(), |name| {
        assert!(name == "SOURCE_4");
        Some(VALUE.into())
    })
    .await
    .unwrap();
    for id in 1..=3 {
        assert_eq!(state(&pool, id).await, (true, 8, 3));
    }
}

#[tokio::test]
async fn no_implicit_trust_even_for_inactive_sources_without_grants() {
    let (_dir, pool) = fixture(7).await;
    for id in 1..=6 {
        approve(&pool, id).await;
    }
    pool.execute("UPDATE projects SET is_active=0 WHERE id=7")
        .await
        .unwrap();
    pool.execute("UPDATE field_origins SET tag=zeroblob(28) WHERE project_id=5")
        .await
        .unwrap();
    pool.execute("UPDATE projects SET env_url_key='bad=name' WHERE id=6")
        .await
        .unwrap();
    pool.execute(
        "INSERT INTO projects(name,slug,env_url_key,db_name)
        VALUES ('Legacy','legacy','LEGACY','test')",
    )
    .await
    .unwrap();
    pool.execute(
        "INSERT INTO projects(name,slug,db_host,db_port,db_user,db_name)
        VALUES ('Local','local','example.invalid',3306,'reader','test')",
    )
    .await
    .unwrap();
    pool.execute("INSERT INTO field_sources VALUES (9,7,0)")
        .await
        .unwrap();
    reconcile(&pool, &key(), |name| match name {
        "SOURCE_1" => None,
        "SOURCE_2" => Some(String::new()),
        "SOURCE_3" => Some(" ".into()),
        "SOURCE_4" => Some("a".repeat(65537)),
        "SOURCE_5" | "SOURCE_7" => Some(VALUE.into()),
        _ => panic!("unexpected lookup"),
    })
    .await
    .unwrap();
    for id in 1..=7 {
        assert_eq!(state(&pool, id).await, (true, 8, 7));
    }
    assert_eq!(state(&pool, 9).await, (false, 7, 7));
}

#[tokio::test]
async fn failure_in_last_batch_blocks_startup_and_rolls_back_all_suspensions() {
    let (_dir, pool) = fixture(101).await;
    pool.execute(
        "CREATE TRIGGER reject_last BEFORE UPDATE ON field_sources
        WHEN OLD.project_id=101 BEGIN SELECT RAISE(ABORT,'generated failure'); END",
    )
    .await
    .unwrap();
    let result = crate::checked_pool(pool.clone(), &key(), |_| None).await;
    let Err(error) = result else {
        panic!("service received an unchecked pool")
    };
    assert!(std::error::Error::source(&error).is_none());
    assert_eq!(state(&pool, 1).await, (false, 7, 0));
    assert_eq!(state(&pool, 101).await, (false, 7, 0));
    pool.execute("DROP TRIGGER reject_last").await.unwrap();
    let ready = crate::checked_pool(pool, &key(), |_| None).await.unwrap();
    assert_eq!(state(&ready, 101).await, (true, 8, 101));
}

#[tokio::test]
async fn ambiguous_connection_blocks_boot_before_lookup() {
    let (_dir, pool) = fixture(1).await;
    let mut conn = pool.acquire().await.unwrap();
    conn.execute("PRAGMA ignore_check_constraints=ON")
        .await
        .unwrap();
    conn.execute("UPDATE projects SET db_user='ambiguous'")
        .await
        .unwrap();
    conn.execute("PRAGMA ignore_check_constraints=OFF")
        .await
        .unwrap();
    drop(conn);
    assert!(
        reconcile(&pool, &key(), |_| panic!("unexpected lookup"))
            .await
            .is_err()
    );
}

mod environment;
mod recovery;

async fn readers(pool: &SqlitePool) {
    pool.execute(
        r#"INSERT INTO roles(id,name) VALUES(10,'Selected'),(11,'Full');
           INSERT INTO users(id,email) VALUES(10,'selected@example.test'),(11,'full@example.test');
           INSERT INTO user_roles VALUES(10,10),(11,11);
           INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(10,1,1),(11,1,0);
           INSERT INTO role_field_scopes VALUES
             (10,1,'selected','[{"name":"orders","columns":[{"name":"city","column_type":"varchar(80)"}]}]'),
             (11,1,'all',NULL);"#,
    )
    .await
    .unwrap();
    approve(pool, 1).await;
}

async fn selected(pool: &SqlitePool) -> Option<bi_store::repos::permissions::selection::Selection> {
    bi_store::repos::permissions::selection::selected_in(&mut pool.acquire().await.unwrap(), 10, 1)
        .await
        .unwrap()
}

async fn full(pool: &SqlitePool) -> bool {
    !bi_store::repos::permissions::for_user(pool, 11)
        .await
        .unwrap()
        .databases
        .is_empty()
}
