//! Cards and states the alert tests need beyond the common fixtures.

use bi_store::models::{ChartType, Widget};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;
use tempfile::TempDir;

use super::{TestResult, config, fixtures};
use crate::mail::config::MailConfig;
use crate::secret::SecretKey;
use crate::state::AppState;

/// A 64-digit key for tests that save or read a project password.
pub const SECRET_KEY: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

/// A state over a fresh database, with `SECRET_KEY` set to `key`.
pub async fn state_with_key(key: &str) -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let mut config = config(&dir)?;
    config.secret_key = SecretKey::from_hex(key);
    let pool = bi_store::db::open(&config.database_path).await?;
    Ok((dir, AppState::new(pool, config)))
}

/// A state over a fresh database whose server mails through `mail`.
pub async fn state_with_mail(mail: MailConfig) -> TestResult<(TempDir, AppState)> {
    let dir = tempfile::tempdir()?;
    let mut config = config(&dir)?;
    config.mail = Some(mail);
    let pool = bi_store::db::open(&config.database_path).await?;
    Ok((dir, AppState::new(pool, config)))
}

/// A card of `chart_type` that runs `SELECT 1` on database `project_id`; a
/// text card names none.
pub async fn widget_of(
    pool: &SqlitePool,
    dashboard_id: i64,
    project_id: i64,
    chart_type: ChartType,
) -> Widget {
    let widget = fixtures::widget(pool, dashboard_id, project_id, "Card", 0).await;
    let id = widget.id;
    let input = WidgetInput {
        chart_type,
        project_id: (!chart_type.is_text()).then_some(project_id),
        body: chart_type.is_text().then(|| "text".to_owned()),
        sql_query: if chart_type.is_text() {
            String::new()
        } else {
            "SELECT 1".to_owned()
        },
        ..fixtures::input_of(widget)
    };
    widgets::update(pool, id, &input).await.unwrap()
}
