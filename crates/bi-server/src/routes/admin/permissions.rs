//! `/admin/permissions`: project grants and folder grants. Who may see what
//! with them is decided in `rbac.rs`; these routes only store them.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::models::{FolderPermission, ProjectPermission, UserPermissions};
use bi_store::repos::permissions;
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::lookup;
use crate::rbac;
use crate::routes::input::{JsonBody, PathParams, QueryParams};
use crate::state::AppState;

/// One `project_permissions` row, the same in requests and responses.
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectGrant {
    user_id: i64,
    project_id: i64,
    all_folders: bool,
    can_browse_tables: bool,
}

impl From<ProjectPermission> for ProjectGrant {
    fn from(perm: ProjectPermission) -> Self {
        Self {
            user_id: perm.user_id,
            project_id: perm.project_id,
            all_folders: perm.all_folders,
            can_browse_tables: perm.can_browse_tables,
        }
    }
}

impl From<ProjectGrant> for ProjectPermission {
    fn from(grant: ProjectGrant) -> Self {
        Self {
            user_id: grant.user_id,
            project_id: grant.project_id,
            all_folders: grant.all_folders,
            can_browse_tables: grant.can_browse_tables,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct FolderGrant {
    user_id: i64,
    folder_id: i64,
    project_id: i64,
}

impl From<FolderPermission> for FolderGrant {
    fn from(perm: FolderPermission) -> Self {
        Self {
            user_id: perm.user_id,
            folder_id: perm.folder_id,
            project_id: perm.project_id,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct PermissionsBody {
    projects: Vec<ProjectGrant>,
    folders: Vec<FolderGrant>,
}

impl From<UserPermissions> for PermissionsBody {
    fn from(perms: UserPermissions) -> Self {
        Self {
            projects: perms.projects.into_iter().map(ProjectGrant::from).collect(),
            folders: perms.folders.into_iter().map(FolderGrant::from).collect(),
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PermissionsQuery {
    user_id: i64,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProjectGrantUpdate {
    all_folders: bool,
    can_browse_tables: bool,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewFolderGrant {
    user_id: i64,
    folder_id: i64,
}

pub async fn for_user(
    _admin: AdminUser,
    State(state): State<AppState>,
    QueryParams(query): QueryParams<PermissionsQuery>,
) -> Result<Json<PermissionsBody>, AppError> {
    let perms = permissions::for_user(&state.pool, query.user_id).await?;
    Ok(Json(perms.into()))
}

pub async fn grant_project(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(grant): JsonBody<ProjectGrant>,
) -> Result<(StatusCode, Json<ProjectGrant>), AppError> {
    let perm = ProjectPermission::from(grant);
    permissions::grant_project(&state.pool, &perm).await?;
    Ok((StatusCode::CREATED, Json(perm.into())))
}

pub async fn update_project(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams((user_id, project_id)): PathParams<(i64, i64)>,
    JsonBody(update): JsonBody<ProjectGrantUpdate>,
) -> Result<Json<ProjectGrant>, AppError> {
    let perm = ProjectPermission {
        user_id,
        project_id,
        all_folders: update.all_folders,
        can_browse_tables: update.can_browse_tables,
    };
    permissions::update_project(&state.pool, &perm).await?;
    Ok(Json(perm.into()))
}

/// The user's grants on the project's folders go too, in the same transaction.
pub async fn revoke_project(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams((user_id, project_id)): PathParams<(i64, i64)>,
) -> Result<StatusCode, AppError> {
    permissions::revoke_project(&state.pool, user_id, project_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn grant_folder(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(grant): JsonBody<NewFolderGrant>,
) -> Result<(StatusCode, Json<FolderGrant>), AppError> {
    let (project, _folder) = lookup::folder(&state.pool, grant.folder_id).await?;
    let perms = permissions::for_user(&state.pool, grant.user_id).await?;
    if !rbac::has_project_grant(&perms, project.id) {
        return Err(AppError::ProjectPermissionRequired);
    }
    permissions::grant_folder(&state.pool, grant.user_id, grant.folder_id).await?;
    let body = FolderGrant {
        user_id: grant.user_id,
        folder_id: grant.folder_id,
        project_id: project.id,
    };
    Ok((StatusCode::CREATED, Json(body)))
}

pub async fn revoke_folder(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams((user_id, folder_id)): PathParams<(i64, i64)>,
) -> Result<StatusCode, AppError> {
    permissions::revoke_folder(&state.pool, user_id, folder_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::{Value, json};

    use crate::test_support::{self, call, fixtures, signed_in};

    const URI: &str = "/api/v1/admin/permissions";
    const PROJECTS: &str = "/api/v1/admin/permissions/projects";
    const FOLDERS: &str = "/api/v1/admin/permissions/folders";

    fn grant(user_id: i64, project_id: i64, all_folders: bool, can_browse_tables: bool) -> Value {
        json!({
            "user_id": user_id, "project_id": project_id,
            "all_folders": all_folders, "can_browse_tables": can_browse_tables
        })
    }

    #[tokio::test]
    async fn grant_update_and_read_a_users_permissions() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let (u, p, f) = (viewer.id, project.id, folder.id);

        let body = grant(u, p, false, true);
        let sent = call(&state, Method::POST, PROJECTS, &cookie, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!((sent.status, &sent.body), (StatusCode::CREATED, &body));

        let update = json!({ "all_folders": true, "can_browse_tables": false });
        let uri = format!("{PROJECTS}/{u}/{p}");
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(update))
            .await
            .unwrap();
        assert_eq!(
            (sent.status, &sent.body),
            (StatusCode::OK, &grant(u, p, true, false))
        );

        let body = json!({ "user_id": u, "folder_id": f });
        let sent = call(&state, Method::POST, FOLDERS, &cookie, Some(body))
            .await
            .unwrap();
        let folder_grant = json!({ "user_id": u, "folder_id": f, "project_id": p });
        assert_eq!(
            (sent.status, &sent.body),
            (StatusCode::CREATED, &folder_grant)
        );

        let uri = format!("{URI}?user_id={u}");
        let read = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(
            read.body,
            json!({ "projects": [grant(u, p, true, false)], "folders": [folder_grant] })
        );
    }

    #[tokio::test]
    async fn revoking_the_project_removes_its_folder_grants() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let (u, p, f) = (viewer.id, project.id, folder.id);
        let body = grant(u, p, false, false);
        call(&state, Method::POST, PROJECTS, &cookie, Some(body))
            .await
            .unwrap();
        let body = json!({ "user_id": u, "folder_id": f });
        let sent = call(&state, Method::POST, FOLDERS, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);

        let uri = format!("{PROJECTS}/{u}/{p}");
        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
        let uri = format!("{URI}?user_id={u}");
        let read = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(read.body, json!({ "projects": [], "folders": [] }));
    }

    #[tokio::test]
    async fn folder_grant_without_a_project_grant_is_refused() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let sales = fixtures::project(&state.pool, "sales", true).await;
        let other = fixtures::project(&state.pool, "other", true).await;
        let folder = fixtures::folder(&state.pool, sales.id, "Main", 0).await;
        // A grant on another project does not count for this folder.
        let body = grant(viewer.id, other.id, true, false);
        call(&state, Method::POST, PROJECTS, &cookie, Some(body))
            .await
            .unwrap();

        let body = json!({ "user_id": viewer.id, "folder_id": folder.id });
        let sent = call(&state, Method::POST, FOLDERS, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({ "code": "project_permission_required" }));

        let missing = json!({ "user_id": viewer.id, "folder_id": 999 });
        let sent = call(&state, Method::POST, FOLDERS, &cookie, Some(missing))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn repeated_grants_conflict_and_missing_ones_are_not_found() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let (u, p) = (viewer.id, project.id);
        let body = grant(u, p, true, false);
        call(&state, Method::POST, PROJECTS, &cookie, Some(body.clone()))
            .await
            .unwrap();
        let sent = call(&state, Method::POST, PROJECTS, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({ "code": "conflict" }));

        let uri = format!("{FOLDERS}/{u}/1");
        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
        let update = json!({ "all_folders": true, "can_browse_tables": true });
        let uri = format!("{PROJECTS}/{u}/999");
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(update))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }
}
