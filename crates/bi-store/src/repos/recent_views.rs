//! The last dashboards and tables a user opened, newest first, at most
//! `MAX_PER_USER`. A row names its target by text with no key, so one that
//! was deleted since stays until the caller drops it on reading.

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;

/// Views kept per user.
pub const MAX_PER_USER: i64 = 8;

/// Matches the `CHECK` on `recent_views.kind`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
pub enum Kind {
    Dashboard,
    Table,
}

/// A dashboard's `target` is its id as text; a table's is `<project_id>/<table>`.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct RecentView {
    pub kind: Kind,
    pub target: String,
    pub viewed_at: NaiveDateTime,
}

/// Newest first.
pub async fn list(pool: &SqlitePool, user_id: i64) -> Result<Vec<RecentView>, StoreError> {
    let views = sqlx::query_as(
        "SELECT kind, target, viewed_at FROM recent_views WHERE user_id = ? \
         ORDER BY viewed_at DESC LIMIT ?",
    )
    .bind(user_id)
    .bind(MAX_PER_USER)
    .fetch_all(pool)
    .await?;
    Ok(views)
}

/// Notes an opening: a target seen before moves to the front, and whatever
/// falls past the limit is deleted, both in one transaction.
pub async fn record(
    pool: &SqlitePool,
    user_id: i64,
    kind: Kind,
    target: &str,
) -> Result<(), StoreError> {
    record_visible(pool, user_id, kind, target, |_| true).await
}

/// A rejected opening must neither bump a timestamp nor evict another target.
pub async fn record_visible(
    pool: &SqlitePool,
    user_id: i64,
    kind: Kind,
    target: &str,
    visible: impl Fn(&Candidate) -> bool,
) -> Result<(), StoreError> {
    record_visible_in(pool.begin().await?, user_id, kind, target, visible).await
}

/// Keep the authorization snapshot and the pruning decision under one writer lock.
pub async fn record_visible_in(
    mut tx: sqlx::Transaction<'_, sqlx::Sqlite>,
    user_id: i64,
    kind: Kind,
    target: &str,
    visible: impl Fn(&Candidate) -> bool,
) -> Result<(), StoreError> {
    // Milliseconds, because two openings in one second would otherwise tie.
    let newest: i64 = sqlx::query_scalar(
        "INSERT INTO recent_views (user_id, kind, target, viewed_at) \
         VALUES (?, ?, ?, strftime('%Y-%m-%d %H:%M:%f', 'now')) \
         ON CONFLICT (user_id, kind, target) DO UPDATE SET viewed_at = excluded.viewed_at RETURNING rowid",
    )
    .bind(user_id)
    .bind(kind)
    .bind(target)
    .fetch_one(&mut *tx).await?;
    let keep = candidates(&mut tx, user_id, Some(newest), visible).await?;
    if keep.first().map(|row| row.row_id) != Some(newest) {
        tx.rollback().await?;
        return Ok(());
    }
    let mut delete = sqlx::QueryBuilder::new("DELETE FROM recent_views WHERE user_id = ");
    delete.push_bind(user_id).push(" AND rowid NOT IN (");
    let mut ids = delete.separated(", ");
    for row in keep {
        ids.push_bind(row.row_id);
    }
    delete.push(")").build().execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(())
}

/// Current targets, joined in batches so permission checks need no per-row reads.
#[derive(FromRow)]
pub struct Candidate {
    row_id: i64,
    #[sqlx(flatten)]
    pub view: RecentView,
    pub dashboard_id: Option<i64>,
    pub folder_id: Option<i64>,
    pub title: Option<String>,
    pub project_id: Option<i64>,
}

pub async fn list_visible(
    pool: &SqlitePool,
    user_id: i64,
    visible: impl Fn(&Candidate) -> bool,
) -> Result<Vec<Candidate>, StoreError> {
    let mut tx = pool.begin().await?;
    let rows = candidates(&mut tx, user_id, None, visible).await?;
    tx.commit().await?;
    Ok(rows)
}

async fn candidates(
    conn: &mut sqlx::SqliteConnection,
    user_id: i64,
    newest: Option<i64>,
    visible: impl Fn(&Candidate) -> bool,
) -> Result<Vec<Candidate>, StoreError> {
    let mut result = Vec::new();
    let mut offset = 0_i64;
    loop {
        let page = sqlx::query_as::<_, Candidate>(
            "SELECT r.rowid AS row_id, r.kind, r.target, r.viewed_at,
                    d.id AS dashboard_id, d.folder_id, d.title, p.id AS project_id
             FROM recent_views r
             LEFT JOIN dashboards d ON r.kind = 'dashboard' AND d.id = r.target
             LEFT JOIN projects p ON r.kind = 'table' AND p.is_active = 1
                AND p.id = substr(r.target, 1, instr(r.target, '/') - 1)
             WHERE r.user_id = ?1
             ORDER BY (r.rowid = ?2) DESC, r.viewed_at DESC, r.rowid DESC LIMIT ?3 OFFSET ?4",
        )
        .bind(user_id)
        .bind(newest)
        .bind(MAX_PER_USER)
        .bind(offset)
        .fetch_all(&mut *conn)
        .await?;
        let last = page.len() < MAX_PER_USER as usize;
        for row in page.into_iter().filter(&visible) {
            result.push(row);
            if result.len() == MAX_PER_USER as usize {
                return Ok(result);
            }
        }
        if last {
            return Ok(result);
        }
        offset += MAX_PER_USER;
    }
}

/// Only selected sources need name verification. Return the complete set or
/// fail closed on oversized imported history. Normal history has eight rows.
pub async fn table_targets(
    conn: &mut sqlx::SqliteConnection,
    user_id: i64,
) -> Result<Vec<String>, StoreError> {
    const MAX_TARGETS: usize = 65_536;
    let mut targets = Vec::new();
    let mut after = None::<i64>;
    loop {
        let page = sqlx::query_as::<_, (i64, String)>(
            "SELECT r.rowid, r.target FROM recent_views r
             JOIN user_roles u ON u.user_id = r.user_id
             JOIN role_field_scopes sc ON sc.role_id = u.role_id AND sc.mode = 'selected'
                AND sc.project_id = substr(r.target, 1, instr(r.target, '/') - 1)
             JOIN projects p ON p.id = sc.project_id AND p.is_active = 1
             WHERE r.user_id = ?1 AND r.kind = 'table' AND (?2 IS NULL OR r.rowid > ?2)
             ORDER BY r.rowid LIMIT 64",
        )
        .bind(user_id)
        .bind(after)
        .fetch_all(&mut *conn)
        .await?;
        let last = page.len() < 64;
        if targets.len() + page.len() > MAX_TARGETS {
            return Err(StoreError::InvalidInput);
        }
        for (id, target) in page {
            after = Some(id);
            targets.push(target);
        }
        if last {
            return Ok(targets);
        }
    }
}
