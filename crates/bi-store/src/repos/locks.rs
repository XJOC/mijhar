//! What stands on a dashboard or a saved question that others see or receive,
//! or that is written in SQL: a public link, a scheduled report, an alert on a
//! card, SQL in a card or a question. These are the facts only; what they hold
//! against whom is decided by the caller (`rbac.rs` in `bi-server`).

use sqlx::{FromRow, SqliteConnection, SqliteExecutor, SqlitePool};

use crate::error::StoreError;
use crate::json_fields::{self, DashboardFilter, VisualConfig};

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

impl DashboardLocks {
    /// Paused subscriptions still retain the dashboard's filter values.
    pub fn has_pins(&self) -> bool {
        self.public_link || self.schedule || !self.alert_cards.is_empty()
    }
}

/// Date ranges and independent value queries need no signed-in parent lookup.
pub fn filters_are_independent(filters: &[DashboardFilter]) -> bool {
    filters.iter().all(|filter| filter.depends_on.is_none())
}

/// Hidden cards count. A withdrawn metric still has a placement, and its
/// empty query cannot stand in for a missing reference.
pub(super) async fn has_private_placement(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
) -> Result<bool, StoreError> {
    const PAGE: usize = 32;
    let mut next = Some(i64::MIN);
    while let Some(start) = next {
        let rows = sqlx::query_as::<_, (i64, Option<String>, String)>(
            "SELECT w.id, CASE WHEN u.widget_id IS NULL AND trim(q.sql_query) <> ''
                               THEN q.visual_config_json END, q.filters_json
             FROM widgets w LEFT JOIN questions_all q ON q.id = w.question_id
             LEFT JOIN metric_uses u ON u.widget_id = w.id
             WHERE w.dashboard_id = ? AND w.id >= ?
               AND (w.question_id IS NOT NULL OR u.widget_id IS NOT NULL)
             ORDER BY w.id LIMIT ?",
        )
        .bind(dashboard_id)
        .bind(start)
        .bind(PAGE as i64)
        .fetch_all(&mut *conn)
        .await?;
        next = rows.get(PAGE - 1).and_then(|row| row.0.checked_add(1));
        for (_, config, filters) in rows {
            let Some(config) = config else {
                return Ok(true);
            };
            // A board filter can mask a dependency on the saved question.
            let own: Vec<DashboardFilter> = json_fields::decode(&filters)?;
            if !filters_are_independent(&own)
                || json_fields::decode::<VisualConfig>(&config)?
                    .period
                    .is_some()
            {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

/// What stands on the cards of one saved question, on every dashboard that
/// shows it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, FromRow)]
pub struct QuestionLocks {
    /// One of those dashboards has a public link.
    pub public_link: bool,
    /// One of those cards has an alert, paused or not.
    pub alerts: bool,
}

pub async fn of_question<'e>(
    pool: impl SqliteExecutor<'e>,
    id: i64,
) -> Result<QuestionLocks, StoreError> {
    let found = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM widgets w \
                 JOIN public_links p ON p.dashboard_id = w.dashboard_id \
                 WHERE w.question_id = ?1) AS public_link, \
         EXISTS (SELECT 1 FROM widgets w JOIN alerts a ON a.widget_id = w.id \
                 WHERE w.question_id = ?1) AS alerts",
    )
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(found)
}

/// Two queries however many cards the dashboard has.
pub async fn of_dashboard(
    pool: &SqlitePool,
    dashboard_id: i64,
) -> Result<DashboardLocks, StoreError> {
    of_dashboard_in(&mut *pool.acquire().await?, dashboard_id).await
}

pub async fn of_dashboard_in(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
) -> Result<DashboardLocks, StoreError> {
    of(conn, &[dashboard_id]).await
}

/// Everything set on any dashboard in these folders, taken together with the
/// SQL of the saved questions in them: for moving a folder with all that is in
/// it, what is in the trash included, as it moves along and may be restored
/// there. Four queries however many there are.
pub async fn in_folders(
    pool: &SqlitePool,
    folder_ids: &[i64],
) -> Result<DashboardLocks, StoreError> {
    let dashboards: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM dashboards_all WHERE folder_id IN (SELECT value FROM json_each(?))",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .fetch_all(pool)
    .await?;
    let mut set = of(&mut *pool.acquire().await?, &dashboards).await?;
    // Moving a question widens who may run it, as moving a card does.
    let questions: Vec<i64> = sqlx::query_scalar(
        "SELECT DISTINCT project_id FROM questions_all \
         WHERE folder_id IN (SELECT value FROM json_each(?)) \
           AND (builder_json IS NULL OR rows_sql IS NOT NULL)",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .fetch_all(pool)
    .await?;
    set.sql_databases.extend(questions);
    set.sql_databases.sort_unstable();
    set.sql_databases.dedup();
    Ok(set)
}

async fn of(
    conn: &mut SqliteConnection,
    dashboard_ids: &[i64],
) -> Result<DashboardLocks, StoreError> {
    let ids = json_fields::encode(&dashboard_ids)?;
    let (public_link, schedule, databases): (bool, bool, String) = sqlx::query_as(
        "SELECT EXISTS (SELECT 1 FROM public_links \
                 WHERE dashboard_id IN (SELECT value FROM json_each(?1))), \
         EXISTS (SELECT 1 FROM report_schedules \
                 WHERE dashboard_id IN (SELECT value FROM json_each(?1))), \
         (SELECT json_group_array(DISTINCT IFNULL(project_id, 0)) FROM cards \
          WHERE dashboard_id IN (SELECT value FROM json_each(?1)) \
          AND chart_type NOT IN ('text', 'heading') \
          AND (builder_json IS NULL OR rows_sql IS NOT NULL))",
    )
    .bind(&ids)
    .fetch_one(&mut *conn)
    .await?;
    let alert_cards = sqlx::query_as(
        "SELECT DISTINCT w.id AS widget_id, w.tab_id FROM widgets w \
         JOIN alerts a ON a.widget_id = w.id \
         WHERE w.dashboard_id IN (SELECT value FROM json_each(?)) ORDER BY w.id",
    )
    .bind(&ids)
    .fetch_all(conn)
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
