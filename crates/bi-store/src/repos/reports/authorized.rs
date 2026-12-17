use sqlx::{Sqlite, SqlitePool, Transaction};

use super::{Report, ReportInput, create_in, delete_in, update_in};
use crate::error::StoreError;
use crate::repos::{
    alerts::MAX_RECIPIENTS, public_links::require_unprotected, sessions::AdminStamp, widgets,
};

/// Take the write lock before checking the destination so a move to the trash
/// cannot slip between validation and the write. The foreign key also accepts
/// trashed dashboards.
pub(super) async fn begin_save(
    pool: &SqlitePool,
    input: &ReportInput,
    id: Option<i64>,
    stamp: Option<&AdminStamp>,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    if input.recipients.len() > MAX_RECIPIENTS {
        return Err(StoreError::Conflict);
    }
    let mut tx = widgets::begin_save(pool).await?;
    if let Some(stamp) = stamp {
        stamp.require(&mut tx).await?;
    }
    let previous = sqlx::query_scalar(
        "SELECT (SELECT dashboard_id FROM report_schedules WHERE id = ?)
         FROM dashboards WHERE id = ?",
    )
    .bind(id)
    .bind(input.dashboard_id)
    .fetch_one(&mut *tx)
    .await?;
    require_unprotected(&mut tx, input.dashboard_id, previous).await?;
    Ok(tx)
}

pub async fn create_authorized(
    pool: &SqlitePool,
    input: &ReportInput,
    created_by: i64,
    stamp: &AdminStamp,
) -> Result<Report, StoreError> {
    let tx = begin_save(pool, input, None, Some(stamp)).await?;
    create_in(tx, input, created_by).await
}

pub async fn update_authorized(
    pool: &SqlitePool,
    id: i64,
    input: &ReportInput,
    stamp: &AdminStamp,
) -> Result<Report, StoreError> {
    let tx = begin_save(pool, input, Some(id), Some(stamp)).await?;
    update_in(tx, id, input).await
}

pub async fn delete_authorized(
    pool: &SqlitePool,
    id: i64,
    stamp: &AdminStamp,
) -> Result<(), StoreError> {
    let mut tx = widgets::begin_save(pool).await?;
    stamp.require(&mut tx).await?;
    delete_in(&mut *tx, id).await?;
    tx.commit().await?;
    Ok(())
}
