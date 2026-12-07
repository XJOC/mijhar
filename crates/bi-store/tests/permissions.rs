mod common;

use bi_store::StoreError;
use bi_store::models::{FolderPermission, ProjectPermission};
use bi_store::repos::permissions;

fn grant(user_id: i64, project_id: i64, all_folders: bool) -> ProjectPermission {
    ProjectPermission {
        user_id,
        project_id,
        all_folders,
        can_browse_tables: false,
    }
}

#[tokio::test]
async fn grant_update_and_read() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, project.id, "F").await.unwrap();

    permissions::grant_project(&pool, &grant(user.id, project.id, false))
        .await
        .unwrap();
    permissions::grant_folder(&pool, user.id, folder.id)
        .await
        .unwrap();

    let mut updated = grant(user.id, project.id, true);
    updated.can_browse_tables = true;
    permissions::update_project(&pool, &updated).await.unwrap();

    let perms = permissions::for_user(&pool, user.id).await.unwrap();
    assert_eq!(perms.projects, vec![updated]);
    assert_eq!(
        perms.folders,
        vec![FolderPermission {
            user_id: user.id,
            folder_id: folder.id,
            project_id: project.id,
        }]
    );

    permissions::revoke_folder(&pool, user.id, folder.id)
        .await
        .unwrap();
    let perms = permissions::for_user(&pool, user.id).await.unwrap();
    assert!(perms.folders.is_empty());
}

#[tokio::test]
async fn duplicate_or_missing_grants() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let project = common::project(&pool, "sales").await.unwrap();
    let folder = common::folder(&pool, project.id, "F").await.unwrap();

    permissions::grant_project(&pool, &grant(user.id, project.id, false))
        .await
        .unwrap();
    let dup = permissions::grant_project(&pool, &grant(user.id, project.id, true)).await;
    assert!(matches!(dup, Err(StoreError::Conflict)));
    permissions::grant_folder(&pool, user.id, folder.id)
        .await
        .unwrap();
    let dup = permissions::grant_folder(&pool, user.id, folder.id).await;
    assert!(matches!(dup, Err(StoreError::Conflict)));

    let no_project = permissions::grant_project(&pool, &grant(user.id, 999, false)).await;
    assert!(matches!(no_project, Err(StoreError::NotFound)));
    let no_row = permissions::update_project(&pool, &grant(user.id, 999, true)).await;
    assert!(matches!(no_row, Err(StoreError::NotFound)));
    let no_row = permissions::revoke_folder(&pool, user.id, 999).await;
    assert!(matches!(no_row, Err(StoreError::NotFound)));
    let no_row = permissions::revoke_project(&pool, user.id, 999).await;
    assert!(matches!(no_row, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn revoking_project_drops_its_folder_grants() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let user = common::viewer(&pool, "a@x.com").await.unwrap();
    let other_user = common::viewer(&pool, "b@x.com").await.unwrap();
    let sales = common::project(&pool, "sales").await.unwrap();
    let hr = common::project(&pool, "hr").await.unwrap();
    let sales_folder = common::folder(&pool, sales.id, "S").await.unwrap();
    let hr_folder = common::folder(&pool, hr.id, "H").await.unwrap();

    for (u, p, f) in [
        (user.id, sales.id, sales_folder.id),
        (user.id, hr.id, hr_folder.id),
        (other_user.id, sales.id, sales_folder.id),
    ] {
        permissions::grant_project(&pool, &grant(u, p, false))
            .await
            .unwrap();
        permissions::grant_folder(&pool, u, f).await.unwrap();
    }

    permissions::revoke_project(&pool, user.id, sales.id)
        .await
        .unwrap();

    let perms = permissions::for_user(&pool, user.id).await.unwrap();
    assert_eq!(perms.projects, vec![grant(user.id, hr.id, false)]);
    assert_eq!(perms.folders.len(), 1);
    assert_eq!(perms.folders[0].folder_id, hr_folder.id);
    // Another user's grants on the same project are untouched.
    let others = permissions::for_user(&pool, other_user.id).await.unwrap();
    assert_eq!(others.folders.len(), 1);

    // Granting the project again does not bring the old folder grant back.
    permissions::grant_project(&pool, &grant(user.id, sales.id, false))
        .await
        .unwrap();
    let perms = permissions::for_user(&pool, user.id).await.unwrap();
    assert_eq!(perms.projects.len(), 2);
    assert!(perms.folders.iter().all(|f| f.project_id != sales.id));
}
