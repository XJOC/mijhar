//! Cards and states the alert tests need beyond the common fixtures.

use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Widget};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;
use tempfile::TempDir;

use super::{TestResult, config};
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
    let text = chart_type.is_text();
    let input = WidgetInput {
        question_id: None,
        tab_id: None,
        title: if text {
            String::new()
        } else {
            "Card".to_owned()
        },
        chart_type,
        sql_query: if text {
            String::new()
        } else {
            "SELECT 1".to_owned()
        },
        body: text.then(|| "text".to_owned()),
        visual_config: VisualConfig::default(),
        rows_sql: None,
        position: 0,
        // A heading spans the board in one row.
        width: if chart_type == ChartType::Heading {
            4
        } else {
            2
        },
        height: if chart_type == ChartType::Heading {
            1
        } else {
            2
        },
        project_id: (!text).then_some(project_id),
        builder: None,
    };
    widgets::create(pool, dashboard_id, &input).await.unwrap()
}
