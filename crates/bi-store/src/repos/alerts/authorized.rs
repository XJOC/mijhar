use sqlx::{Sqlite, SqlitePool, Transaction};

use super::recipients::add_recipients;
use super::{Alert, AlertInput, MAX_ALERTS, MAX_RECIPIENTS, get};
use crate::error::StoreError;
use crate::json_fields;
use crate::repos::{public_links::require_unprotected, sessions::AdminStamp, widgets};

async fn begin_write(
    pool: &SqlitePool,
    stamp: Option<&AdminStamp>,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    let mut tx = widgets::begin_save(pool).await?;
    if let Some(stamp) = stamp {
        stamp.require(&mut tx).await?;
    }
    Ok(tx)
}

async fn begin_save(
    pool: &SqlitePool,
    input: &AlertInput,
    id: Option<i64>,
    stamp: Option<&AdminStamp>,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    if input.recipients.len() > MAX_RECIPIENTS {
        return Err(StoreError::Conflict);
    }
    let mut tx = begin_write(pool, stamp).await?;
    let (destination, previous) = sqlx::query_as(
        "SELECT dashboard_id, (SELECT w.dashboard_id FROM alerts a
         JOIN widgets w ON w.id = a.widget_id WHERE a.id = ?)
         FROM widgets WHERE id = ?",
    )
    .bind(id)
    .bind(input.widget_id)
    .fetch_one(&mut *tx)
    .await?;
    require_unprotected(&mut tx, destination, previous).await?;
    Ok(tx)
}

/// Stores an alert and its recipients in one transaction. A missing card or
/// user is `NotFound`; the 201st alert, or more than 50 recipients, is
/// `Conflict`.
pub async fn create(
    pool: &SqlitePool,
    input: &AlertInput,
    created_by: i64,
) -> Result<Alert, StoreError> {
    create_inner(pool, input, created_by, None).await
}

pub async fn create_authorized(
    pool: &SqlitePool,
    input: &AlertInput,
    created_by: i64,
    stamp: &AdminStamp,
) -> Result<Alert, StoreError> {
    create_inner(pool, input, created_by, Some(stamp)).await
}

async fn create_inner(
    pool: &SqlitePool,
    input: &AlertInput,
    created_by: i64,
    stamp: Option<&AdminStamp>,
) -> Result<Alert, StoreError> {
    let mut tx = begin_save(pool, input, None, stamp).await?;
    let id: Option<i64> = sqlx::query_scalar(
        "INSERT INTO alerts (widget_id, name, value_json, op, limit_text, filters_json, \
         frequency, hour, repeat, paused_at, next_check_at, created_by) \
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, \
                CASE WHEN ?10 THEN datetime('now') END, \
                CASE WHEN ?10 THEN NULL ELSE ?11 END, ?12 \
         WHERE (SELECT COUNT(*) FROM alerts) < ?13 \
         RETURNING id",
    )
    .bind(input.widget_id)
    .bind(&input.name)
    .bind(json_fields::encode(&input.value)?)
    .bind(input.op)
    .bind(&input.limit)
    .bind(json_fields::encode(&input.filters)?)
    .bind(input.frequency)
    .bind(input.hour)
    .bind(input.repeat)
    .bind(input.paused)
    .bind(input.next_check_at)
    .bind(created_by)
    .bind(MAX_ALERTS)
    .fetch_optional(&mut *tx)
    .await?;
    let id = id.ok_or(StoreError::Conflict)?;
    add_recipients(&mut tx, id, &input.recipients).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// Replaces the definition and the recipients. Whoever stays in the list
/// keeps their `left_at`: the admin does not bring back a user who stopped
/// the alert. The state and the history stay; the next check is the new one.
pub async fn update(pool: &SqlitePool, id: i64, input: &AlertInput) -> Result<Alert, StoreError> {
    update_inner(pool, id, input, None).await
}

pub async fn update_authorized(
    pool: &SqlitePool,
    id: i64,
    input: &AlertInput,
    stamp: &AdminStamp,
) -> Result<Alert, StoreError> {
    update_inner(pool, id, input, Some(stamp)).await
}

async fn update_inner(
    pool: &SqlitePool,
    id: i64,
    input: &AlertInput,
    stamp: Option<&AdminStamp>,
) -> Result<Alert, StoreError> {
    let mut tx = begin_save(pool, input, Some(id), stamp).await?;
    let done = sqlx::query(
        "UPDATE alerts SET widget_id = ?1, name = ?2, value_json = ?3, op = ?4, limit_text = ?5, \
         filters_json = ?6, frequency = ?7, hour = ?8, repeat = ?9, \
         paused_at = CASE WHEN ?10 THEN COALESCE(paused_at, datetime('now')) END, \
         next_check_at = CASE WHEN ?10 THEN NULL ELSE ?11 END, \
         retry_at = NULL, retry_attempt = 0, updated_at = datetime('now') WHERE id = ?12",
    )
    .bind(input.widget_id)
    .bind(&input.name)
    .bind(json_fields::encode(&input.value)?)
    .bind(input.op)
    .bind(&input.limit)
    .bind(json_fields::encode(&input.filters)?)
    .bind(input.frequency)
    .bind(input.hour)
    .bind(input.repeat)
    .bind(input.paused)
    .bind(input.next_check_at)
    .bind(id)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    sqlx::query(
        "DELETE FROM alert_recipients \
         WHERE alert_id = ? AND user_id NOT IN (SELECT value FROM json_each(?))",
    )
    .bind(id)
    .bind(json_fields::encode(&input.recipients)?)
    .execute(&mut *tx)
    .await?;
    add_recipients(&mut tx, id, &input.recipients).await?;
    tx.commit().await?;
    get(pool, id).await
}

/// Its recipients and its events go with it.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    delete_inner(pool, id, None).await
}

pub async fn delete_authorized(
    pool: &SqlitePool,
    id: i64,
    stamp: &AdminStamp,
) -> Result<(), StoreError> {
    delete_inner(pool, id, Some(stamp)).await
}

async fn delete_inner(
    pool: &SqlitePool,
    id: i64,
    stamp: Option<&AdminStamp>,
) -> Result<(), StoreError> {
    let mut tx = begin_write(pool, stamp).await?;
    let done = sqlx::query("DELETE FROM alerts WHERE id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    tx.commit().await?;
    Ok(())
}
