mod common;

use bi_store::repos::folders::FolderInput;
use bi_store::repos::roles::{RoleFolder, RoleGrants, RoleInput, WrittenRole};
use bi_store::repos::{folders, roles};
use sqlx::SqlitePool;

async fn revision(pool: &SqlitePool) -> common::TestResult<i64> {
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
            .fetch_one(pool)
            .await?,
    )
}

async fn grant(pool: &SqlitePool, folder_id: i64) -> common::TestResult<WrittenRole> {
    Ok(roles::create(
        pool,
        &RoleInput {
            name: "Builders".into(),
            grants: RoleGrants {
                folders: vec![RoleFolder {
                    folder_id,
                    can_build: true,
                }],
                databases: vec![],
            },
        },
    )
    .await?)
}

fn input(parent_id: Option<i64>) -> FolderInput {
    FolderInput {
        parent_id,
        name: "Branch".into(),
        sort_order: 0,
    }
}

#[tokio::test]
async fn moving_a_subtree_invalidates_each_review_even_on_return() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let granted = common::folder(&pool, "Granted").await?.id;
    let other = common::folder(&pool, "Other").await?.id;
    let branch = common::subfolder(&pool, granted, "Branch").await?.id;
    let leaf = common::subfolder(&pool, branch, "Leaf").await?.id;
    let role = grant(&pool, granted).await?;
    let before = revision(&pool).await?;
    for (step, parent) in [
        (1, Some(other)),
        (2, Some(granted)),
        (3, None),
        (4, Some(granted)),
    ] {
        folders::update(&pool, branch, &input(parent)).await?;
        let tree = folders::tree(&pool).await?;
        assert_eq!(tree.get(leaf).unwrap().parent_id, Some(branch));
        assert_eq!(tree.get(branch).unwrap().parent_id, parent);
        assert_eq!(
            tree.path(leaf).any(|f| f.id == granted),
            parent == Some(granted)
        );
        assert_eq!(roles::get(&pool, role.id).await?, role);
        assert_eq!(revision(&pool).await?, before + step);
    }
    Ok(())
}

#[tokio::test]
async fn only_successful_deletes_advance_reviews_without_a_move() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let root = common::folder(&pool, "Root").await?.id;
    let leaf = common::subfolder(&pool, root, "Leaf").await?.id;
    let role = grant(&pool, leaf).await?;
    let before = revision(&pool).await?;
    let mut edit = input(Some(root));
    folders::update(&pool, leaf, &edit).await?;
    edit.sort_order = 3;
    folders::update(&pool, leaf, &edit).await?;
    folders::update(&pool, leaf, &edit).await?;
    assert_eq!(revision(&pool).await?, before);
    assert!(
        folders::update(&pool, root, &input(Some(leaf)))
            .await
            .is_err()
    );
    assert!(
        folders::update(&pool, leaf, &input(Some(-1)))
            .await
            .is_err()
    );
    assert!(folders::update(&pool, -1, &edit).await.is_err());
    assert!(matches!(
        folders::delete(&pool, root).await,
        Err(bi_store::StoreError::NotEmpty)
    ));
    assert_eq!(revision(&pool).await?, before);
    folders::delete(&pool, leaf).await?;
    assert!(roles::get(&pool, role.id).await?.grants.folders.is_empty());
    assert_eq!(revision(&pool).await?, before + 1);
    assert!(matches!(
        folders::delete(&pool, leaf).await,
        Err(bi_store::StoreError::NotFound)
    ));
    assert_eq!(revision(&pool).await?, before + 1);
    folders::delete(&pool, root).await?;
    assert_eq!(revision(&pool).await?, before + 2);
    Ok(())
}

#[tokio::test]
async fn failed_revision_restores_tree_and_cascaded_grants() -> common::TestResult<()> {
    for trigger in [
        "CREATE TRIGGER block_revision BEFORE UPDATE ON field_state BEGIN SELECT RAISE(IGNORE); END",
        "CREATE TRIGGER block_revision BEFORE UPDATE ON field_state BEGIN SELECT RAISE(ABORT, 'blocked'); END",
    ] {
        let (_dir, pool) = common::fresh_db().await?;
        let root = common::folder(&pool, "Root").await?.id;
        let branch = common::subfolder(&pool, root, "Original").await?.id;
        let leaf = common::subfolder(&pool, branch, "Leaf").await?.id;
        let role = grant(&pool, leaf).await?;
        let before = revision(&pool).await?;
        let original = folders::list(&pool).await?;
        sqlx::query(trigger).execute(&pool).await?;
        assert!(folders::update(&pool, branch, &input(None)).await.is_err());
        assert_eq!(folders::list(&pool).await?, original);
        assert_eq!(roles::get(&pool, role.id).await?, role);
        assert!(folders::delete(&pool, leaf).await.is_err());
        assert_eq!(folders::list(&pool).await?, original);
        assert_eq!(roles::get(&pool, role.id).await?, role);
        assert_eq!(revision(&pool).await?, before);
    }
    Ok(())
}
