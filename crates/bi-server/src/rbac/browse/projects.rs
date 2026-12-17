use bi_store::StoreError;
use bi_store::models::User;
use bi_store::repos::permissions::selection::{SelectedTable, validate};
use futures_util::TryStreamExt;
use sqlx::SqlitePool;

use super::{check_account, is_admin};
use crate::error::AppError;

// Same upper bound as protected content discovery. Never return a truncated grant set.
const MAX_PROJECTS: usize = 65_536;

/// Additional discovery candidates only. Resolve again before browsing any table.
pub(crate) async fn selected_projects(
    pool: &SqlitePool,
    user: &User,
) -> Result<Vec<i64>, AppError> {
    let mut tx = pool.begin().await.map_err(StoreError::from)?;
    check_account(&mut tx, user).await?;
    let mut ids = Vec::new();
    if !is_admin(user.role) {
        // SelectedTable also deserializes positional arrays. Match the store's
        // object-only decoder before invoking the shared selection validator.
        let mut rows = sqlx::query_as::<_, (i64, String)>(
            "SELECT sc.project_id, sc.selection_json
             FROM role_field_scopes sc
             JOIN roles r ON r.id = sc.role_id AND r.is_admin = 0
             JOIN role_projects rp USING (role_id, project_id)
             JOIN field_sources fs USING (project_id)
             JOIN projects p ON p.id = sc.project_id
             WHERE sc.role_id = ? AND sc.mode = 'selected' AND rp.builder_only = 1
               AND fs.suspended = 0 AND fs.source_revision > 0
               AND p.is_active = 1 AND p.kind = 'mysql'
               AND octet_length(sc.selection_json) BETWEEN 1 AND 65536
               AND CASE WHEN json_valid(sc.selection_json) THEN NOT EXISTS (
                   SELECT 1 FROM json_each(sc.selection_json) WHERE type <> 'object'
               ) ELSE 0 END
             ORDER BY sc.project_id LIMIT ?",
        )
        .bind(user.role_id)
        .bind(MAX_PROJECTS as i64 + 1)
        .fetch(&mut *tx);
        let mut count = 0;
        while let Some((id, json)) = rows.try_next().await.map_err(StoreError::from)? {
            count += 1;
            if count > MAX_PROJECTS {
                return Err(AppError::Forbidden);
            }
            if let Ok(tables) = serde_json::from_str::<Vec<SelectedTable>>(&json)
                && validate(&tables).is_ok()
            {
                ids.push(id);
            }
        }
    }
    tx.commit().await.map_err(StoreError::from)?;
    Ok(ids)
}
