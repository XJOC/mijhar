//! `/admin/permissions`: grants on folders, which hold for everything under
//! them, and grants to browse a database. What they open is decided in
//! `rbac.rs`; these routes only store them.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::StoreError;
use bi_store::models::{DatabasePermission, FolderPermission, UserPermissions};
use bi_store::repos::roles::{self, RoleGrants};
use bi_store::repos::{permissions, users};
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::input::{JsonBody, PathParams, QueryParams};
use crate::state::AppState;

/// One folder grant, the same in requests and responses.
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FolderGrant {
    user_id: i64,
    folder_id: i64,
}

/// One database grant, the same in requests and responses.
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DatabaseGrant {
    user_id: i64,
    project_id: i64,
}

impl From<FolderPermission> for FolderGrant {
    fn from(perm: FolderPermission) -> Self {
        Self {
            user_id: perm.user_id,
            folder_id: perm.folder_id,
        }
    }
}

impl From<DatabasePermission> for DatabaseGrant {
    fn from(perm: DatabasePermission) -> Self {
        Self {
            user_id: perm.user_id,
            project_id: perm.project_id,
        }
    }
}

/// The person's own grants, and apart from them what their written role
/// grants, which only the role changes.
#[derive(Debug, Serialize)]
pub struct PermissionsBody {
    folders: Vec<FolderGrant>,
    databases: Vec<DatabaseGrant>,
    from_role: RoleGrants,
}

