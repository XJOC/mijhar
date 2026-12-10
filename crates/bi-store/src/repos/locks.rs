//! What stands on a dashboard that others see or receive, or that is written
//! in SQL: a public link, a scheduled report, an alert on a card, SQL in a
//! card. These are the facts only; what they hold against whom is decided by
//! the caller (`rbac.rs` in `bi-server`).

use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;
use crate::json_fields;

/// A card that has at least one alert, paused or not.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct AlertCard {
    pub widget_id: i64,
    pub tab_id: Option<i64>,
}

/// The default is a dashboard with nothing set on it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DashboardLocks {
    pub public_link: bool,
    pub schedule: bool,
    /// The databases that cards hold written SQL of, each once and in order:
    /// as the query of a card without a builder definition, or as a rows
    /// source. 0 stands for such a card that names no database.
    pub sql_databases: Vec<i64>,
    pub alert_cards: Vec<AlertCard>,
}

/// Two queries however many cards the dashboard has.
pub async fn of_dashboard(
    pool: &SqlitePool,
    dashboard_id: i64,
) -> Result<DashboardLocks, StoreError> {
    of(pool, &[dashboard_id]).await
}

/// Everything set on any dashboard in these folders, taken together: for
/// moving a folder with all that is in it. Three queries however many there
/// are.
pub async fn in_folders(
    pool: &SqlitePool,
    folder_ids: &[i64],
) -> Result<DashboardLocks, StoreError> {
    let dashboards: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM dashboards WHERE folder_id IN (SELECT value FROM json_each(?))",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .fetch_all(pool)
    .await?;
    of(pool, &dashboards).await
}

async fn of(pool: &SqlitePool, dashboard_ids: &[i64]) -> Result<DashboardLocks, StoreError> {
    let ids = json_fields::encode(&dashboard_ids)?;
    let (public_link, schedule, databases): (bool, bool, String) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM public_links \
                 WHERE dashboard_id IN (SELECT value FROM json_each(?1))), \
         EXISTS (SELECT 1 FROM report_schedules \
                 WHERE dashboard_id IN (SELECT value FROM json_each(?1))), \
         (SELECT json_group_array(DISTINCT IFNULL(project_id, 0)) FROM widgets \
          WHERE dashboard_id IN (SELECT value FROM json_each(?1)) \
          AND chart_type NOT IN ('text', 'heading') \
          AND (builder_json IS NULL OR rows_sql IS NOT NULL))",
    )
    .bind(&ids)
    .fetch_one(pool)
    .await?;
    let alert_cards = sqlx::query_as(
        "SELECT DISTINCT w.id AS widget_id, w.tab_id FROM widgets w \
         JOIN alerts a ON a.widget_id = w.id \
         WHERE w.dashboard_id IN (SELECT value FROM json_each(?)) ORDER BY w.id",
    )
    .bind(&ids)
    .fetch_all(pool)
    .await?;
    let mut sql_databases: Vec<i64> = json_fields::decode(&databases)?;
    sql_databases.sort_unstable();
    Ok(DashboardLocks {
        public_link,
        schedule,
        sql_databases,
        alert_cards,
    })
}
