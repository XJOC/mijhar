//! What an admin set on a dashboard that others see or receive, or that is
//! written in SQL: a public link, a scheduled report, an alert on a card, SQL
//! in a card. These are the facts only; what they hold against whom is decided
//! by the caller (`rbac.rs` in `bi-server`).

use sqlx::{FromRow, SqlitePool};

use crate::error::StoreError;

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
    /// A card holds SQL the admin wrote: as its query, when it has no builder
    /// definition, or as its rows source.
    pub admin_sql: bool,
    pub alert_cards: Vec<AlertCard>,
}

/// Two queries however many cards the dashboard has.
pub async fn of_dashboard(
    pool: &SqlitePool,
    dashboard_id: i64,
) -> Result<DashboardLocks, StoreError> {
    let (public_link, schedule, admin_sql): (bool, bool, bool) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM public_links WHERE dashboard_id = ?1), \
         EXISTS (SELECT 1 FROM report_schedules WHERE dashboard_id = ?1), \
         EXISTS (SELECT 1 FROM widgets WHERE dashboard_id = ?1 AND chart_type NOT IN ('text', 'heading') \
                 AND (builder_json IS NULL OR rows_sql IS NOT NULL))",
    )
    .bind(dashboard_id)
    .fetch_one(pool)
    .await?;
    let alert_cards = sqlx::query_as(
        "SELECT DISTINCT w.id AS widget_id, w.tab_id FROM widgets w \
         JOIN alerts a ON a.widget_id = w.id WHERE w.dashboard_id = ? ORDER BY w.id",
    )
    .bind(dashboard_id)
    .fetch_all(pool)
    .await?;
    Ok(DashboardLocks {
        public_link,
        schedule,
        admin_sql,
        alert_cards,
    })
}
