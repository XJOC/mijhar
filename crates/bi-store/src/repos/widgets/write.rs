//! Writing a card: its place in `widgets`, and with a question of its own the
//! content in `questions`, in one transaction. A saved question's content is
//! written through `repos::questions` alone.

#[path = "link_checks.rs"]
mod link_checks;

use sqlx::{Sqlite, SqliteConnection, SqlitePool, Transaction};

use super::{WidgetInput, read};
use crate::error::StoreError;
use crate::models::{ChartType, Widget};
use crate::repos::arrangement::{self, Spot};
use crate::repos::permissions::require_revision;
use crate::repos::questions::content::{self, Content};
use crate::repos::tabs::{self, TabError};
use link_checks::Review;

/// A missing dashboard is `NotFound`, and so are a missing project and a missing
/// tab. A `width` outside 1 to 24, a `height` outside 1 to 3 or a `body` that
/// breaks the text and heading checks fails the schema's `CHECK`; callers
/// validate them first to answer with a clear code. A query card with no
/// database, and a `question_id` that is no saved question, are
/// `InvalidInput`.
///
/// The tab is judged against the dashboard's tabs in the transaction that
/// saves the widget, so two admins cannot leave a widget without a tab on a
/// dashboard that has them. A tab that breaks the rule is `Refused` and
/// nothing is written.
///
/// Where the card goes is `repos::arrangement`'s: on an arranged tab it takes
/// a new row at the bottom and the position after the last card, whatever
/// `input` says.
pub async fn create(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
) -> Result<Widget, TabError> {
    create_with_revision(pool, dashboard_id, input, None, None).await
}

/// Links and generated views also need the boards checked by `WidgetInput::create_on`.
pub async fn create_at(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
    revision: i64,
) -> Result<Widget, TabError> {
    create_with_revision(pool, dashboard_id, input, Some(revision), None).await
}

async fn create_with_revision(
    pool: &SqlitePool,
    dashboard_id: i64,
    input: &WidgetInput,
    revision: Option<i64>,
    review: Option<Review<'_>>,
) -> Result<Widget, TabError> {
    let mut tx = begin_widget_write(pool, revision).await?;
    if revision.is_some() {
        link_checks::require_current(&mut tx, dashboard_id, input, review, None).await?;
    }
    let widget = create_in(&mut tx, dashboard_id, input).await?;
    tx.commit().await?;
    Ok(widget)
}

/// `create` in a transaction the caller commits.
pub(crate) async fn create_in(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    input: &WidgetInput,
) -> Result<Widget, TabError> {
    require_live(conn, dashboard_id).await?;
    tabs::check_card_tab(conn, dashboard_id, input.tab_id).await?;
    let mut end = arrangement::tab_end(conn, dashboard_id, input.tab_id).await?;
    let spot = end.arrive(input.height, input.position)?;
    Ok(insert(conn, dashboard_id, input, spot).await?)
}

/// A transaction that takes SQLite's write lock at once. A deferred one
/// would read the tabs first and, if another admin changed them before the
/// write, fail with `SQLITE_BUSY_SNAPSHOT` (a 500) instead of waiting for
/// that change and judging the widget by the tabs it left.
pub(crate) async fn begin_save(
    pool: &SqlitePool,
) -> Result<Transaction<'static, Sqlite>, sqlx::Error> {
    pool.begin_with("BEGIN IMMEDIATE").await
}

pub(crate) async fn begin_widget_write(
    pool: &SqlitePool,
    revision: Option<i64>,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    let mut tx = begin_save(pool).await?;
    if let Some(expected) = revision {
        require_revision(&mut tx, expected).await?;
    }
    Ok(tx)
}

/// Writes the card at `spot`, so a dashboard and its widgets can be written
/// in one transaction.
pub(crate) async fn insert(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    input: &WidgetInput,
    spot: Spot,
) -> Result<Widget, StoreError> {
    let (text_kind, body) = text_of(input)?;
    let question_id = match input.question_id {
        Some(id) => Some(saved_question(conn, id).await?),
        None if text_kind.is_some() => None,
        None => Some(content::insert(conn, None, &[], &content_of(input)?).await?),
    };
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO widgets (dashboard_id, tab_id, question_id, text_kind, body, position, \
         width, height, grid_col, grid_row) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
    )
    .bind(dashboard_id)
    .bind(input.tab_id)
    .bind(question_id)
    .bind(text_kind)
    .bind(body)
    .bind(spot.position)
    .bind(input.width)
    .bind(input.height)
    .bind(spot.place.map(|place| place.col))
    .bind(spot.place.map(|place| place.row))
    .fetch_one(&mut *conn)
    .await?;
    read(conn, id).await
}

/// A missing widget is `NotFound`, and so are a missing project and a missing
/// tab. A `width`, `height` or `body` outside its checks fails the schema's
/// `CHECK`, as in `create`, and so does a tab that breaks the tabs rule
/// (`Refused`, nothing written). A card keeps what it is: one of a saved
/// question takes only that question's id and a place, and no other card takes
/// it or turns between text and query (`Refused`).
///
/// Where the card goes is `repos::arrangement`'s: moved to another tab it
/// arrives there as a new card does; kept on an arranged tab its place and
/// position stay, and a size that no longer fits there is `Refused`.
pub async fn update(pool: &SqlitePool, id: i64, input: &WidgetInput) -> Result<Widget, TabError> {
    update_with_revision(pool, id, input, None, None).await
}

