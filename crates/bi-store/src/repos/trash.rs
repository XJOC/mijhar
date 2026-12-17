//! The trash (plan 2.37): dashboards and saved questions that were deleted and
//! may come back. Every other read goes through the views `dashboards` and
//! `questions`, which leave these out, so this file reads the tables under
//! them. Who may move, restore or delete one is the caller's to say.

use std::future::poll_fn;

use serde::{Deserialize, Serialize};
use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, Sqlite, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::json_fields;
use crate::repos::locks::{AlertCard, DashboardLocks};
use crate::repos::permissions::require_revision;
use crate::repos::widgets::begin_save;

/// What the trash holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Dashboard,
    Question,
}

/// One entry of the trash.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub kind: Kind,
    pub id: i64,
    pub folder_id: i64,
    pub title: String,
    pub trashed_at: NaiveDateTime,
    /// What holds the deletion of a dashboard: its public link, its scheduled
    /// report and the alerts on its cards. `sql_databases` is left empty, as
    /// SQL holds no deletion. A question here has no card, so nothing holds it.
    pub locks: DashboardLocks,
}

#[derive(FromRow)]
struct EntryRow {
    kind: Kind,
    id: i64,
    folder_id: i64,
    title: String,
    trashed_at: NaiveDateTime,
    public_link: bool,
    schedule: bool,
    /// `[widget_id, tab_id]` pairs.
    alert_cards: String,
}

impl TryFrom<EntryRow> for Entry {
    type Error = StoreError;

    fn try_from(row: EntryRow) -> Result<Self, StoreError> {
        let alert_cards: Vec<(i64, Option<i64>)> = json_fields::decode(&row.alert_cards)?;
        Ok(Self {
            kind: row.kind,
            id: row.id,
            folder_id: row.folder_id,
            title: row.title,
            trashed_at: row.trashed_at,
            locks: DashboardLocks {
                public_link: row.public_link,
                schedule: row.schedule,
                sql_databases: Vec::new(),
                alert_cards: alert_cards
                    .into_iter()
                    .map(|(widget_id, tab_id)| AlertCard { widget_id, tab_id })
                    .collect(),
            },
        })
    }
}

/// Moves a dashboard to the trash. `updated_at` stays, so a restored one is as
/// it was. A missing dashboard, and one there already, is `NotFound`.
pub async fn trash_dashboard(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    trash_dashboard_at(pool, id, access_revision(pool).await?).await
}

/// Move only if the access decision still holds.
pub async fn trash_dashboard_at(
    pool: &SqlitePool,
    id: i64,
    revision: i64,
) -> Result<(), StoreError> {
    let sql = "UPDATE dashboards_all SET trashed_at = datetime('now') \
               WHERE id = ? AND trashed_at IS NULL";
    write_one(pool, id, revision, sql).await
}

/// Moves a saved question to the trash. One that any card shows, on a
/// dashboard in the trash or not, is `QuestionInUse` and nothing changes, so a
/// question in the trash never has a card. A missing question, a card's own
/// and one there already are `NotFound`.
pub async fn trash_question(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    trash_question_at(pool, id, access_revision(pool).await?).await
}

