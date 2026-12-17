use super::*;
use bi_store::repos::projects::origin::suspend;

#[tokio::test]
async fn planned_rotation_blocks_both_scopes_even_with_identical_column_metadata() {
    for replacement in [
        VALUE.replace("first", "second"),
        VALUE.replace("generated", "rotated"),
    ] {
        let (dir, pool) = fixture(1).await;
        readers(&pool).await;
        let original = selected(&pool).await.unwrap();
        assert!(full(&pool).await);
        let previous: Vec<u8> =
            sqlx::query_scalar("SELECT tag FROM field_origins WHERE project_id=1")
                .fetch_one(&pool)
                .await
                .unwrap();
        let write = sqlx::query_scalar("SELECT write_revision FROM field_state")
            .fetch_one(&pool)
            .await
            .unwrap();
        let (_, generation, revision) = state(&pool, 1).await;
        suspend(&pool, 1, write, generation).await.unwrap();
        assert_eq!(state(&pool, 1).await, (true, 8, revision + 1));
        assert!(!full(&pool).await);
        assert!(selected(&pool).await.is_none());
        let changed = OriginInput {
            project_id: 1,
            source_revision: generation,
            kind: "mysql",
            db_name: "test",
            env_url_key: "SOURCE_1",
            value: &replacement,
        };
        assert!(!key().verify_origin(&changed, &previous));
        pool.close().await;

        let path = dir.path().join("boot.db");
        check_paused(&path, &replacement, revision).await;
        let pool = bi_store::db::open(&path).await.unwrap();
        review_replacement(&pool, &replacement).await;
        let ready = crate::checked_pool(pool, &key(), |_| Some(replacement.clone()))
            .await
            .unwrap();
        assert_eq!(state(&ready, 1).await, (false, 8, revision + 2));
        let renewed = selected(&ready).await.unwrap();
        assert_eq!(renewed.tables, original.tables);
        assert_eq!(renewed.source_revision, 8);
        assert!(full(&ready).await);

        // Rolling back the URL after approval must not restore the old generation.
        reconcile(&ready, &key(), |_| Some(VALUE.into()))
            .await
            .unwrap();
        assert_eq!(state(&ready, 1).await, (true, 9, revision + 3));
        assert!(!full(&ready).await);
        assert!(selected(&ready).await.is_none());
    }
}

async fn review_replacement(pool: &SqlitePool, value: &str) {
    let input = OriginInput {
        project_id: 1,
        source_revision: 8,
        kind: "mysql",
        db_name: "test",
        env_url_key: "SOURCE_1",
        value,
    };
    let tag = key().origin_tag(&input).unwrap();
    let mut tx = pool.begin().await.unwrap();
    assert!(matches!(
        record_origin_in(&mut tx, 1, 7, &tag).await,
        Err(StoreError::Conflict)
    ));
    tx.rollback().await.unwrap();

    // Model an explicit confirmation with the same reviewed names and types.
    let mut tx = pool.begin().await.unwrap();
    tx.execute("UPDATE field_sources SET suspended=0 WHERE project_id=1 AND source_revision=8")
        .await
        .unwrap();
    record_origin_in(&mut tx, 1, 8, &tag).await.unwrap();
    tx.commit().await.unwrap();
}

async fn check_paused(path: &std::path::Path, replacement: &str, revision: i64) {
    for value in [replacement, VALUE] {
        let pool = bi_store::db::open(path).await.unwrap();
        let pool = crate::checked_pool(pool, &key(), |name| {
            assert_eq!(name, "SOURCE_1");
            Some(value.to_owned())
        })
        .await
        .unwrap();
        assert_eq!(state(&pool, 1).await, (true, 8, revision + 1));
        assert!(!full(&pool).await);
        assert!(selected(&pool).await.is_none());
        let proofs: i64 = sqlx::query_scalar("SELECT count(*) FROM field_origins")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(proofs, 0);
        pool.close().await;
    }
}
