//! Organization-wide settings: one row per key in `app_settings`. The allowed
//! keys are the variants of `SettingKey`, so a key the code does not know is
//! never written.

use sqlx::SqlitePool;

use crate::error::StoreError;
use crate::models::{ChartMode, Layout};

enum SettingKey {
    BoardLayout,
    ProductName,
    PrimaryColor,
    SecondColor,
    ChartMode,
}

impl SettingKey {
    fn as_str(&self) -> &'static str {
        match self {
            Self::BoardLayout => "board_layout",
            Self::ProductName => "product_name",
            Self::PrimaryColor => "primary_color",
            Self::SecondColor => "second_color",
            Self::ChartMode => "chart_mode",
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
    sqlx::query(UPSERT)
        .bind(SettingKey::BoardLayout.as_str())
        .bind(layout)
        .execute(pool)
        .await?;
    Ok(())
}

const UPSERT: &str = "INSERT INTO app_settings (key, value) VALUES (?, ?) \
     ON CONFLICT (key) DO UPDATE SET value = excluded.value";

/// The identity's texts as stored; `None` is a missing row, Mijhar's value.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct IdentitySettings {
    pub product_name: Option<String>,
    pub primary_color: Option<String>,
    pub second_color: Option<String>,
    pub chart_mode: ChartMode,
}

/// The four keys in one query.
pub async fn identity(pool: &SqlitePool) -> Result<IdentitySettings, StoreError> {
    type Row = (
        Option<String>,
        Option<String>,
        Option<String>,
        Option<ChartMode>,
    );
    let (product_name, primary_color, second_color, chart_mode): Row = sqlx::query_as(
        "SELECT (SELECT value FROM app_settings WHERE key = ?), \
                (SELECT value FROM app_settings WHERE key = ?), \
                (SELECT value FROM app_settings WHERE key = ?), \
                (SELECT value FROM app_settings WHERE key = ?)",
    )
    .bind(SettingKey::ProductName.as_str())
    .bind(SettingKey::PrimaryColor.as_str())
    .bind(SettingKey::SecondColor.as_str())
    .bind(SettingKey::ChartMode.as_str())
    .fetch_one(pool)
    .await?;
    Ok(IdentitySettings {
        product_name,
        primary_color,
        second_color,
        chart_mode: chart_mode.unwrap_or_default(),
    })
}

/// Writes all four together; a `None` removes its row.
pub async fn set_identity(
    pool: &SqlitePool,
    identity: &IdentitySettings,
) -> Result<(), StoreError> {
    let texts = [
        (SettingKey::ProductName, &identity.product_name),
        (SettingKey::PrimaryColor, &identity.primary_color),
        (SettingKey::SecondColor, &identity.second_color),
    ];
    let mut tx = pool.begin().await?;
    for (key, value) in texts {
        let query = match value {
            Some(value) => sqlx::query(UPSERT).bind(key.as_str()).bind(value),
            None => sqlx::query("DELETE FROM app_settings WHERE key = ?").bind(key.as_str()),
        };
        query.execute(&mut *tx).await?;
    }
    sqlx::query(UPSERT)
        .bind(SettingKey::ChartMode.as_str())
        .bind(identity.chart_mode)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}