/// The write lock also prevents a card being added between the check and the move.
pub async fn trash_question_at(
    pool: &SqlitePool,
    id: i64,
    revision: i64,
) -> Result<(), StoreError> {
    let mut tx = begin_checked(pool, revision).await?;
    let shown: Option<bool> = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM widgets w WHERE w.question_id = q.id) \
         FROM questions q WHERE q.id = ? AND q.folder_id IS NOT NULL",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    if shown.ok_or(StoreError::NotFound)? {
        return Err(StoreError::QuestionInUse);
    }
    sqlx::query("UPDATE questions_all SET trashed_at = datetime('now') WHERE id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

/// The folder of something in the trash. What is not in the trash is
/// `NotFound`.
pub async fn folder_of(pool: &SqlitePool, kind: Kind, id: i64) -> Result<i64, StoreError> {
    let sql = match kind {
        Kind::Dashboard => {
            "SELECT folder_id FROM dashboards_all WHERE id = ? AND trashed_at IS NOT NULL"
        }
        Kind::Question => {
            "SELECT folder_id FROM questions_all WHERE id = ? AND trashed_at IS NOT NULL"
        }
    };
    let folder = sqlx::query_scalar(sql)
        .bind(id)
        .fetch_optional(pool)
        .await?;
    folder.ok_or(StoreError::NotFound)
}

/// Capture both grants and edit locks before authorizing a write.
/// Delivery checks use the independent access revision.
pub async fn access_revision(pool: &SqlitePool) -> Result<i64, StoreError> {
    Ok(
        sqlx::query_scalar("SELECT write_revision FROM field_state WHERE id = 1")
            .fetch_one(pool)
            .await?,
    )
}

/// Takes it out of the trash, into the folder it was in, as it was. What is
/// not in the trash is `NotFound`.
pub async fn restore(pool: &SqlitePool, kind: Kind, id: i64) -> Result<(), StoreError> {
    restore_at(pool, kind, id, access_revision(pool).await?).await
}

/// Apply the restore only if the access decision still holds.
pub async fn restore_at(
    pool: &SqlitePool,
    kind: Kind,
    id: i64,
    revision: i64,
) -> Result<(), StoreError> {
    let sql = match kind {
        Kind::Dashboard => {
            "UPDATE dashboards_all SET trashed_at = NULL WHERE id = ? AND trashed_at IS NOT NULL"
        }
        Kind::Question => {
            "UPDATE questions_all SET trashed_at = NULL WHERE id = ? AND trashed_at IS NOT NULL"
        }
    };
    write_one(pool, id, revision, sql).await
}

/// Deletes it for good. A dashboard takes its tabs, its cards with their own
/// questions and alerts, its public links, scheduled reports and favorites;
/// the saved questions on its cards stay. What is not in the trash is
/// `NotFound`.
pub async fn purge(pool: &SqlitePool, kind: Kind, id: i64) -> Result<(), StoreError> {
    purge_at(pool, kind, id, access_revision(pool).await?).await
}

/// Apply the purge only if the access decision still holds.
pub async fn purge_at(
    pool: &SqlitePool,
    kind: Kind,
    id: i64,
    revision: i64,
) -> Result<(), StoreError> {
    let sql = match kind {
        Kind::Dashboard => "DELETE FROM dashboards_all WHERE id = ? AND trashed_at IS NOT NULL",
        Kind::Question => "DELETE FROM questions_all WHERE id = ? AND trashed_at IS NOT NULL",
    };
    write_one(pool, id, revision, sql).await
}

/// The newest `limit` entries of the folders, the last trashed first, with
/// what holds each, in one query.
pub async fn list(
    pool: &SqlitePool,
    folder_ids: &[i64],
    limit: i64,
) -> Result<Vec<Entry>, StoreError> {
    list_visible(pool, folder_ids, limit, |_, _| true).await
}

/// Only permitted rows consume the limit, including the caller's overflow row.
pub async fn list_visible(
    pool: &SqlitePool,
    folder_ids: &[i64],
    limit: i64,
    visible: impl Fn(Kind, i64) -> bool,
) -> Result<Vec<Entry>, StoreError> {
    let mut rows = sqlx::query_as::<_, EntryRow>(
        "SELECT 'dashboard' AS kind, d.id, d.folder_id, d.title, d.trashed_at, \
             EXISTS (SELECT 1 FROM public_links p WHERE p.dashboard_id = d.id) AS public_link, \
             EXISTS (SELECT 1 FROM report_schedules s WHERE s.dashboard_id = d.id) AS schedule, \
             (SELECT json_group_array(json_array(w.id, w.tab_id)) FROM widgets w \
               WHERE w.dashboard_id = d.id \
                 AND EXISTS (SELECT 1 FROM alerts a WHERE a.widget_id = w.id)) AS alert_cards \
         FROM dashboards_all d \
         WHERE d.trashed_at IS NOT NULL AND d.folder_id IN (SELECT value FROM json_each(?1)) \
         UNION ALL \
         SELECT 'question', q.id, q.folder_id, q.title, q.trashed_at, 0, 0, '[]' \
         FROM questions_all q \
         WHERE q.trashed_at IS NOT NULL AND q.folder_id IN (SELECT value FROM json_each(?1)) \
         ORDER BY trashed_at DESC, kind, id DESC",
    )
    .bind(json_fields::encode(&folder_ids)?)
    .fetch(pool);
    let limit = usize::try_from(limit).unwrap_or(usize::MAX);
    let mut entries = Vec::new();
    while entries.len() < limit {
        let Some(row) = poll_fn(|cx| rows.as_mut().poll_next(cx)).await else {
            break;
        };
        let row = row?;
        if visible(row.kind, row.id) {
            entries.push(row.try_into()?);
        }
    }
    Ok(entries)
}

/// Include placements on trashed dashboards even if the normal in-use
/// invariant was broken before this database was opened.
pub async fn placements_allowed(
    pool: &SqlitePool,
    question: i64,
    allowed: impl Fn(i64) -> bool,
) -> Result<bool, StoreError> {
    let mut rows = sqlx::query_scalar::<_, i64>(
        "SELECT DISTINCT dashboard_id FROM widgets WHERE question_id = ?",
    )
    .bind(question)
    .fetch(pool);
    while let Some(id) = poll_fn(|cx| rows.as_mut().poll_next(cx)).await {
        if !allowed(id?) {
            return Ok(false);
        }
    }
    Ok(true)
}

/// `(folder_id, title)` of every dashboard in the trash, which an import
/// counts as there.
pub async fn dashboard_titles(pool: &SqlitePool) -> Result<Vec<(i64, String)>, StoreError> {
    let titles =
        sqlx::query_as("SELECT folder_id, title FROM dashboards_all WHERE trashed_at IS NOT NULL")
            .fetch_all(pool)
            .await?;
    Ok(titles)
}

/// A saved question in the trash, as far as an import reads one.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct TrashedQuestion {
    pub id: i64,
    pub folder_id: i64,
    pub title: String,
    pub project_id: i64,
    pub sql_query: String,
}

/// The saved questions in the trash, at most the limit on saved questions.
pub async fn questions(pool: &SqlitePool) -> Result<Vec<TrashedQuestion>, StoreError> {
    let questions = sqlx::query_as(
        "SELECT id, folder_id, title, project_id, sql_query FROM questions_all \
         WHERE trashed_at IS NOT NULL ORDER BY id",
    )
    .fetch_all(pool)
    .await?;
    Ok(questions)
}

async fn begin_checked(
    pool: &SqlitePool,
    revision: i64,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    let mut tx = begin_save(pool).await?;
    require_revision(&mut tx, revision).await?;
    Ok(tx)
}

async fn write_one(
    pool: &SqlitePool,
    id: i64,
    revision: i64,
    sql: &'static str,
) -> Result<(), StoreError> {
    let mut tx = begin_checked(pool, revision).await?;
    let done = sqlx::query(sql).bind(id).execute(&mut *tx).await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    tx.commit().await?;
    Ok(())
}
