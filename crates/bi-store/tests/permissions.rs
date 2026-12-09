mod common;

use bi_store::StoreError;
use bi_store::models::{DatabasePermission, FolderPermission};
use bi_store::repos::{folders, permissions};

#[tokio::test]
async fn grant_read_and_revoke_both_kinds() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, "F").await.unwrap();

    permissions::grant_database(&pool, user.id, project.id)
        .await
        .unwrap();
    permissions::grant_folder(&pool, user.id, folder.id)
        .await
        .unwrap();

    let perms = permissions::for_user(&pool, user.id).await.unwrap();
    assert_eq!(
        perms.databases,
        vec![DatabasePermission {
            user_id: user.id,
            project_id: project.id,
        }]
    );
    assert_eq!(
        perms.folders,
        vec![FolderPermission {
            user_id: user.id,
            folder_id: folder.id,
        }]
    );

    permissions::revoke_folder(&pool, user.id, folder.id)
        .await
        .unwrap();
    permissions::revoke_database(&pool, user.id, project.id)
        .await
        .unwrap();
    let perms = permissions::for_user(&pool, user.id).await.unwrap();
    assert!(perms.folders.is_empty() && perms.databases.is_empty());
}

#[tokio::test]
async fn duplicate_or_missing_grants() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, "F").await.unwrap();

    permissions::grant_database(&pool, user.id, project.id)
        .await
        .unwrap();
    let dup = permissions::grant_database(&pool, user.id, project.id).await;
    assert!(matches!(dup, Err(StoreError::Conflict)));
    permissions::grant_folder(&pool, user.id, folder.id)
        .await
        .unwrap();
    let dup = permissions::grant_folder(&pool, user.id, folder.id).await;
    assert!(matches!(dup, Err(StoreError::Conflict)));

    let missing = permissions::grant_database(&pool, user.id, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    let missing = permissions::grant_folder(&pool, user.id, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    let missing = permissions::revoke_folder(&pool, user.id, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    let missing = permissions::revoke_database(&pool, user.id, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn deleting_a_folder_or_a_database_takes_its_grants() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, "F").await.unwrap();
    permissions::grant_database(&pool, user.id, project.id)
        .await
        .unwrap();
    permissions::grant_folder(&pool, user.id, folder.id)
        .await
        .unwrap();

    folders::delete(&pool, folder.id).await.unwrap();
    bi_store::repos::projects::delete(&pool, project.id)
        .await
        .unwrap();
    let perms = permissions::for_user(&pool, user.id).await.unwrap();
    assert!(perms.folders.is_empty() && perms.databases.is_empty());
}