impl PermissionsBody {
    fn new(own: UserPermissions, from_role: RoleGrants) -> Self {
        Self {
            folders: own.folders.into_iter().map(FolderGrant::from).collect(),
            databases: own.databases.into_iter().map(DatabaseGrant::from).collect(),
            from_role,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PermissionsQuery {
    user_id: i64,
}

pub async fn for_user(
    _admin: AdminUser,
    State(state): State<AppState>,
    QueryParams(query): QueryParams<PermissionsQuery>,
) -> Result<Json<PermissionsBody>, AppError> {
    let own = permissions::own(&state.pool, query.user_id).await?;
    let from_role = role_grants(&state, query.user_id).await?;
    Ok(Json(PermissionsBody::new(own, from_role)))
}

/// Nothing for a person without a written role, and for no person at all.
async fn role_grants(state: &AppState, user_id: i64) -> Result<RoleGrants, AppError> {
    let role_id = match users::get(&state.pool, user_id).await {
        Ok(user) => user.role_id,
        Err(StoreError::NotFound) => None,
        Err(other) => return Err(other.into()),
    };
    match role_id {
        Some(id) => Ok(roles::grants(&state.pool, id).await?),
        None => Ok(RoleGrants::default()),
    }
}

/// A grant under a granted folder is allowed and adds nothing.
pub async fn grant_folder(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(grant): JsonBody<FolderGrant>,
) -> Result<(StatusCode, Json<FolderGrant>), AppError> {
    permissions::grant_folder(&state.pool, grant.user_id, grant.folder_id).await?;
    Ok((StatusCode::CREATED, Json(grant)))
}

pub async fn revoke_folder(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams((user_id, folder_id)): PathParams<(i64, i64)>,
) -> Result<StatusCode, AppError> {
    permissions::revoke_folder(&state.pool, user_id, folder_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn grant_database(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(grant): JsonBody<DatabaseGrant>,
) -> Result<(StatusCode, Json<DatabaseGrant>), AppError> {
    permissions::grant_database(&state.pool, grant.user_id, grant.project_id).await?;
    Ok((StatusCode::CREATED, Json(grant)))
}

pub async fn revoke_database(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams((user_id, project_id)): PathParams<(i64, i64)>,
) -> Result<StatusCode, AppError> {
    permissions::revoke_database(&state.pool, user_id, project_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use bi_store::repos::users;
    use serde_json::{Value, json};

    use crate::state::AppState;
    use crate::test_support::{self, Sent, call, fixtures, roles, signed_in};

    const URI: &str = "/api/v1/admin/permissions";
    const FOLDERS: &str = "/api/v1/admin/permissions/folders";
    const DATABASES: &str = "/api/v1/admin/permissions/databases";

    /// An admin's cookie, a viewer, a folder and a database.
    struct Seed {
        _dir: tempfile::TempDir,
        state: AppState,
        cookie: String,
        user: i64,
        folder: i64,
        database: i64,
    }

    async fn seed() -> Seed {
        let (dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let folder = fixtures::folder(&state.pool, "Retail", 0).await;
        let database = fixtures::project(&state.pool, "sales", true).await;
        Seed {
            _dir: dir,
            state,
            cookie,
            user: viewer.id,
            folder: folder.id,
            database: database.id,
        }
    }

    async fn send(seed: &Seed, method: Method, uri: &str, body: Option<Value>) -> Sent {
        call(&seed.state, method, uri, &seed.cookie, body)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn grant_read_and_revoke_both_kinds() {
        let seed = seed().await;
        let (u, f, d) = (seed.user, seed.folder, seed.database);
        let folder = json!({ "user_id": u, "folder_id": f });
        let sent = send(&seed, Method::POST, FOLDERS, Some(folder.clone())).await;
        assert_eq!((sent.status, &sent.body), (StatusCode::CREATED, &folder));
        let database = json!({ "user_id": u, "project_id": d });
        let sent = send(&seed, Method::POST, DATABASES, Some(database.clone())).await;
        assert_eq!((sent.status, &sent.body), (StatusCode::CREATED, &database));

        let uri = format!("{URI}?user_id={u}");
        let read = send(&seed, Method::GET, &uri, None).await;
        assert_eq!(
            read.body,
            json!({ "folders": [folder], "databases": [database], "from_role": no_role() })
        );

        for uri in [format!("{FOLDERS}/{u}/{f}"), format!("{DATABASES}/{u}/{d}")] {
            let sent = send(&seed, Method::DELETE, &uri, None).await;
            assert_eq!(sent.status, StatusCode::NO_CONTENT, "{uri}");
            let again = send(&seed, Method::DELETE, &uri, None).await;
            assert_eq!(again.status, StatusCode::NOT_FOUND, "{uri}");
        }
        let uri = format!("{URI}?user_id={u}");
        let read = send(&seed, Method::GET, &uri, None).await;
        assert_eq!(
            read.body,
            json!({ "folders": [], "databases": [], "from_role": no_role() })
        );
    }

    fn no_role() -> Value {
        json!({ "folders": [], "databases": [] })
    }

    /// What the role grants is shown apart, and never as the person's own.
    #[tokio::test]
    async fn the_grants_of_the_role_are_listed_apart() {
        let seed = seed().await;
        let (u, f, d) = (seed.user, seed.folder, seed.database);
        let role = roles::role(&seed.state.pool, "Sales", &[(f, true)], &[d]).await;
        users::update(&seed.state.pool, u, Role::Viewer, true, Some(role))
            .await
            .unwrap();
        let read = send(&seed, Method::GET, &format!("{URI}?user_id={u}"), None).await;
        assert_eq!(
            read.body,
            json!({
                "folders": [], "databases": [],
                "from_role": {
                    "folders": [{ "folder_id": f, "can_build": true }],
                    "databases": [{ "project_id": d }],
                }
            })
        );
    }

    #[tokio::test]
    async fn repeated_grants_conflict_and_missing_things_are_not_found() {
        let seed = seed().await;
        let (u, f, d) = (seed.user, seed.folder, seed.database);
        for (uri, body) in [
            (FOLDERS, json!({ "user_id": u, "folder_id": f })),
            (DATABASES, json!({ "user_id": u, "project_id": d })),
        ] {
            send(&seed, Method::POST, uri, Some(body.clone())).await;
            let sent = send(&seed, Method::POST, uri, Some(body)).await;
            assert_eq!(sent.status, StatusCode::CONFLICT, "{uri}");
            assert_eq!(sent.body, json!({ "code": "conflict" }), "{uri}");
        }
        for (uri, body) in [
            (FOLDERS, json!({ "user_id": u, "folder_id": 999 })),
            (DATABASES, json!({ "user_id": u, "project_id": 999 })),
            (FOLDERS, json!({ "user_id": 999, "folder_id": f })),
        ] {
            let sent = send(&seed, Method::POST, uri, Some(body)).await;
            assert_eq!(sent.status, StatusCode::NOT_FOUND, "{uri}");
        }
        // A grant is a folder or a database, never both.
        let both = json!({ "user_id": u, "folder_id": f, "project_id": d });
        let sent = send(&seed, Method::POST, FOLDERS, Some(both)).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
}
