//! One run, and the strip of its group around it.

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{QueryBuilder, Sqlite, SqliteConnection, SqlitePool};

use super::filter::{GroupKey, LogFilter};
use super::groups::STRIP;
use super::row::Tick;
use super::runs::{self, Run};
use crate::error::StoreError;

#[derive(Debug, Clone)]
pub struct Around {
    pub key: GroupKey,
    pub run: Run,
    /// Up to `STRIP` runs of the group, oldest first, the run among them.
    pub strip: Vec<Tick>,
}

/// Which side of the run to read.
#[derive(Debug, Clone, Copy)]
pub(super) enum Side {
    Older,
    Newer,
}

/// The run with half a strip before it and half after it, or more of one side
/// where the other has no more to give. Whatever its age: no period applies.
pub async fn read(pool: &SqlitePool, id: i64) -> Result<Around, StoreError> {
    let mut tx = pool.begin().await?;
    let run = runs::get(&mut *tx, id).await?;
    let widget_id = run.card.id();
    let key = GroupKey::of(widget_id, run.source, run.database.project_id);
    let older = side(&mut tx, key, &run, Side::Older).await?;
    let newer = side(&mut tx, key, &run, Side::Newer).await?;
    tx.commit().await?;
    let strip = window(older, &run, newer);
    Ok(Around { key, run, strip })
}

/// The nearest runs of one side, nearest first.
async fn side(
    conn: &mut SqliteConnection,
    key: GroupKey,
    run: &Run,
    side: Side,
) -> Result<Vec<Tick>, StoreError> {
    let mut query = QueryBuilder::new("");
    push_side(&mut query, key, (run.created_at, run.id), side);
    Ok(query.build_query_as().fetch_all(conn).await?)
}

pub(super) fn push_side(
    query: &mut QueryBuilder<Sqlite>,
    key: GroupKey,
    (at, id): (NaiveDateTime, i64),
    side: Side,
) {
    let (compare, order) = match side {
        Side::Older => ("<", "DESC"),
        Side::Newer => (">", "ASC"),
    };
    query.push("SELECT l.id, l.created_at, l.status, l.duration_ms FROM query_logs l");
    let group = LogFilter {
        group: Some(key),
        ..LogFilter::since(NaiveDateTime::default())
    };
    group.push(query, None);
    query.push(" AND (l.created_at, l.id) ").push(compare);
    query.push(" (").push_bind(at).push(", ").push_bind(id);
    query.push(") ORDER BY l.created_at ").push(order);
    query.push(", l.id ").push(order);
    query.push(" LIMIT ").push_bind(STRIP - 1);
}

/// Puts the run between its sides, `older` and `newer` nearest first.
fn window(mut older: Vec<Tick>, run: &Run, mut newer: Vec<Tick>) -> Vec<Tick> {
    // The run takes one place; the newer side gets the smaller half, and
    // each side takes what the other leaves.
    let beside = STRIP as usize - 1;
    let after = (beside / 2).max(beside.saturating_sub(older.len()));
    newer.truncate(after);
    older.truncate(beside - newer.len());
    older.reverse();
    older.push(Tick {
        id: run.id,
        created_at: run.created_at,
        status: run.status,
        duration_ms: run.duration_ms,
    });
    older.append(&mut newer);
    older
}
