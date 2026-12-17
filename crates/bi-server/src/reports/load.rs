//! The cards a report sends, in the order the dashboard shows them. A card
//! left out of the report, and a text card, are not here; a card added to
//! the dashboard later is.

use bi_store::models::{ChartType, Dashboard};
use bi_store::repos::{dashboards, tabs, widgets};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::rbac::content::unprotected_dashboard;
use crate::routes::access::project_name;
use crate::routes::card::Card;

/// One piece of the message, before its rows are read.
#[derive(Debug)]
pub(crate) enum Item {
    Heading(String),
    /// A card, by its place in `Loaded::cards`.
    Card(usize),
}

#[derive(Debug)]
pub(crate) struct Loaded {
    pub dashboard: Dashboard,
    pub(super) revision: i64,
    /// The name of the project the dashboard is in.
    pub project_name: String,
    /// The cards that run a query, each with its database.
    pub cards: Vec<Card>,
    pub items: Vec<Item>,
}

impl Loaded {
    pub(crate) async fn revision(pool: &SqlitePool) -> Result<i64, AppError> {
        Ok(
            sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
                .fetch_one(pool)
                .await
                .map_err(bi_store::StoreError::from)?,
        )
    }

    pub(crate) async fn check(
        pool: &SqlitePool,
        dashboard: i64,
        revision: i64,
    ) -> Result<(), AppError> {
        if !unprotected_dashboard(pool, dashboard).await? || Self::revision(pool).await? != revision
        {
            return Err(AppError::Forbidden);
        }
        Ok(())
    }

    pub(super) async fn unchanged(&self, pool: &SqlitePool) -> Result<(), AppError> {
        if Self::revision(pool).await? != self.revision {
            return Err(AppError::Forbidden);
        }
        Ok(())
    }

    pub(crate) async fn recheck(&self, pool: &SqlitePool) -> Result<(), AppError> {
        Self::check(pool, self.dashboard.id, self.revision).await
    }
}

/// A missing dashboard is `NotFound`. `hidden` are ids of cards to leave out.
pub(crate) async fn load(
    pool: &SqlitePool,
    dashboard_id: i64,
    hidden: &[i64],
) -> Result<Loaded, AppError> {
    let revision = Loaded::revision(pool).await?;
    Loaded::check(pool, dashboard_id, revision).await?;
    let dashboard = dashboards::get(pool, dashboard_id).await?;
    let mut found = widgets::list(pool, dashboard_id).await?;
    // Tabs come in their own order, and a card of no tab comes first.
    let tab_order = tabs::list(pool, dashboard_id).await?;
    let place = |tab: Option<i64>| {
        tab.and_then(|id| tab_order.iter().position(|t| t.id == id))
            .map_or(0, |at| at + 1)
    };
    found.sort_by_key(|w| (place(w.tab_id), w.position, w.id));
    let mut cards = Vec::new();
    let mut items = Vec::new();
    for widget in found.iter().filter(|w| !hidden.contains(&w.id)) {
        match widget.chart_type {
            ChartType::Text => {}
            ChartType::Heading => {
                let text = widget.body.as_deref().unwrap_or(&widget.title);
                items.push(Item::Heading(text.to_owned()));
            }
            _ => {
                items.push(Item::Card(cards.len()));
                cards.push(Card::load(pool, widget.id).await?);
            }
        }
    }
    let loaded = Loaded {
        revision,
        project_name: project_name(pool, dashboard.folder_id).await?,
        dashboard,
        cards,
        items,
    };
    loaded.recheck(pool).await?;
    Ok(loaded)
}
