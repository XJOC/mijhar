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
    Currency,
    SignInGoogle,
    SignInDomains,
    SignInAutoCreate,
}

impl SettingKey {
    fn as_str(&self) -> &'static str {
        match self {
            Self::BoardLayout => "board_layout",
            Self::ProductName => "product_name",
            Self::PrimaryColor => "primary_color",
            Self::SecondColor => "second_color",
            Self::ChartMode => "chart_mode",
            Self::Currency => "currency",
            Self::SignInGoogle => "signin_google",
            Self::SignInDomains => "signin_domains",
            Self::SignInAutoCreate => "signin_auto_create",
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
    /// An ISO 4217 code: what every amount is in.
    pub currency: Option<String>,
}

/// The five keys in one query.
pub async fn identity(pool: &SqlitePool) -> Result<IdentitySettings, StoreError> {
    type Row = (
        Option<String>,
        Option<String>,
        Option<String>,
        Option<ChartMode>,
        Option<String>,
    );
    let (product_name, primary_color, second_color, chart_mode, currency): Row = sqlx::query_as(
        "SELECT (SELECT value FROM app_settings WHERE key = ?), \
                (SELECT value FROM app_settings WHERE key = ?), \
                (SELECT value FROM app_settings WHERE key = ?), \
                (SELECT value FROM app_settings WHERE key = ?), \
                (SELECT value FROM app_settings WHERE key = ?)",
    )
    .bind(SettingKey::ProductName.as_str())
    .bind(SettingKey::PrimaryColor.as_str())
    .bind(SettingKey::SecondColor.as_str())
    .bind(SettingKey::ChartMode.as_str())
    .bind(SettingKey::Currency.as_str())
    .fetch_one(pool)
    .await?;
    Ok(IdentitySettings {
        product_name,
        primary_color,
        second_color,
        chart_mode: chart_mode.unwrap_or_default(),
        currency,
    })
}

/// Writes all five together; a `None` removes its row.
pub async fn set_identity(
    pool: &SqlitePool,
    identity: &IdentitySettings,
) -> Result<(), StoreError> {
    let texts = [
        (SettingKey::ProductName, &identity.product_name),
        (SettingKey::PrimaryColor, &identity.primary_color),
        (SettingKey::SecondColor, &identity.second_color),
        (SettingKey::Currency, &identity.currency),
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

/// The currency alone, for a message; `None` is a missing row.
pub async fn currency(pool: &SqlitePool) -> Result<Option<String>, StoreError> {
    let value = sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?")
        .bind(SettingKey::Currency.as_str())
        .fetch_optional(pool)
        .await?;
    Ok(value)
}

/// The one value of `signin_auto_create` that means on; the row is deleted
/// for off, and anything else reads as off.
const ON: &str = "on";

/// Who may sign in with the identity provider, as the admin set it. The server
/// normalises and checks the domains before they get here.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SignInSettings {
    pub domains: Vec<String>,
    /// A person who is not known yet is made an account at their first sign-in.
    pub auto_create: bool,
}

pub async fn sign_in(pool: &SqlitePool) -> Result<SignInSettings, StoreError> {
    let (domains, auto_create): (Option<String>, Option<String>) = sqlx::query_as(
        "SELECT (SELECT value FROM app_settings WHERE key = ?), \
                (SELECT value FROM app_settings WHERE key = ?)",
    )
    .bind(SettingKey::SignInDomains.as_str())
    .bind(SettingKey::SignInAutoCreate.as_str())
    .fetch_one(pool)
    .await?;
    Ok(SignInSettings {
        domains: domains
            .unwrap_or_default()
            .split(',')
            .map(|domain| domain.trim().to_lowercase())
            .filter(|domain| !domain.is_empty())
            .collect(),
        auto_create: auto_create.as_deref() == Some(ON),
    })
}

/// Writes both together; an empty list and an off switch remove their rows.
pub async fn set_sign_in(pool: &SqlitePool, settings: &SignInSettings) -> Result<(), StoreError> {
    let domains = (!settings.domains.is_empty()).then(|| settings.domains.join(","));
    let auto_create = settings.auto_create.then_some(ON);
    let mut tx = pool.begin().await?;
    for (key, value) in [
        (SettingKey::SignInDomains, domains.as_deref()),
        (SettingKey::SignInAutoCreate, auto_create),
    ] {
        let query = match value {
            Some(value) => sqlx::query(UPSERT).bind(key.as_str()).bind(value),
            None => sqlx::query("DELETE FROM app_settings WHERE key = ?").bind(key.as_str()),
        };
        query.execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(())
}

/// A single row keeps the local login policy and its encrypted client together.
#[derive(serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct GoogleSettings {
    pub sealed_client: String,
    pub only: bool,
}

pub async fn google(pool: &SqlitePool) -> Result<Option<GoogleSettings>, StoreError> {
    let row: Option<String> = sqlx::query_scalar("SELECT value FROM app_settings WHERE key = ?")
        .bind(SettingKey::SignInGoogle.as_str())
        .fetch_optional(pool)
        .await?;
    row.map(|text| serde_json::from_str(&text).map_err(|_| StoreError::InvalidInput))
        .transpose()
}

pub async fn set_google(
    pool: &SqlitePool,
    client: Option<&GoogleSettings>,
) -> Result<(), StoreError> {
    let key = SettingKey::SignInGoogle.as_str();
    let query = match client {
        Some(value) => sqlx::query(UPSERT)
            .bind(key)
            .bind(serde_json::to_string(value).map_err(|_| StoreError::InvalidInput)?),
        None => sqlx::query("DELETE FROM app_settings WHERE key = ?").bind(key),
    };
    query.execute(pool).await?;
    Ok(())
}
