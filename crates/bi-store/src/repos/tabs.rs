//! A dashboard has no tabs or at least two, with every widget assigned.
//! Take the write lock before checking access or reading tabs so neither
//! decision can go stale before the change commits.
//! The schema enforces name length and uniqueness within a dashboard.

use sqlx::{Sqlite, SqliteConnection, SqliteExecutor, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::models::Tab;
use crate::repos::{arrangement, permissions, widgets};

/// Why a tab or card change failed.
#[derive(Debug, thiserror::Error)]
pub enum TabError {
    /// A tab or arrangement rule failed. The reason is for logs only.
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
pub async fn list<'e>(
    pool: impl SqliteExecutor<'e>,
    dashboard_id: i64,
) -> Result<Vec<Tab>, StoreError> {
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

pub(super) async fn begin_at(
    pool: &SqlitePool,
    revision: i64,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    let mut tx = widgets::begin_save(pool).await?;
    permissions::require_revision(&mut tx, revision).await?;
    Ok(tx)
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
    let tx = widgets::begin_save(pool).await?;
    add_in_tx(tx, dashboard_id, name, first_name).await
}

pub async fn add_at(
    pool: &SqlitePool,
    dashboard_id: i64,
    name: &str,
    first_name: Option<&str>,
    revision: i64,
) -> Result<Tab, TabError> {
    let tx = begin_at(pool, revision).await?;
    add_in_tx(tx, dashboard_id, name, first_name).await
}

async fn add_in_tx(
    mut tx: Transaction<'static, Sqlite>,
    dashboard_id: i64,
    name: &str,
    first_name: Option<&str>,
) -> Result<Tab, TabError> {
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
    update_in_tx(widgets::begin_save(pool).await?, id, name, position).await
}

pub async fn update_at(
    pool: &SqlitePool,
    id: i64,
    name: &str,
    position: usize,
    revision: i64,
) -> Result<Tab, StoreError> {
    update_in_tx(begin_at(pool, revision).await?, id, name, position).await
}

async fn update_in_tx(
    mut tx: Transaction<'static, Sqlite>,
    id: i64,
    name: &str,
    position: usize,
) -> Result<Tab, StoreError> {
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
    delete_in_tx(widgets::begin_save(pool).await?, id, move_to).await
}

pub async fn delete_at(
    pool: &SqlitePool,
    id: i64,
    move_to: Option<i64>,
    revision: i64,
) -> Result<i64, TabError> {
    delete_in_tx(begin_at(pool, revision).await?, id, move_to).await
}

async fn delete_in_tx(
    mut tx: Transaction<'static, Sqlite>,
    id: i64,
    move_to: Option<i64>,
) -> Result<i64, TabError> {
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

/// Check membership inside the widget write transaction to prevent a concurrent tab change.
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

/// Append after the target’s last position, preserving source order.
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
