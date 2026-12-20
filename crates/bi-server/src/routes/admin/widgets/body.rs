//! A card as the routes answer it.

use bi_store::builder::BuilderDef;
use bi_store::json_fields::{BoardLink, VisualConfig};
use bi_store::models::{ChartType, Widget};
use serde::Serialize;

use crate::rbac::Reader;
use crate::routes::drill;

#[derive(Debug, Serialize)]
pub struct WidgetBody {
    id: i64,
    dashboard_id: i64,
    /// `null` on a dashboard without tabs.
    tab_id: Option<i64>,
    title: String,
    chart_type: ChartType,
    /// Only signed dashboard reads resolve a placement.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    shared_metric: bool,
    /// For admins, and builders who use the card's database. The field is left
    /// out, not `null`, for everyone else.
    #[serde(skip_serializing_if = "Option::is_none")]
    sql_query: Option<String>,
    /// The text of a text or heading card, for everyone who opens the
    /// dashboard; `null` for every other type.
    body: Option<String>,
    visual_config: VisualConfig,
    /// As `sql_query`: left out for everyone else. The inner `None` is a card
    /// without a rows source, written as `null`.
    #[serde(skip_serializing_if = "Option::is_none")]
    rows_sql: Option<Option<String>>,
    /// Whether a click on a mark can open rows: a rows source exists and the
    /// card's click setting is not `off`. Everyone who opens the board gets
    /// it, so the browser decides what is clickable without the SQL.
    rows: bool,
    position: i64,
    width: i64,
    height: i64,
    /// The card's cell on the four columns, both `null` until its tab is
    /// arranged.
    col: Option<i64>,
    row: Option<i64>,
    /// Text and heading cards have no source. A shared metric keeps it private.
    project_id: Option<i64>,
    /// For admins and those who build here: the definition, or `null` for a
    /// SQL card. The field is left out, not `null`, for everyone else.
    #[serde(skip_serializing_if = "Option::is_none")]
    builder: Option<Option<BuilderDef>>,
    /// The saved question the card shows; `null` for a card with content of
    /// its own.
    question: Option<CardQuestion>,
    /// For a builder who is not an admin: an alert keeps them off the card.
    #[serde(skip_serializing_if = "Option::is_none")]
    locked: Option<bool>,
    /// Admins only, on cards that run a query: how many alerts the card has.
    #[serde(skip_serializing_if = "Option::is_none")]
    alerts: Option<CardAlerts>,
}

#[derive(Debug, Clone, Copy, Serialize)]
struct CardQuestion {
    id: i64,
    /// The reader sees the question's folder, and so may open its page.
    open: bool,
}

/// What the dashboard shows beside a card that has alerts.
#[derive(Debug, Clone, Copy, Default, Serialize)]
pub struct CardAlerts {
    count: i64,
    met: i64,
    failed: i64,
}

impl From<bi_store::repos::alerts::CardAlerts> for CardAlerts {
    fn from(found: bi_store::repos::alerts::CardAlerts) -> Self {
        Self {
            count: found.count,
            met: found.met,
            failed: found.failed,
        }
    }
}

impl WidgetBody {
    /// The builder definition is for whoever builds on its dashboard; the SQL
    /// only for those `reads_sql` says read it (`rbac::reads_sql`). `sees`
    /// says whether the reader sees a folder.
    pub fn new(
        mut widget: Widget,
        reader: Reader,
        reads_sql: bool,
        sees: impl Fn(i64) -> bool,
    ) -> Self {
        // Only a board-specific access check can release a destination.
        widget.visual_config.board_link = None;
        let show_builder = reader != Reader::Viewer
            && (reads_sql
                || crate::rbac::structured_card(
                    widget.builder.as_ref(),
                    widget.rows_sql.is_some(),
                ));
        let rows = drill::rows_source(&widget).is_some();
        Self {
            id: widget.id,
            dashboard_id: widget.dashboard_id,
            tab_id: widget.tab_id,
            title: widget.title,
            chart_type: widget.chart_type,
            shared_metric: false,
            sql_query: reads_sql.then_some(widget.sql_query),
            body: widget.body,
            rows,
            rows_sql: reads_sql.then_some(widget.rows_sql),
            visual_config: widget.visual_config,
            position: widget.position,
            width: widget.width,
            height: widget.height,
            col: widget.place.map(|place| place.col),
            row: widget.place.map(|place| place.row),
            project_id: widget.project_id,
            builder: show_builder.then_some(widget.builder),
            question: widget.question.map(|question| CardQuestion {
                id: question.id,
                open: sees(question.folder_id),
            }),
            locked: None,
            alerts: None,
        }
    }

    /// Even authors manage the source through the catalog, never through a placement.
    pub(in crate::routes) fn shared_metric(widget: Widget) -> Self {
        Self {
            shared_metric: true,
            project_id: None,
            question: None,
            rows: false,
            ..Self::new(widget, Reader::Viewer, false, |_| false)
        }
    }

    pub(in crate::routes) fn with_board_link(mut self, link: Option<BoardLink>) -> Self {
        self.visual_config.board_link = link;
        self
    }

    /// Says whether something locks the card for the builder who reads it.
    pub fn with_lock(mut self, locked: bool) -> Self {
        self.locked = Some(locked);
        self
    }

    pub fn id(&self) -> i64 {
        self.id
    }

    /// Fills the alert counts of a card that runs a query; `found` is the
    /// dashboard's counts, and a card with none has zeros.
    pub fn with_alerts(mut self, found: &[bi_store::repos::alerts::CardAlerts]) -> Self {
        if !self.chart_type.is_text() {
            let own = found.iter().find(|c| c.widget_id == self.id);
            self.alerts = Some(own.map_or_else(CardAlerts::default, |c| (*c).into()));
        }
        self
    }
}
