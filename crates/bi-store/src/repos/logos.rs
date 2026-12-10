//! The organization's logos: two rows of `brand_logos` at most.

use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::models::LogoMeta;

/// What is stored, without the bytes.
pub async fn list(pool: &SqlitePool) -> Result<Vec<LogoMeta>, StoreError> {
    let logos = sqlx::query_as("SELECT slot, mime, width, height, hash FROM brand_logos")
        .fetch_all(pool)
        .await?;
    Ok(logos)
}
