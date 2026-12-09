//! Organization-wide settings: one row per key in `app_settings`. The allowed
//! keys are the variants of `SettingKey`, so a key the code does not know is
//! never written.

use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::models::Layout;

enum SettingKey {
    BoardLayout,
}

impl SettingKey {
    fn as_str(&self) -> &'static str {
        match self {
            Self::BoardLayout => "board_layout",
        }
    }
}

/// A value stored that `Layout` does not know is an error; a missing row
/// reads as `Seamed`, the value the migration inserts.
pub async fn board_layout(pool: &SqlitePool) -> Result<Layout, StoreError> {
    let value = sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?")
        .bind(SettingKey::BoardLayout.as_str())
        .fetch_optional(pool)
        .await?;
    Ok(value.unwrap_or(Layout::Seamed))
}

pub async fn set_board_layout(pool: &SqlitePool, layout: Layout) -> Result<(), StoreError> {
    sqlx::query(
        "INSERT INTO app_settings (key, value) VALUES (?, ?) \
         ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    )
    .bind(SettingKey::BoardLayout.as_str())
    .bind(layout)
    .execute(pool)
    .await?;
    Ok(())
}
