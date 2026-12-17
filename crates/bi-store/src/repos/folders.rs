//! Folders nest without limit up to `MAX_DEPTH`, and a folder without a
//! parent is a project. This file is the only writer of `folders`, and keeps
//! the tree a tree: no folder inside itself, no deeper than the limit, and at
//! most `MAX_FOLDERS` of them.

use sqlx::{Sqlite, SqliteExecutor, SqlitePool, Transaction};

use crate::error::{StoreError, restricted};
use crate::folder_tree::{FolderTree, MAX_DEPTH, MAX_FOLDERS};
use crate::models::Folder;
use crate::repos::permissions::{advance_revision, require_revision};

/// The editable fields of a folder, for both create and move.
#[derive(Debug, Clone)]
pub struct FolderInput {
    /// `None` makes it a project.
    pub parent_id: Option<i64>,
    pub name: String,
    pub sort_order: i64,
}

/// Why a folder was not saved.
#[derive(Debug, thiserror::Error)]
pub enum FolderError {
    /// The request is well formed but would break the tree. Nothing was
    /// written. The text says which rule, for the log.
    #[error("breaks the folder rules: {0}")]
    Refused(&'static str),
    #[error(transparent)]
    Store(#[from] StoreError),
}

impl From<sqlx::Error> for FolderError {
    fn from(err: sqlx::Error) -> Self {
        Self::Store(err.into())
    }
}

/// A missing parent, a tree already holding `MAX_FOLDERS`, or a place deeper
/// than `MAX_DEPTH` is `Refused`.
pub async fn create(pool: &SqlitePool, input: &FolderInput) -> Result<Folder, FolderError> {
    create_with_revision(pool, input, None).await
}

pub async fn create_at(
    pool: &SqlitePool,
    input: &FolderInput,
    revision: i64,
) -> Result<Folder, FolderError> {
    create_with_revision(pool, input, Some(revision)).await
}

async fn create_with_revision(
    pool: &SqlitePool,
    input: &FolderInput,
    revision: Option<i64>,
) -> Result<Folder, FolderError> {
    let mut tx = begin_save(pool, revision).await?;
    let tree = read_tree(&mut *tx).await?;
    if tree.len() >= MAX_FOLDERS {
        return Err(FolderError::Refused("the folder limit is reached"));
    }
    check_place(&tree, input.parent_id, 1)?;
    let folder = sqlx::query_as(
        "INSERT INTO folders (parent_id, name, sort_order) VALUES (?, ?, ?) RETURNING *",
    )
    .bind(input.parent_id)
    .bind(&input.name)
    .bind(input.sort_order)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(folder)
}

/// Renames, reorders and moves, with everything in the folder. A missing
/// folder is `NotFound`; a missing parent, the folder itself or one under it,
/// or a depth past `MAX_DEPTH` is `Refused`.
pub async fn update(
    pool: &SqlitePool,
    id: i64,
    input: &FolderInput,
) -> Result<Folder, FolderError> {
    update_with_revision(pool, id, input, None).await
}

pub async fn update_at(
    pool: &SqlitePool,
    id: i64,
    input: &FolderInput,
    revision: i64,
) -> Result<Folder, FolderError> {
    update_with_revision(pool, id, input, Some(revision)).await
}

async fn update_with_revision(
    pool: &SqlitePool,
    id: i64,
    input: &FolderInput,
    revision: Option<i64>,
) -> Result<Folder, FolderError> {
    let mut tx = begin_save(pool, revision).await?;
    let tree = read_tree(&mut *tx).await?;
    let previous = tree.get(id).ok_or(StoreError::NotFound)?;
    if let Some(parent) = input.parent_id
        && tree.path(parent).any(|folder| folder.id == id)
    {
        return Err(FolderError::Refused("a folder cannot go inside itself"));
    }
    check_place(&tree, input.parent_id, tree.height(id))?;
    let folder = sqlx::query_as(
        "UPDATE folders SET parent_id = ?, name = ?, sort_order = ? WHERE id = ? RETURNING *",
    )
    .bind(input.parent_id)
    .bind(&input.name)
    .bind(input.sort_order)
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if previous.parent_id != input.parent_id {
        advance_revision(&mut tx).await?;
    }
    tx.commit().await?;
    Ok(folder)
}

/// Whether a subtree of `height` levels may go under `parent`.
fn check_place(tree: &FolderTree, parent: Option<i64>, height: usize) -> Result<(), FolderError> {
    let above = match parent {
        None => 0,
        Some(parent) if tree.get(parent).is_some() => tree.depth(parent),
        Some(_) => return Err(FolderError::Refused("no such parent folder")),
    };
    if above + height > MAX_DEPTH {
        return Err(FolderError::Refused("the folder would be too deep"));
    }
    Ok(())
}

// The write lock is taken before the tree is read, so two admins cannot move
// two folders into each other.
async fn begin_save(
    pool: &SqlitePool,
    revision: Option<i64>,
) -> Result<Transaction<'static, Sqlite>, StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    if let Some(expected) = revision {
        require_revision(&mut tx, expected).await?;
    }
    Ok(tx)
}

pub async fn get(pool: &SqlitePool, id: i64) -> Result<Folder, StoreError> {
    sqlx::query_as("SELECT * FROM folders WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)
}

/// Every folder, ordered by parent and then by place, for the admin screens.
pub async fn list(pool: &SqlitePool) -> Result<Vec<Folder>, StoreError> {
    let folders = sqlx::query_as("SELECT * FROM folders ORDER BY parent_id, sort_order, name, id")
        .fetch_all(pool)
        .await?;
    Ok(folders)
}

/// The whole tree, in one query. At most `MAX_FOLDERS` rows exist.
pub async fn tree<'e>(pool: impl SqliteExecutor<'e>) -> Result<FolderTree, StoreError> {
    Ok(read_tree(pool).await?)
}

async fn read_tree<'e>(executor: impl SqliteExecutor<'e>) -> Result<FolderTree, sqlx::Error> {
    let folders = sqlx::query_as("SELECT * FROM folders ORDER BY sort_order, name, id")
        .fetch_all(executor)
        .await?;
    Ok(FolderTree::new(folders))
}

/// A folder that still has folders or dashboards in it is `NotEmpty`. Grants
/// on it go with it.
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
    let mut tx = begin_save(pool, revision).await?;
    let done = sqlx::query("DELETE FROM folders WHERE id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await
        .map_err(restricted)?;
    if done.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    advance_revision(&mut tx).await?;
    tx.commit().await?;
    Ok(())
}
