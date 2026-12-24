//! Public links: an address that opens one dashboard to someone with no
//! account. The token itself is never stored; a row holds its SHA-256, and
//! the server decides how a token becomes that hash.

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, Sqlite, SqlitePool, Transaction};

use crate::error::StoreError;
use crate::folder_tree::FolderTree;
use crate::json_fields::{self, PublicFilters};
use crate::repos::{
    dashboards, folders, locks, permissions::content, sessions::AdminStamp, widgets,
};

/// Links one dashboard may have.
pub const MAX_PER_DASHBOARD: i64 = 20;
/// Links the whole instance may have.
pub const MAX_TOTAL: i64 = 200;

/// A `public_links` row. `Debug` leaves the hash out: it names the row a
/// token opens, and a log line has no use for it.
#[derive(Clone, PartialEq, Eq)]
pub struct PublicLink {
    pub id: i64,
    pub dashboard_id: i64,
    pub token_hash: String,
    pub filters: PublicFilters,
    pub created_by: i64,
    pub created_at: NaiveDateTime,
    pub last_opened_at: Option<NaiveDateTime>,
}

impl std::fmt::Debug for PublicLink {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PublicLink")
            .field("id", &self.id)
            .field("dashboard_id", &self.dashboard_id)
            .field("token_hash", &"<redacted>")
            .field("filters", &self.filters)
            .field("created_by", &self.created_by)
            .field("created_at", &self.created_at)
            .field("last_opened_at", &self.last_opened_at)
            .finish()
    }
}

#[derive(FromRow)]
struct PublicLinkRow {
    id: i64,
    dashboard_id: i64,
    token_hash: String,
    filters_json: String,
    created_by: i64,
    created_at: NaiveDateTime,
    last_opened_at: Option<NaiveDateTime>,
}

impl TryFrom<PublicLinkRow> for PublicLink {
    type Error = StoreError;

    fn try_from(row: PublicLinkRow) -> Result<Self, StoreError> {
        Ok(Self {
            id: row.id,
            dashboard_id: row.dashboard_id,
            token_hash: row.token_hash,
            filters: json_fields::decode(&row.filters_json)?,
            created_by: row.created_by,
            created_at: row.created_at,
            last_opened_at: row.last_opened_at,
        })
    }
}

/// A link as the admin list shows it: with the names of what it opens and of
/// who made it, and no hash.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PublicLinkListing {
    pub id: i64,
    pub dashboard_id: i64,
    pub dashboard_title: String,
    /// The folder the dashboard is in.
    pub folder_name: String,
    /// The root folder above it, which is its own for a dashboard in a root.
    pub project_name: String,
    pub filters: PublicFilters,
    pub created_by_name: String,
    pub created_at: NaiveDateTime,
    pub last_opened_at: Option<NaiveDateTime>,
}

#[derive(FromRow)]
struct ListingRow {
    id: i64,
    dashboard_id: i64,
    dashboard_title: String,
    folder_id: i64,
    filters_json: String,
    created_by_name: String,
    created_at: NaiveDateTime,
    last_opened_at: Option<NaiveDateTime>,
}

impl ListingRow {
    fn named(self, tree: &FolderTree) -> Result<PublicLinkListing, StoreError> {
        let name = |folder: Option<&crate::models::Folder>| {
            folder.map(|f| f.name.clone()).unwrap_or_default()
        };
        Ok(PublicLinkListing {
            id: self.id,
            dashboard_id: self.dashboard_id,
            dashboard_title: self.dashboard_title,
            folder_name: name(tree.get(self.folder_id)),
            project_name: name(tree.project_of(self.folder_id)),
            filters: json_fields::decode(&self.filters_json)?,
            created_by_name: self.created_by_name,
            created_at: self.created_at,
            last_opened_at: self.last_opened_at,
        })
    }
}

/// The list query with `$tail` appended. A macro, not a `format!`, because
/// `sqlx` takes only literal SQL.
macro_rules! listing_sql {
    ($tail:literal) => {
        concat!(
            "SELECT l.id, l.dashboard_id, d.title AS dashboard_title, d.folder_id, \
             l.filters_json, u.name AS created_by_name, l.created_at, l.last_opened_at \
             FROM public_links l \
             JOIN dashboards d ON d.id = l.dashboard_id \
             JOIN users u ON u.id = l.created_by ",
            $tail
        )
    };
}

/// All delivery channels must check both ends of a move under the same
/// write lock as the save. Even an unknown dependency blocks delivery.
pub(super) async fn require_unprotected(
    tx: &mut Transaction<'_, Sqlite>,
    destination: i64,
    previous: Option<i64>,
) -> Result<(), StoreError> {
    require_access(tx, destination, previous).await?;
    require_shareable(tx, destination).await
}

