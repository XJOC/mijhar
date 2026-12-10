//! What a run or a group of runs shows of its database and its card. The
//! columns and the joins that fill them are written once, here.

use sqlx::FromRow;
use sqlx::types::chrono::NaiveDateTime;

use crate::models::{ChartType, QueryStatus};

/// Selected beside the rows of a run or a group, from `projects p`,
/// `widgets w`, `questions q`, `dashboards d` and `folders f`. They are the
/// columns of the `cards` view, written out: a view with a join of its own on
/// the right of a `LEFT JOIN` is built whole for every read.
pub(super) const CARD_COLUMNS: &str = "p.id AS project_id, p.name AS project_name, \
     p.query_timeout_ms, w.id AS card_id, \
     COALESCE(q.title, '') AS card_title, \
     COALESCE(w.text_kind, q.chart_type) AS chart_type, w.dashboard_id, \
     d.title AS dashboard_title, f.name AS folder_name, \
     MAX(w.updated_at, COALESCE(q.updated_at, w.updated_at)) AS card_updated_at";

/// The card's question, dashboard and folder, after `LEFT JOIN widgets w`.
pub(super) const CARD_JOINS: &str = " LEFT JOIN questions q ON q.id = w.question_id \
     LEFT JOIN dashboards d ON d.id = w.dashboard_id \
     LEFT JOIN folders f ON f.id = d.folder_id";

/// One tick of a run strip.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct Tick {
    pub id: i64,
    pub created_at: NaiveDateTime,
    pub status: QueryStatus,
    pub duration_ms: i64,
}

/// A database, with the timeout its runs are measured against.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct DatabaseRef {
    pub project_id: i64,
    pub project_name: String,
    pub query_timeout_ms: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CardRef {
    pub id: i64,
    pub title: String,
    pub chart_type: ChartType,
    pub dashboard_id: i64,
    pub dashboard_title: String,
    pub folder_name: String,
    pub updated_at: NaiveDateTime,
}

/// The card columns as a left join gives them: all there, or all `NULL`.
#[derive(Debug, Clone, FromRow)]
pub struct CardColumns {
    card_id: Option<i64>,
    card_title: Option<String>,
    chart_type: Option<ChartType>,
    dashboard_id: Option<i64>,
    dashboard_title: Option<String>,
    folder_name: Option<String>,
    card_updated_at: Option<NaiveDateTime>,
}

impl CardColumns {
    pub(super) fn id(&self) -> Option<i64> {
        self.card_id
    }

    pub fn card(self) -> Option<CardRef> {
        Some(CardRef {
            id: self.card_id?,
            title: self.card_title?,
            chart_type: self.chart_type?,
            dashboard_id: self.dashboard_id?,
            dashboard_title: self.dashboard_title?,
            folder_name: self.folder_name?,
            updated_at: self.card_updated_at?,
        })
    }
}
