//! The organization's logos: two rows of `brand_logos` at most.

use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::models::{LogoMeta, LogoSlot};

/// What is stored, without the bytes.
pub async fn list(pool: &SqlitePool) -> Result<Vec<LogoMeta>, StoreError> {
    let logos = sqlx::query_as("SELECT slot, mime, width, height, hash FROM brand_logos")
        .fetch_all(pool)
        .await?;
    Ok(logos)
}

/// A logo to store in its slot, over whatever is there.
#[derive(Debug, Clone, Copy)]
pub struct NewLogo<'a> {
    pub slot: LogoSlot,
    pub mime: &'a str,
    pub bytes: &'a [u8],
    pub width: i64,
    pub height: i64,
    pub hash: &'a str,
}

/// `false`, and nothing written: a dark logo while there is no light one. One
/// statement, so no delete can come between the check and the write.
pub async fn put(pool: &SqlitePool, logo: &NewLogo<'_>) -> Result<bool, StoreError> {
    let done = sqlx::query(
        "INSERT INTO brand_logos (slot, mime, bytes, width, height, hash) \
         SELECT ?1, ?2, ?3, ?4, ?5, ?6 \
         WHERE ?1 = 'light' OR EXISTS (SELECT 1 FROM brand_logos WHERE slot = 'light') \
         ON CONFLICT (slot) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes, \
             width = excluded.width, height = excluded.height, hash = excluded.hash, \
             updated_at = datetime('now')",
    )
    .bind(logo.slot)
    .bind(logo.mime)
    .bind(logo.bytes)
    .bind(logo.width)
    .bind(logo.height)
    .bind(logo.hash)
    .execute(pool)
    .await?;
    Ok(done.rows_affected() > 0)
}

/// The light logo takes the dark one with it. An empty slot is not an error.
pub async fn delete(pool: &SqlitePool, slot: LogoSlot) -> Result<(), StoreError> {
    sqlx::query("DELETE FROM brand_logos WHERE slot = ?1 OR ?1 = 'light'")
        .bind(slot)
        .execute(pool)
        .await?;
    Ok(())
}

/// The slot's MIME type and bytes.
pub async fn get(
    pool: &SqlitePool,
    slot: LogoSlot,
) -> Result<Option<(String, Vec<u8>)>, StoreError> {
    let logo = sqlx::query_as("SELECT mime, bytes FROM brand_logos WHERE slot = ?")
        .bind(slot)
        .fetch_optional(pool)
        .await?;
    Ok(logo)
}
