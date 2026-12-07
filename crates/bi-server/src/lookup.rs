//! Lookups by id that `bi-store` does not offer (`folders::get`). They walk
//! the lists instead. Projects and folders are rows an admin creates by
//! hand, tens rather than thousands, so the extra queries cost little.

use bi_store::StoreError;
use bi_store::models::{Folder, Project};
use bi_store::repos::{folders, projects};
use sqlx::SqlitePool;

/// The folder with `id` and the project it belongs to, or `NotFound`.
pub async fn folder(pool: &SqlitePool, id: i64) -> Result<(Project, Folder), StoreError> {
    for project in projects::list(pool).await? {
        let found = folders::list(pool, project.id)
            .await?
            .into_iter()
            .find(|folder| folder.id == id);
        if let Some(folder) = found {
            return Ok((project, folder));
        }
    }
    Err(StoreError::NotFound)
}

#[cfg(test)]
mod tests {
    use bi_store::StoreError;

    use super::folder;
    use crate::test_support::{self, fixtures};

    #[tokio::test]
    async fn finds_the_folder_in_any_project() {
        let (_dir, state) = test_support::state().await.unwrap();
        let a = fixtures::project(&state.pool, "a", true).await;
        let b = fixtures::project(&state.pool, "b", false).await;
        fixtures::folder(&state.pool, a.id, "A", 0).await;
        let wanted = fixtures::folder(&state.pool, b.id, "B", 0).await;
        let (project, found) = folder(&state.pool, wanted.id).await.unwrap();
        assert_eq!((project, found), (b, wanted));
        assert!(matches!(
            folder(&state.pool, 999).await,
            Err(StoreError::NotFound)
        ));
    }
}
