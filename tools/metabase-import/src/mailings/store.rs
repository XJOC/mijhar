//! What alerts and reports read from mijhar, and writing them with
//! `--apply`, after the dashboards.

use std::collections::HashMap;

use bi_store::StoreError;
use bi_store::json_fields::PublicFilters;
use bi_store::repos::alerts::{self, AlertInput};
use bi_store::repos::reports::{self, ReportInput};
use bi_store::repos::{dashboards, folders, users, widgets};
use sqlx::SqlitePool;
use sqlx::types::chrono::NaiveDateTime;

use super::board::{Board, BoardWidget, ExportBoard, Key};
use super::{Mailed, State};
use crate::store::{StoreStepError, root_of};

/// The users, the alerts and reports there are, and the export's dashboards
/// that mijhar already holds.
pub(crate) async fn state(
    pool: &SqlitePool,
    exported: &[ExportBoard],
) -> Result<State, StoreStepError> {
    let mut boards = HashMap::new();
    for export in exported {
        if let Some(held) = board(pool, &export.key).await? {
            boards.insert(export.key.clone(), held);
        }
    }
    Ok(State {
        boards,
        users: users::list(pool).await?,
        alerts: alerts::list(pool, None).await?,
        reports: reports::list(pool).await?,
    })
}

/// The first dashboard with the title in the first folder with the name.
async fn board(pool: &SqlitePool, key: &Key) -> Result<Option<Board>, StoreError> {
    let (project_id, folder_name, title) = key;
    let tree = folders::tree(pool).await?;
    let Some(root) = root_of(pool, &tree, *project_id).await? else {
        return Ok(None);
    };
    let Some(folder) = tree.children(root).find(|f| &f.name == folder_name) else {
        return Ok(None);
    };
    let held = dashboards::list(pool, folder.id).await?;
    let Some(found) = held.into_iter().find(|d| &d.title == title) else {
        return Ok(None);
    };
    let dashboard = dashboards::get(pool, found.id).await?;
    let widgets = widgets::list(pool, dashboard.id)
        .await?
        .into_iter()
        .filter(|widget| !widget.chart_type.is_text())
        .map(|widget| BoardWidget {
            id: Some(widget.id),
            title: widget.title,
            sql: widget.sql_query,
            chart: widget.chart_type,
            y: widget.visual_config.y,
        })
        .collect();
    Ok(Some(Board {
        id: Some(dashboard.id),
        filters: dashboard.filters,
        widgets,
    }))
}

/// Writes every planned alert and report, paused. Each is one transaction,
/// and a run that stops half way leaves the rest for the next one.
pub(crate) async fn apply(pool: &SqlitePool, mailed: &Mailed) -> Result<(), StoreStepError> {
    // Nothing is planned without an admin to record.
    let Some((creator, _)) = mailed.creator else {
        return Ok(());
    };
    // A paused alert or report has no next time, whatever is given here.
    let no_next = NaiveDateTime::default();
    for alert in &mailed.alerts {
        let held = board(pool, &alert.dashboard).await?;
        let widget_id = held
            .and_then(|board| board.find(&alert.card)?.id)
            .ok_or(StoreError::NotFound)?;
        let input = AlertInput {
            widget_id,
            name: alert.name.clone(),
            value: alert.value.clone(),
            op: alert.op,
            limit: alert.limit.clone(),
            filters: PublicFilters::default(),
            frequency: alert.frequency,
            hour: alert.hour,
            repeat: alert.repeat,
            paused: true,
            next_check_at: no_next,
            recipients: alert.recipients.clone(),
        };
        alerts::create(pool, &input, creator).await?;
    }
    for report in &mailed.reports {
        let held = board(pool, &report.dashboard).await?;
        let dashboard_id = held
            .and_then(|board| board.id)
            .ok_or(StoreError::NotFound)?;
        let input = ReportInput {
            dashboard_id,
            name: report.name.clone(),
            cadence: report.cadence,
            weekdays: report.weekdays,
            month_day: report.month_day,
            hour: report.hour,
            filters: report.filters.clone(),
            hidden_widgets: Vec::new(),
            paused: true,
            next_run_at: no_next,
            recipients: report.recipients.clone(),
        };
        reports::create(pool, &input, creator).await?;
    }
    Ok(())
}
