use super::*;
use crate::state::AppState;
use crate::test_support::{call, config, fixtures, signed_in};
use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::{public_links, sessions};
use serde_json::json;

#[tokio::test]
async fn restore_replays_revocations_and_invalidates_old_handles_before_serving() {
    let (dir, pool) = fixture(1).await;
    readers(&pool).await;
    let folder = fixtures::folder(&pool, "Generated", 0).await;
    let board = fixtures::dashboard(&pool, folder.id, "Public").await;
    let hash = "ab".repeat(32);
    public_links::create(&pool, board.id, &hash, &Default::default(), 11)
        .await
        .unwrap()
        .unwrap();
    pool.execute(
        "INSERT INTO sessions(id,user_id,expires_at) VALUES
         ('old-reader',10,'2099-01-01 00:00:00'),('old-full',11,'2099-01-01 00:00:00')",
    )
    .await
    .unwrap();
    let backup = dir.path().join("snapshot.db");
    bi_store::db::backup(&dir.path().join("boot.db"), backup.to_str().unwrap())
        .await
        .unwrap();
    revoke(&dir, &pool, &hash).await;
    pool.close().await;

    let restored = dir.path().join("restored.db");
    std::fs::copy(backup, &restored).unwrap();
    let isolated = bi_store::db::open(&restored).await.unwrap();
    assert!(selected(&isolated).await.is_some());
    assert!(full(&isolated).await);
    old_handles(&isolated, &hash, true).await;
    revoke(&dir, &isolated, &hash).await;
    isolated.close().await;

    let pool = bi_store::db::open(&restored).await.unwrap();
    let ready = crate::checked_pool(pool, &key(), |_| Some(VALUE.into()))
        .await
        .unwrap();
    old_handles(&ready, &hash, false).await;
    assert!(selected(&ready).await.is_none());
    assert!(!full(&ready).await);
    assert!(!state(&ready, 1).await.0);
    ready.close().await;
}

async fn old_handles(pool: &SqlitePool, hash: &str, active: bool) {
    for id in ["old-reader", "old-full"] {
        assert_eq!(
            sessions::find_active(pool, id).await.unwrap().is_some(),
            active
        );
    }
    assert_eq!(
        public_links::find_by_hash(pool, hash)
            .await
            .unwrap()
            .is_some(),
        active
    );
}

async fn revoke(dir: &tempfile::TempDir, pool: &SqlitePool, hash: &str) {
    for id in ["old-reader", "old-full"] {
        sessions::delete(pool, id).await.unwrap();
    }
    let link = public_links::find_by_hash(pool, hash)
        .await
        .unwrap()
        .unwrap();
    public_links::delete(pool, link.id).await.unwrap();
    old_handles(pool, hash, false).await;

    // Use a fresh recovery administrator and the real write path without a listener.
    let (_, cookie) = signed_in(pool, "restore@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let mut cfg = config(dir).unwrap();
    cfg.secret_key = Some(key());
    let app = AppState::new(pool.clone(), cfg);
    for role in [10, 11] {
        let revision = state(pool, 1).await.2;
        let response = call(
            &app,
            Method::POST,
            "/api/v1/admin/projects/1/fields/revoke",
            &cookie,
            Some(json!({"revision":revision, "role_id":role, "remove":"all"})),
        )
        .await
        .unwrap();
        assert_eq!(response.status, StatusCode::OK);
        assert!(response.body["revision"].as_i64().unwrap() > revision);
    }
    pool.execute("DELETE FROM sessions").await.unwrap();
    assert!(selected(pool).await.is_none());
    assert!(!full(pool).await);
    let grants: i64 = sqlx::query_scalar("SELECT count(*) FROM role_projects WHERE project_id=1")
        .fetch_one(pool)
        .await
        .unwrap();
    assert_eq!(grants, 0);
}
