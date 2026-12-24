mod common;
mod role_common;

use std::time::Duration;

use bi_store::StoreError;
use bi_store::models::Dashboard;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::folders::{self, FolderError, FolderInput};
use bi_store::repos::{roles, trash::access_revision};
use role_common::{build, role};

fn board() -> DashboardInput {
    DashboardInput {
        title: "Moved".into(),
        description: String::new(),
        filters: vec![],
    }
}

fn child(parent: i64) -> FolderInput {
    FolderInput {
        parent_id: Some(parent),
        name: "Child".into(),
        sort_order: 1,
    }
}

async fn revoke_during_moves(
    pool: &sqlx::SqlitePool,
    from: i64,
    to: i64,
    empty: i64,
    saved: &Dashboard,
    revision: i64,
) -> common::TestResult<()> {
    let mut revoke = pool.begin_with("BEGIN IMMEDIATE").await?;
    let changes = sqlx::query("UPDATE role_folders SET can_build = 0 WHERE folder_id = ?")
        .bind(from)
        .execute(&mut *revoke)
        .await?;
    assert_eq!(changes.rows_affected(), 1);
    sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
        .execute(&mut *revoke)
        .await?;

    let moves = async {
        let edit = board();
        let destination = child(to);
        tokio::join!(
            edit.update_on(pool, saved, to, revision, |_| true),
            folders::update_at(pool, empty, &destination, revision)
        )
    };
    tokio::pin!(moves);
    assert!(
        tokio::time::timeout(Duration::from_millis(30), &mut moves)
            .await
            .is_err()
    );
    revoke.commit().await?;
    let (dashboard, folder) = moves.await;
    assert!(matches!(dashboard, Err(StoreError::Conflict)));
    assert!(matches!(
        folder,
        Err(FolderError::Store(StoreError::Conflict))
    ));
    Ok(())
}

#[tokio::test]
async fn revoking_build_while_moves_wait_rejects_all_stale_writes() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let from = common::folder(&pool, "From").await?.id;
    let to = common::folder(&pool, "To").await?.id;
    let empty = common::subfolder(&pool, from, "Empty").await?.id;
    let id = common::dashboard(&pool, from).await?;
    let before = dashboards::get(&pool, id).await?;
    roles::create(&pool, &role("Editors", vec![build(from), build(to)], &[])).await?;
    let revision = access_revision(&pool).await?;

    revoke_during_moves(&pool, from, to, empty, &before, revision).await?;
    assert!(matches!(
        dashboards::create_at(&pool, from, &board(), revision).await,
        Err(StoreError::Conflict)
    ));
    assert!(matches!(
        folders::create_at(&pool, &child(from), revision).await,
        Err(FolderError::Store(StoreError::Conflict))
    ));
    assert!(matches!(
        folders::delete_at(&pool, empty, revision).await,
        Err(StoreError::Conflict)
    ));

    let saved = dashboards::get(&pool, id).await?;
    assert_eq!((saved.folder_id, saved.title), (from, before.title));
    assert_eq!(dashboards::list(&pool, from).await?.len(), 1);
    let saved = folders::get(&pool, empty).await?;
    assert_eq!(saved.parent_id, Some(from));
    assert_eq!(saved.name, "Empty");
    assert_eq!(folders::list(&pool).await?.len(), 3);
    Ok(())
}

#[tokio::test]
async fn current_revision_allows_creating_moving_and_deleting() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let root = common::folder(&pool, "Root").await?.id;
    let revision = async || access_revision(&pool).await;
    let folder = folders::create_at(&pool, &child(root), revision().await?).await?;
    let dashboard = dashboards::create_at(&pool, folder.id, &board(), revision().await?).await?;
    let moved = board()
        .update_on(&pool, &dashboard, root, revision().await?, |_| true)
        .await?
        .ok_or("the move was refused")?;
    assert_eq!(moved.folder_id, root);
    let input = FolderInput {
        parent_id: None,
        name: "Project".into(),
        sort_order: 0,
    };
    let moved = folders::update_at(&pool, folder.id, &input, revision().await?).await?;
    assert_eq!(moved.parent_id, None);
    folders::delete_at(&pool, folder.id, revision().await?).await?;
    assert!(matches!(
        folders::get(&pool, folder.id).await,
        Err(StoreError::NotFound)
    ));
    Ok(())
}
