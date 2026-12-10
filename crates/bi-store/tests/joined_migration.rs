//! `019_joined_by_sign_in.sql` on a database the schema before it wrote,
//! upgraded through `db::open` as the server does: everyone already there is
//! marked as added by hand, and the keys still hold.

mod common;

use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection};

static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

const BEFORE: i64 = 16;

const ROWS: &str = "
INSERT INTO users (id, email, name) VALUES (1, 'admin@x.com', 'A'), (2, 'v@x.com', 'V');
INSERT INTO user_roles (user_id, role_id)
    VALUES (1, (SELECT id FROM roles WHERE is_admin = 1)),
           (2, (SELECT id FROM roles WHERE name = 'مشاهد'));
";

#[tokio::test]
async fn everyone_already_there_was_added_by_hand_and_the_view_reads_it() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");
    let mut conn = SqliteConnectOptions::new()
        .filename(&path)
        .create_if_missing(true)
        .foreign_keys(true)
        .connect()
        .await
        .unwrap();
    MIGRATOR.run_to(BEFORE, &mut conn).await.unwrap();
    sqlx::raw_sql(ROWS).execute(&mut conn).await.unwrap();
    conn.close().await.unwrap();

    let pool = bi_store::db::open(&path).await.unwrap();
    let flags: Vec<(i64, bool)> =
        sqlx::query_as("SELECT id, joined_by_sign_in FROM user_accounts ORDER BY id")
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(flags, [(1, false), (2, false)]);

    let broken = sqlx::query("PRAGMA foreign_key_check")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert!(broken.is_empty());
}

#[tokio::test]
async fn the_column_takes_zero_or_one_and_nothing_else() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    for value in [2, -1] {
        let written = sqlx::query("UPDATE users SET joined_by_sign_in = ? WHERE id = ?")
            .bind(value)
            .bind(user.id)
            .execute(&pool)
            .await;
        assert!(written.is_err(), "{value}");
    }
}
