//! Whether a user may open a dashboard, for the routes that name one by id.

use bi_store::models::{Dashboard, Project, User, UserPermissions};
use bi_store::repos::{dashboards, folders, projects};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::rbac;

/// A dashboard the user may open, with the project its folder is in.
pub struct OpenDashboard {
    pub dashboard: Dashboard,
    pub project: Project,
}

/// A dashboard that does not exist is `404`; one in a folder (or a project
/// for a viewer) the user may not open is `403`.
pub async fn open_dashboard(
    pool: &SqlitePool,
    user: &User,
    perms: &UserPermissions,
    id: i64,
) -> Result<OpenDashboard, AppError> {
    let dashboard = dashboards::get(pool, id).await?;
    let folder = folders::get(pool, dashboard.folder_id).await?;
    let project = projects::get(pool, folder.project_id).await?;
    if !rbac::can_open_folder(user.role, perms, &project, &folder) {
        return Err(AppError::Forbidden);
    }
    Ok(OpenDashboard { dashboard, project })
}
