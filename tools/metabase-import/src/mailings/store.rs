//! What alerts and reports read from mijhar, and writing them with
//! `--apply`, after the dashboards.

use std::collections::{HashMap, HashSet};

use bi_store::StoreError;
use bi_store::json_fields::PublicFilters;
use bi_store::repos::alerts::{self, AlertInput};
use bi_store::repos::reports::{self, ReportInput};
use bi_store::repos::{dashboards, folders, public_links, trash, users, widgets};
use sqlx::SqlitePool;
use sqlx::types::chrono::NaiveDateTime;

use super::board::{Board, BoardWidget, ExportBoard, Key};
use super::{Mailed, Protection, State};
use crate::store::{StoreStepError, paths};

/// The users, the alerts and reports there are, and the export's dashboards
/// that mijhar already holds.
pub(crate) async fn state(
    pool: &SqlitePool,
    exported: &[ExportBoard],
) -> Result<State, StoreStepError> {
    let mut boards = HashMap::new();
    let mut trashed = HashSet::new();
    let in_trash = trashed_keys(pool).await?;
    for export in exported {
        if boards.contains_key(&export.key) {
            continue;
        }
        if let Some(held) = board(pool, &export.key).await? {
            boards.insert(export.key.clone(), held);
        } else if in_trash.contains(&export.key) {
            trashed.insert(export.key.clone());
        }
    }
    let unshareable = unshareable_boards(pool, &boards).await?;
    let users = users::list(pool).await?;
    let mut state = State {
        boards,
        trashed,
        unshareable,
        users,
        alerts: alerts::list(pool, None).await?,
        reports: reports::list(pool).await?,
        alerts_held: held(alerts::count(pool).await?),
        reports_held: held(reports::count(pool).await?),
        protection: Protection::default(),
    };
    // Nothing is planned without an admin, so there is nothing to refuse.
    if let Some(admin) = state.creator().map(|user| user.id) {
        state.protection = protection(pool, admin).await?;
    }
    Ok(state)
}

async fn protection(pool: &SqlitePool, admin: i64) -> Result<Protection, StoreError> {
    let mut tx = pool.begin().await?;
    let protection = Protection::read(&mut tx, admin).await?;
    tx.commit().await?;
    Ok(protection)
}

/// Check the matched boards in one read snapshot. Only a refusal of the
/// pin is a skip. Missing records and unreadable definitions remain errors.
async fn unshareable_boards(
    pool: &SqlitePool,
    boards: &HashMap<Key, Board>,
) -> Result<HashSet<i64>, StoreError> {
    let mut blocked = HashSet::new();
    if boards.is_empty() {
        return Ok(blocked);
    }
    let mut tx = pool.begin().await?;
    for id in boards.values().filter_map(|board| board.id) {
        match public_links::require_shareable(&mut tx, id).await {
            Ok(()) => {}
            Err(StoreError::InvalidInput) => {
                blocked.insert(id);
            }
            Err(error) => return Err(error),
        }
    }
    tx.commit().await?;
    Ok(blocked)
}

/// The folder path and title of every dashboard in the trash.
async fn trashed_keys(pool: &SqlitePool) -> Result<HashSet<Key>, StoreError> {
    let tree = folders::tree(pool).await?;
    let titles = trash::dashboard_titles(pool).await?;
    let keys = paths(&tree).into_iter().flat_map(|(path, folder)| {
        let held = titles.iter().filter(move |(id, _)| *id == folder);
        held.map(move |(_, title)| (path.clone(), title.clone()))
    });
    Ok(keys.collect())
}

fn held(count: i64) -> usize {
    usize::try_from(count).unwrap_or(usize::MAX)
}

/// The first dashboard with the title in a folder at the path.
async fn board(pool: &SqlitePool, key: &Key) -> Result<Option<Board>, StoreError> {
    let (path, title) = key;
    let tree = folders::tree(pool).await?;
    let mut found = None;
    for (_, folder) in paths(&tree).into_iter().filter(|(at, _)| at == path) {
        let held = dashboards::list(pool, folder).await?;
        found = held.into_iter().find(|d| &d.title == title);
        if found.is_some() {
            break;
        }
    }
    let Some(found) = found else {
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
