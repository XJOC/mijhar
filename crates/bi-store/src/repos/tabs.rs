//! Dashboard tabs and the one rule that governs them: a dashboard has no
//! tabs or two or more, and on a dashboard with tabs no widget is outside
//! them. Every operation keeps that true in a single transaction, so this
//! file is the only writer of `dashboard_tabs` and of the tab a widget is in
//! when a tab changes. Adding and deleting take the write lock before
//! reading the current tabs so a pending writer cannot invalidate that read.
//!
//! A name's length (1 to 60) and its uniqueness within a dashboard are the
//! schema's checks; callers validate the length first to answer with a clear
//! code, and a repeated name is `StoreError::Conflict`.

use sqlx::{SqliteConnection, SqlitePool};

use crate::error::StoreError;
use crate::models::Tab;
use crate::repos::{arrangement, widgets};

/// Why a change to a dashboard's tabs, or to a card on one of them, did not
/// happen.
#[derive(Debug, thiserror::Error)]
pub enum TabError {
    /// The request is well formed but breaks the tabs rule, or a rule of
    /// `repos::arrangement`. Nothing was written. The text says which part,
    /// for the log.
    #[error("breaks a board rule: {0}")]
    Refused(&'static str),
    #[error(transparent)]
    Store(#[from] StoreError),
}

impl From<sqlx::Error> for TabError {
    fn from(err: sqlx::Error) -> Self {
        Self::Store(err.into())
    }
}

/// The tabs of one dashboard in display order.
pub async fn list(pool: &SqlitePool, dashboard_id: i64) -> Result<Vec<Tab>, StoreError> {
    let tabs =
        sqlx::query_as("SELECT * FROM dashboard_tabs WHERE dashboard_id = ? ORDER BY position, id")
            .bind(dashboard_id)
            .fetch_all(pool)
            .await?;
    Ok(tabs)
}

/// The dashboard a tab is on, for the permission check. A missing tab is
/// `NotFound`.
pub async fn dashboard_of(pool: &SqlitePool, id: i64) -> Result<i64, StoreError> {
    let found: Option<i64> =
        sqlx::query_scalar("SELECT dashboard_id FROM dashboard_tabs WHERE id = ?")
            .bind(id)
            .fetch_optional(pool)
            .await?;
    found.ok_or(StoreError::NotFound)
}

/// Adds a tab at the end of a dashboard that has tabs. On a dashboard
/// without tabs it makes two together: `first_name` first, taking every
/// widget the dashboard has, then `name`. The tab returned is `name`'s.
///
/// `first_name` is required without tabs and refused with them. A missing
/// dashboard is `NotFound`, a repeated name `Conflict`.
pub async fn add(
    pool: &SqlitePool,
    dashboard_id: i64,
    name: &str,
    first_name: Option<&str>,
) -> Result<Tab, TabError> {
    let mut tx = widgets::begin_save(pool).await?;
    let found: Option<i64> = sqlx::query_scalar("SELECT id FROM dashboards WHERE id = ?")
        .bind(dashboard_id)
        .fetch_optional(&mut *tx)
        .await?;
    found.ok_or(StoreError::NotFound)?;
    let existing = ids_in_order(&mut tx, dashboard_id).await?.len();
    let created = match (existing, first_name) {
        (0, Some(first)) => {
            let first = insert(&mut tx, dashboard_id, first, 0).await?;
            sqlx::query("UPDATE widgets SET tab_id = ? WHERE dashboard_id = ?")
                .bind(first.id)
                .bind(dashboard_id)
                .execute(&mut *tx)
                .await?;
            insert(&mut tx, dashboard_id, name, 1).await?
        }
        (0, None) => {
            return Err(TabError::Refused(
                "a dashboard without tabs needs the name of its first tab",
            ));
        }
        (_, Some(_)) => {
            return Err(TabError::Refused(
                "a dashboard with tabs has a first tab already",
            ));
        }
        (_, None) => {
            let next: i64 = sqlx::query_scalar(
                "SELECT COALESCE(MAX(position) + 1, 0) FROM dashboard_tabs WHERE dashboard_id = ?",
            )
            .bind(dashboard_id)
            .fetch_one(&mut *tx)
            .await?;
            insert(&mut tx, dashboard_id, name, next).await?
        }
    };
    tx.commit().await?;
    Ok(created)
}

/// Renames a tab and moves it to `position` (counted from 0; past the end
/// means the end). The dashboard's other tabs are numbered around it.
/// A missing tab is `NotFound`, a name another tab of the dashboard has
/// `Conflict`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    name: &str,
    position: usize,
) -> Result<Tab, StoreError> {
    let mut tx = pool.begin().await?;
    let dashboard_id: Option<i64> = sqlx::query_scalar(
        "UPDATE dashboard_tabs SET name = ? WHERE id = ? RETURNING dashboard_id",
    )
    .bind(name)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    let dashboard_id = dashboard_id.ok_or(StoreError::NotFound)?;
    let mut order = ids_in_order(&mut tx, dashboard_id).await?;
    order.retain(|other| *other != id);
    order.insert(position.min(order.len()), id);
    renumber(&mut tx, &order).await?;
    let tab = sqlx::query_as("SELECT * FROM dashboard_tabs WHERE id = ?")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(tab)
}

/// Deletes a tab and returns the id of its dashboard. With `move_to` its
/// widgets go to the end of that tab first, in the order they had (each in a
/// new row there when that tab is arranged); without
/// it they are deleted with it. Of two tabs, the other goes too and its
/// widgets stay with no tab. `move_to` must be another tab of the same
/// dashboard, or the call is `Refused`.
pub async fn delete(pool: &SqlitePool, id: i64, move_to: Option<i64>) -> Result<i64, TabError> {
    let mut tx = widgets::begin_save(pool).await?;
    let tab: Option<Tab> = sqlx::query_as("SELECT * FROM dashboard_tabs WHERE id = ?")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;
    let tab = tab.ok_or(StoreError::NotFound)?;
    if let Some(target) = move_to {
        move_widgets(&mut tx, &tab, target).await?;
    }
    sqlx::query("DELETE FROM dashboard_tabs WHERE id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    match ids_in_order(&mut tx, tab.dashboard_id).await?.as_slice() {
        [only] => {
            // One tab alone is no tab: the dashboard goes back to having none.
            sqlx::query("UPDATE widgets SET tab_id = NULL WHERE tab_id = ?")
                .bind(only)
                .execute(&mut *tx)
                .await?;
            sqlx::query("DELETE FROM dashboard_tabs WHERE id = ?")
                .bind(only)
                .execute(&mut *tx)
                .await?;
        }
        rest => renumber(&mut tx, rest).await?,
    }
    tx.commit().await?;
    Ok(tab.dashboard_id)
}

/// Checks the tab a widget is saved with against the dashboard's tabs: one
/// of them when it has tabs, none when it has none. It reads on the
/// connection of the transaction that saves the widget, so a change to the
/// tabs cannot come between the check and the save.
pub(crate) async fn check_card_tab(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    tab_id: Option<i64>,
) -> Result<(), TabError> {
    let tabs = ids_in_order(conn, dashboard_id).await?;
    match (tabs.is_empty(), tab_id) {
        (true, None) => Ok(()),
        (true, Some(_)) => Err(TabError::Refused("the dashboard has no tabs")),
        (false, None) => Err(TabError::Refused(
            "a widget of a dashboard with tabs belongs to one of them",
        )),
        (false, Some(id)) if tabs.contains(&id) => Ok(()),
        (false, Some(_)) => Err(TabError::Refused(
            "the tab is not a tab of the widget's dashboard",
        )),
    }
}

/// Creates the tabs of a dashboard that has none yet, in the order given,
/// and returns their ids in that order. Fewer than two is `Refused`: the
/// rule is none or two or more. Callers put the cards in them in the same
/// transaction.
pub(crate) async fn insert_all(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    names: &[&str],
) -> Result<Vec<i64>, TabError> {
    if names.len() < 2 {
        return Err(TabError::Refused("a dashboard has no tabs or two or more"));
    }
    let mut ids = Vec::with_capacity(names.len());
    for (position, name) in (0_i64..).zip(names) {
        ids.push(insert(conn, dashboard_id, name, position).await?.id);
    }
    Ok(ids)
}

async fn insert(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    name: &str,
    position: i64,
) -> Result<Tab, StoreError> {
    let tab = sqlx::query_as(
        "INSERT INTO dashboard_tabs (dashboard_id, name, position) VALUES (?, ?, ?) RETURNING *",
    )
    .bind(dashboard_id)
    .bind(name)
    .bind(position)
    .fetch_one(conn)
    .await?;
    Ok(tab)
}

async fn ids_in_order(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
) -> Result<Vec<i64>, StoreError> {
    let ids = sqlx::query_scalar(
        "SELECT id FROM dashboard_tabs WHERE dashboard_id = ? ORDER BY position, id",
    )
    .bind(dashboard_id)
    .fetch_all(conn)
    .await?;
    Ok(ids)
}

/// Numbers the tabs 0, 1, 2 in the order given.
async fn renumber(conn: &mut SqliteConnection, order: &[i64]) -> Result<(), StoreError> {
    for (position, id) in (0_i64..).zip(order) {
        sqlx::query("UPDATE dashboard_tabs SET position = ? WHERE id = ?")
            .bind(position)
            .bind(id)
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

/// Moves every widget of `tab` to the end of `target`, keeping their order.
/// Widget positions order a whole dashboard, so "the end" is after the
/// largest position among the target's widgets.
async fn move_widgets(conn: &mut SqliteConnection, tab: &Tab, target: i64) -> Result<(), TabError> {
    let sibling: Option<i64> =
        sqlx::query_scalar("SELECT id FROM dashboard_tabs WHERE id = ? AND dashboard_id = ?")
            .bind(target)
            .bind(tab.dashboard_id)
            .fetch_optional(&mut *conn)
            .await?;
    if target == tab.id || sibling.is_none() {
        return Err(TabError::Refused(
            "widgets can only move to another tab of the same dashboard",
        ));
    }
    let mut end = arrangement::tab_end(conn, tab.dashboard_id, Some(target)).await?;
    let after_last = end.position;
    let moving: Vec<(i64, i64)> =
        sqlx::query_as("SELECT id, height FROM widgets WHERE tab_id = ? ORDER BY position, id")
            .bind(tab.id)
            .fetch_all(&mut *conn)
            .await?;
    for (offset, (widget, height)) in (0_i64..).zip(moving) {
        let spot = end.arrive(height, after_last.saturating_add(offset))?;
        sqlx::query(
            "UPDATE widgets SET tab_id = ?, position = ?, grid_col = ?, grid_row = ? WHERE id = ?",
        )
        .bind(target)
        .bind(spot.position)
        .bind(spot.place.map(|place| place.col))
        .bind(spot.place.map(|place| place.row))
        .bind(widget)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}