// Revocation and moving away from an unsupported board must remain possible.
async fn require_access(
    tx: &mut Transaction<'_, Sqlite>,
    destination: i64,
    previous: Option<i64>,
) -> Result<(), StoreError> {
    let blocked = content::dependencies_in(tx).await?.dashboards;
    if blocked.contains_key(&destination) || previous.is_some_and(|id| blocked.contains_key(&id)) {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// Use the snapshot of the channel write or the response frame. With no
/// protected sources a filter or period edit need not change the revision.
pub async fn require_shareable(
    tx: &mut Transaction<'_, Sqlite>,
    dashboard_id: i64,
) -> Result<(), StoreError> {
    let board = dashboards::get(&mut **tx, dashboard_id).await?;
    if !locks::filters_are_independent(&board.filters)
        || locks::has_private_placement(tx, dashboard_id).await?
    {
        return Err(StoreError::InvalidInput);
    }
    Ok(())
}

/// Stores a link for `token_hash` unless the dashboard already has 20 links
/// or the instance 200: then nothing is written and the answer is `None`.
/// The counts and the insert are one statement, so two requests at once
/// cannot both take the last place. A missing dashboard or user is `NotFound`.
pub async fn create(
    pool: &SqlitePool,
    dashboard_id: i64,
    token_hash: &str,
    filters: &PublicFilters,
    created_by: i64,
) -> Result<Option<PublicLinkListing>, StoreError> {
    save(pool, dashboard_id, token_hash, filters, created_by, None).await
}

pub async fn create_authorized(
    pool: &SqlitePool,
    dashboard_id: i64,
    token_hash: &str,
    filters: &PublicFilters,
    created_by: i64,
    stamp: &AdminStamp,
) -> Result<Option<PublicLinkListing>, StoreError> {
    save(
        pool,
        dashboard_id,
        token_hash,
        filters,
        created_by,
        Some(stamp),
    )
    .await
}

async fn save(
    pool: &SqlitePool,
    dashboard_id: i64,
    token_hash: &str,
    filters: &PublicFilters,
    created_by: i64,
    stamp: Option<&AdminStamp>,
) -> Result<Option<PublicLinkListing>, StoreError> {
    let filters_json = json_fields::encode(filters)?;
    let mut tx = widgets::begin_save(pool).await?;
    if let Some(stamp) = stamp {
        stamp.require(&mut tx).await?;
    }
    require_unprotected(&mut tx, dashboard_id, None).await?;
    let id: Option<i64> = sqlx::query_scalar(
        "INSERT INTO public_links (dashboard_id, token_hash, filters_json, created_by) \
         SELECT ?1, ?2, ?3, ?4 \
         WHERE (SELECT COUNT(*) FROM public_links WHERE dashboard_id = ?1) < ?5 \
           AND (SELECT COUNT(*) FROM public_links) < ?6 \
         RETURNING id",
    )
    .bind(dashboard_id)
    .bind(token_hash)
    .bind(filters_json)
    .bind(created_by)
    .bind(MAX_PER_DASHBOARD)
    .bind(MAX_TOTAL)
    .fetch_optional(&mut *tx)
    .await?;
    tx.commit().await?;
    match id {
        None => Ok(None),
        Some(id) => listing(pool, id).await.map(Some),
    }
}

async fn listing(pool: &SqlitePool, id: i64) -> Result<PublicLinkListing, StoreError> {
    let row: Option<ListingRow> = sqlx::query_as(listing_sql!("WHERE l.id = ?"))
        .bind(id)
        .fetch_optional(pool)
        .await?;
    let row = row.ok_or(StoreError::NotFound)?;
    row.named(&folders::tree(pool).await?)
}

/// Newest first; `dashboard_id` narrows the list to one dashboard. At most
/// `MAX_TOTAL` rows exist, so the list is read whole.
pub async fn list(
    pool: &SqlitePool,
    dashboard_id: Option<i64>,
) -> Result<Vec<PublicLinkListing>, StoreError> {
    let rows: Vec<ListingRow> = sqlx::query_as(listing_sql!(
        "WHERE (?1 IS NULL OR l.dashboard_id = ?1) ORDER BY l.created_at DESC, l.id DESC"
    ))
    .bind(dashboard_id)
    .fetch_all(pool)
    .await?;
    let tree = folders::tree(pool).await?;
    rows.into_iter().map(|row| row.named(&tree)).collect()
}

/// Revoking deletes the row; a missing link is `NotFound`.
pub async fn delete(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    let mut conn = pool.acquire().await?;
    remove(&mut conn, id).await
}

pub async fn delete_authorized(
    pool: &SqlitePool,
    id: i64,
    stamp: &AdminStamp,
) -> Result<(), StoreError> {
    let mut tx = widgets::begin_save(pool).await?;
    stamp.require(&mut tx).await?;
    let dashboard_id = sqlx::query_scalar("SELECT dashboard_id FROM public_links WHERE id = ?")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    require_access(&mut tx, dashboard_id, None).await?;
    remove(&mut tx, id).await?;
    tx.commit().await?;
    Ok(())
}

async fn remove(conn: &mut sqlx::SqliteConnection, id: i64) -> Result<(), StoreError> {
    let done = sqlx::query("DELETE FROM public_links WHERE id = ?")
        .bind(id)
        .execute(conn)
        .await?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// The link a token opens, by the unique index on its hash. Every public
/// request reads here, so a revoked link stops working at once, and so does
/// one whose dashboard is in the trash.
pub async fn find_by_hash(
    pool: &SqlitePool,
    token_hash: &str,
) -> Result<Option<PublicLink>, StoreError> {
    let row: Option<PublicLinkRow> = sqlx::query_as(
        "SELECT l.* FROM public_links l JOIN dashboards d ON d.id = l.dashboard_id \
             WHERE l.token_hash = ?",
    )
    .bind(token_hash)
    .fetch_optional(pool)
    .await?;
    row.map(TryInto::try_into).transpose()
}

/// Notes that the link was opened. Written only when none is noted or the
/// last one is over 10 minutes old, by the condition of the statement itself,
/// so a busy link costs one write per 10 minutes however it is opened.
pub async fn touch_opened(pool: &SqlitePool, id: i64) -> Result<(), StoreError> {
    sqlx::query(
        "UPDATE public_links SET last_opened_at = datetime('now') \
         WHERE id = ? AND (last_opened_at IS NULL OR last_opened_at <= datetime('now', '-10 minutes'))",
    )
    .bind(id)
    .execute(pool)
    .await?;
    Ok(())
}
