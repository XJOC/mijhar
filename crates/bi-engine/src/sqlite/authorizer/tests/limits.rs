//! The limits `sqlite3_limit` sets on every connection.

use super::*;

#[tokio::test]
async fn the_limits_are_what_the_table_says() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    let mut conn = pool.acquire().await.unwrap();
    let mut locked = conn.lock_handle().await.unwrap();
    let db = locked.as_raw_handle();
    for (limit, wanted) in LIMITS {
        // SAFETY: `db` is the handle of a connection locked by `locked`, and a
        // negative value only reads the limit.
        let current = unsafe { ffi::sqlite3_limit(db.as_ptr(), limit, -1) };
        assert_eq!(current, wanted, "limit {limit}");
    }
}

#[tokio::test]
async fn a_value_a_statement_or_an_expression_past_the_limits_fails_alone() {
    let _turn = HEAVY.lock().await;
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    // One value: 20 MB is a cell nobody shows and still fits, 40 MB does not,
    // however it is built.
    assert_eq!(
        rows(&pool, "SELECT length(printf('%.*c', 20000000, 'x'))").await,
        "[[20000000]]"
    );
    for sql in [
        "SELECT length(printf('%.*c', 40000000, 'x'))",
        "SELECT length(replace(printf('%.*c', 20000000, 'a'), 'a', 'bb'))",
        "SELECT length(printf('%.*c', 20000000, 'x') || printf('%.*c', 20000000, 'y'))",
    ] {
        assert_eq!(code_of(&pool, sql).await, Some(TOO_BIG), "{sql}");
    }
    // The statement's own text.
    let padding = |n: usize| format!("SELECT 1 /* {} */", "x".repeat(n));
    assert_eq!(code_of(&pool, &padding((1 << 20) - 100)).await, None);
    assert_eq!(code_of(&pool, &padding(1 << 20)).await, Some(TOO_BIG));
    // A chain of operators: 150 deep passes, 300 does not.
    let chain = |n: usize| format!("SELECT {}1", "1+".repeat(n));
    assert_eq!(code_of(&pool, &chain(150)).await, None);
    assert_eq!(code_of(&pool, &chain(300)).await, Some(ERROR));
    // The same pool went on working after each failure.
    assert_eq!(rows(&pool, "SELECT count(*) FROM customers").await, "[[3]]");
}

#[tokio::test]
async fn a_long_like_pattern_is_refused_and_a_short_one_is_not() {
    let files = files().await;
    let pool = pool_for(&files.sales, 1);
    for (length, wanted) in [(100, None), (4_096, None), (4_097, Some(ERROR))] {
        let mut conn = pool.acquire().await.unwrap();
        let attempt = sqlx::query("SELECT 'a' LIKE ?")
            .bind("a".repeat(length))
            .execute(&mut *conn)
            .await;
        let code = attempt
            .err()
            .map(|error| session::result_code(&error).unwrap_or(-1));
        assert_eq!(code, wanted, "{length}");
    }
}
