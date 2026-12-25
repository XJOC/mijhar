//! A copy of a board: all it holds, read in one place, so that what was checked
//! can be compared with what is there when the new rows are written.

use std::collections::BTreeMap;

use sqlx::SqliteConnection;

use super::{DashboardInput, get, insert};
use crate::error::StoreError;
use crate::json_fields::DashboardFilter;
use crate::models::{Dashboard, Tab, Widget};
use crate::repos::arrangement::Spot;
use crate::repos::catalog::{self, Metric, MetricUse};
use crate::repos::questions;
use crate::repos::tabs::{self, TabError};
use crate::repos::widgets::{self, WidgetInput};

/// Public links, alerts, reports, favorites and views are not part of it.
#[derive(Debug, PartialEq)]
pub struct BoardContent {
    pub board: Dashboard,
    pub tabs: Vec<Tab>,
    /// With their builder definitions.
    pub cards: Vec<Widget>,
    pub metric_uses: Vec<MetricUse>,
    /// Of the saved questions on the cards; `cards` carries their other fields.
    pub question_filters: BTreeMap<i64, Vec<DashboardFilter>>,
}

/// The approval a metric card of the copy is placed under.
#[derive(Debug, Clone)]
pub struct MetricCopy {
    pub metric: Metric,
    pub model_revision: i64,
}

impl BoardContent {
    pub async fn read(conn: &mut SqliteConnection, id: i64) -> Result<Self, StoreError> {
        let board = get(&mut *conn, id).await?;
        let tabs = tabs::list(&mut *conn, id).await?;
        let cards = widgets::list_with_builder(&mut *conn, id).await?;
        let mut metric_uses = Vec::new();
        let mut question_filters = BTreeMap::new();
        for card in &cards {
            metric_uses.extend(catalog::metric_use_in(conn, card.id).await?);
            if let Some(saved) = card.question {
                let question = questions::get(&mut *conn, saved.id).await?;
                question_filters.insert(saved.id, question.filters);
            }
        }
        Ok(Self {
            board,
            tabs,
            cards,
            metric_uses,
            question_filters,
        })
    }

    /// Writes the copy into `folder_id` and returns its id. A card with content
    /// of its own gets its own again; one of a saved question or a metric shows
    /// the same one. `metrics` must cover every metric on the board. The caller
    /// holds the write lock in a transaction it rolls back on an error.
    pub async fn copy_into(
        &self,
        conn: &mut SqliteConnection,
        folder_id: i64,
        title: &str,
        metrics: &[MetricCopy],
    ) -> Result<i64, TabError> {
        let input = DashboardInput {
            title: title.to_owned(),
            description: self.board.description.clone(),
            filters: self.board.filters.clone(),
        };
        let board: Dashboard = insert(&mut *conn, folder_id, &input).await?.try_into()?;
        let tab_ids = self.copy_tabs(conn, board.id).await?;
        for card in &self.cards {
            let tab_id = card.tab_id.and_then(|old| tab_ids.get(&old).copied());
            let input = card_input(card, tab_id);
            let spot = Spot {
                place: card.place,
                position: card.position,
            };
            let Some(used) = self.metric_uses.iter().find(|u| u.widget_id == card.id) else {
                widgets::insert(conn, board.id, &input, spot).await?;
                continue;
            };
            let approved = metrics
                .iter()
                .find(|copy| copy.metric.id == used.metric_id)
                .ok_or(StoreError::Conflict)?;
            catalog::place_metric(
                conn,
                board.id,
                &input,
                Some(spot),
                (&approved.metric, approved.model_revision),
                &used.bindings,
            )
            .await?;
        }
        Ok(board.id)
    }

    /// The new tab of each old one, under the same names and in the same order.
    async fn copy_tabs(
        &self,
        conn: &mut SqliteConnection,
        dashboard_id: i64,
    ) -> Result<BTreeMap<i64, i64>, TabError> {
        if self.tabs.is_empty() {
            return Ok(BTreeMap::new());
        }
        let names: Vec<&str> = self.tabs.iter().map(|tab| tab.name.as_str()).collect();
        let ids = tabs::insert_all(conn, dashboard_id, &names).await?;
        Ok(self.tabs.iter().map(|tab| tab.id).zip(ids).collect())
    }
}

fn card_input(card: &Widget, tab_id: Option<i64>) -> WidgetInput {
    WidgetInput {
        question_id: card.question.map(|saved| saved.id),
        tab_id,
        title: card.title.clone(),
        chart_type: card.chart_type,
        sql_query: card.sql_query.clone(),
        body: card.body.clone(),
        visual_config: card.visual_config.clone(),
        rows_sql: card.rows_sql.clone(),
        position: card.position,
        width: card.width,
        height: card.height,
        project_id: card.project_id,
        builder: card.builder.clone(),
    }
}
