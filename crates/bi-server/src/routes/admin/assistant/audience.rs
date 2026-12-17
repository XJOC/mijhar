use super::digest;
use crate::{error::AppError, rbac};
use bi_store::{StoreError, models::Role};
use futures_util::TryStreamExt;
use serde::Serialize;
use sqlx::SqliteConnection;

#[derive(Serialize)]
pub(super) struct Audience {
    pub(super) count: usize,
    fingerprint: String,
}

#[derive(sqlx::FromRow)]
struct Viewer {
    id: i64,
    role_id: i64,
    role: Role,
    can_build: Option<bool>,
    builder_only: Option<i64>,
    source_revision: Option<i64>,
    suspended: Option<bool>,
    all_fields: bool,
}

impl Viewer {
    fn eligible(&self) -> bool {
        let Some(revision) = self.source_revision else {
            // Legacy dashboards require folder access alone.
            return true;
        };
        revision > 0
            && self.suspended == Some(false)
            && (rbac::is_admin(self.role)
                || (self.all_fields && matches!(self.builder_only, Some(0 | 1))))
    }
}

// Each proposal uses the single active database pinned by grant::bound.
const VIEWERS: &str = "
    WITH visible AS (
        SELECT role_id, MAX(can_build) AS can_build FROM role_folders
        WHERE folder_id IN (SELECT value FROM json_each(?1))
        GROUP BY role_id
    )
    SELECT u.id, u.role_id, u.role, v.can_build, p.builder_only,
           f.source_revision, f.suspended,
           (s.mode IS 'all' AND s.selection_json IS NULL) AS all_fields
    FROM user_accounts u
    LEFT JOIN visible v ON v.role_id = u.role_id
    LEFT JOIN role_projects p ON p.role_id = u.role_id AND p.project_id = ?2
    LEFT JOIN field_sources f ON f.project_id = ?2
    LEFT JOIN role_field_scopes s ON s.role_id = u.role_id AND s.project_id = ?2
    WHERE u.is_active ORDER BY u.id";

pub(super) async fn load(
    conn: &mut SqliteConnection,
    showing: &[i64],
    project: i64,
) -> Result<Audience, AppError> {
    let revision: i64 = sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
        .fetch_one(&mut *conn)
        .await
        .map_err(StoreError::from)?;
    let folders =
        serde_json::to_string(showing).map_err(|_| AppError::Internal("assistant encoding"))?;
    let mut rows = sqlx::query_as::<_, Viewer>(VIEWERS)
        .bind(folders)
        .bind(project)
        .fetch(conn);
    let mut count = 0;
    // Keep only the running digest, even for a folder shared with every account.
    let mut fingerprint = digest(&(project, revision))?;
    while let Some(viewer) = rows.try_next().await.map_err(StoreError::from)? {
        if !rbac::sees_holding(viewer.role, viewer.can_build.is_some()) {
            continue;
        }
        if !viewer.eligible() {
            return Err(AppError::Forbidden);
        }
        fingerprint = digest(&(
            fingerprint,
            viewer.id,
            viewer.role_id,
            rbac::is_admin(viewer.role),
            viewer.can_build,
            viewer.builder_only,
            viewer.source_revision,
            viewer.all_fields,
        ))?;
        count += 1;
    }
    Ok(Audience { count, fingerprint })
}