/// Use `WidgetInput::update_on` to edit or remove a link or generated view.
pub async fn update_at(
    pool: &SqlitePool,
    id: i64,
    input: &WidgetInput,
    revision: i64,
) -> Result<Widget, TabError> {
    update_with_revision(pool, id, input, Some(revision), None).await
}

async fn update_with_revision(
    pool: &SqlitePool,
    id: i64,
    input: &WidgetInput,
    revision: Option<i64>,
    review: Option<Review<'_>>,
) -> Result<Widget, TabError> {
    let mut tx = begin_widget_write(pool, revision).await?;
    let saved = arrangement::saved_card(&mut tx, id).await?;
    let (text_kind, body) = match input.question_id {
        Some(_) => (None, None),
        None => text_of(input)?,
    };
    let (text_kind, body, own) = match input.question_id {
        Some(question) if saved.question_id == Some(question) && saved.is_saved => {
            (None, None, None)
        }
        None if !saved.is_saved && saved.question_id.is_none() == text_kind.is_some() => {
            (text_kind, body, saved.question_id)
        }
        _ => return Err(TabError::Refused("a card keeps its question and its kind")),
    };
    if revision.is_some() {
        link_checks::require_current(&mut tx, saved.dashboard_id, input, review, own).await?;
    }
    tabs::check_card_tab(&mut tx, saved.dashboard_id, input.tab_id).await?;
    let spot = arrangement::edited(&mut tx, id, &saved, input).await?;
    if let Some(question) = own {
        content::update(&mut tx, question, None, &[], &content_of(input)?).await?;
    }
    sqlx::query(
        "UPDATE widgets SET tab_id = ?, text_kind = ?, body = ?, position = ?, width = ?, \
         height = ?, grid_col = ?, grid_row = ?, updated_at = datetime('now') WHERE id = ?",
    )
    .bind(input.tab_id)
    .bind(text_kind)
    .bind(body)
    .bind(spot.position)
    .bind(input.width)
    .bind(input.height)
    .bind(spot.place.map(|place| place.col))
    .bind(spot.place.map(|place| place.row))
    .bind(id)
    .execute(&mut *tx)
    .await?;
    let widget = read(&mut tx, id).await?;
    tx.commit().await?;
    Ok(widget)
}

/// Its query logs stay, with `widget_id` cleared (`ON DELETE SET NULL`). A
/// question of its own goes with it; a saved one stays. A card of a dashboard
/// in the trash is `NotFound`.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    delete_with_revision(pool, id, None).await
}

pub async fn delete_at(pool: &SqlitePool, id: i64, revision: i64) -> Result<(), StoreError> {
    delete_with_revision(pool, id, Some(revision)).await
}

async fn delete_with_revision(
    pool: &SqlitePool,
    id: i64,
    revision: Option<i64>,
) -> Result<(), StoreError> {
    let mut tx = begin_widget_write(pool, revision).await?;
    let done = sqlx::query(
        "DELETE FROM widgets WHERE id = ? \
         AND EXISTS (SELECT 1 FROM dashboards d WHERE d.id = widgets.dashboard_id)",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    tx.commit().await?;
    Ok(())
}

/// A missing dashboard, and one in the trash, is `NotFound`.
async fn require_live(conn: &mut SqliteConnection, dashboard_id: i64) -> Result<(), StoreError> {
    let found: Option<i64> = sqlx::query_scalar("SELECT id FROM dashboards WHERE id = ?")
        .bind(dashboard_id)
        .fetch_optional(conn)
        .await?;
    found.map(|_| ()).ok_or(StoreError::NotFound)
}

/// `text_kind` and `body` of the row: both set for a text or heading card.
/// Neither table holds a query or a database of one, so one that brings them
/// is `InvalidInput`.
fn text_of(input: &WidgetInput) -> Result<(Option<ChartType>, Option<&str>), StoreError> {
    let text_kind = input.chart_type.is_text().then_some(input.chart_type);
    let queries = !input.sql_query.is_empty()
        || input.project_id.is_some()
        || input.rows_sql.is_some()
        || input.builder.is_some();
    if text_kind.is_some() && queries {
        return Err(StoreError::InvalidInput);
    }
    Ok((text_kind, input.body.as_deref()))
}

fn content_of(input: &WidgetInput) -> Result<Content<'_>, StoreError> {
    Ok(Content {
        project_id: input.project_id.ok_or(StoreError::InvalidInput)?,
        title: &input.title,
        chart_type: input.chart_type,
        sql_query: &input.sql_query,
        builder: input.builder.as_ref(),
        rows_sql: input.rows_sql.as_deref(),
        visual_config: &input.visual_config,
    })
}

/// `id` of a saved question: a card's own question has that one card.
async fn saved_question(conn: &mut SqliteConnection, id: i64) -> Result<i64, StoreError> {
    sqlx::query_scalar("SELECT id FROM questions WHERE id = ? AND folder_id IS NOT NULL")
        .bind(id)
        .fetch_optional(conn)
        .await?
        .ok_or(StoreError::InvalidInput)
}
