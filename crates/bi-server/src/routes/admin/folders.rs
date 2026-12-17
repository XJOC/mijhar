//! `/admin/folders`: the tree as a flat list, and creating, renaming, moving
//! and deleting folders. A folder without a parent is a project. A builder
//! does all of it under the folders they build in (`routes::build`); the rules
//! that keep the tree a tree are `bi-store`'s.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::StoreError;
use bi_store::models::Folder;
use bi_store::repos::folders::{self, FolderError, FolderInput};
use bi_store::repos::permissions;
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::rbac;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, PathParams, not_blank, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct FolderBody {
    id: i64,
    parent_id: Option<i64>,
    name: String,
    sort_order: i64,
}

impl From<Folder> for FolderBody {
    fn from(folder: Folder) -> Self {
        Self {
            id: folder.id,
            parent_id: folder.parent_id,
            name: folder.name,
            sort_order: folder.sort_order,
        }
    }
}

/// The body of both create and update: a `PUT` with another parent moves the
/// folder and everything in it.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FolderFields {
    // Naming a function makes the field required: `null` is a project, and a
    // body that leaves it out is refused rather than read as one.
    #[serde(deserialize_with = "Option::deserialize")]
    parent_id: Option<i64>,
    name: String,
    sort_order: i64,
}

impl FolderFields {
    fn checked(self) -> Result<FolderInput, AppError> {
        require(not_blank(&self.name))?;
        Ok(FolderInput {
            parent_id: self.parent_id,
            name: self.name,
            sort_order: self.sort_order,
        })
    }
}

/// A change that would break the tree is a bad value in the body.
fn refused(error: FolderError) -> AppError {
    match error {
        FolderError::Refused(rule) => {
            tracing::debug!(rule, "folder not saved");
            AppError::InvalidInput
        }
        FolderError::Store(error) => error.into(),
    }
}

/// Every folder for an admin; for a builder those of their tree.
pub async fn list(
    user: BuildUser,
    State(state): State<AppState>,
) -> Result<Json<Vec<FolderBody>>, AppError> {
    let folders = folders::list(&state.pool).await?;
    let listed = folders.into_iter().filter(|folder| user.lists(folder.id));
    Ok(Json(listed.map(FolderBody::from).collect()))
}

#[derive(Debug, Serialize)]
pub struct Viewers {
    user_ids: Vec<i64>,
}

/// The active users who see the folder, for choosing who a message may go to.
pub async fn viewers(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<Json<Viewers>, AppError> {
    let tree = folders::tree(&state.pool).await?;
    if tree.get(id).is_none() {
        return Err(StoreError::NotFound.into());
    }
    let showing = rbac::grants_that_show(&tree, id);
    let user_ids = permissions::active_users_holding(&state.pool, &showing)
        .await?
        .into_iter()
        .filter(|&(_, role, holds_one)| rbac::sees_holding(role, holds_one))
        .map(|(user_id, _, _)| user_id)
        .collect();
    Ok(Json(Viewers { user_ids }))
}

pub async fn create(
    user: BuildUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<FolderFields>,
) -> Result<(StatusCode, Json<FolderBody>), AppError> {
    user.require_parent(body.parent_id)?;
    let folder = folders::create_at(&state.pool, &body.checked()?, user.revision())
        .await
        .map_err(refused)?;
    Ok((StatusCode::CREATED, Json(folder.into())))
}

pub async fn update(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<FolderFields>,
) -> Result<Json<FolderBody>, AppError> {
    let parent = user.managed_folder(id)?.parent_id;
    user.require_parent(body.parent_id)?;
    if body.parent_id != parent {
        user.require_movable(&state.pool, id).await?;
    }
    let folder = folders::update_at(&state.pool, id, &body.checked()?, user.revision())
        .await
        .map_err(refused)?;
    Ok(Json(folder.into()))
}

pub async fn delete(
    user: BuildUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    user.managed_folder(id)?;
    folders::delete_at(&state.pool, id, user.revision()).await?;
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

    const URI: &str = "/api/v1/admin/folders";

    async fn admin() -> (tempfile::TempDir, AppState, String) {
        let (dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        (dir, state, cookie)
    }

    fn fields(parent_id: Option<i64>, name: &str, sort_order: i64) -> Value {
        json!({ "parent_id": parent_id, "name": name, "sort_order": sort_order })
    }

    async fn post(state: &AppState, cookie: &str, body: Value) -> Sent {
        call(state, Method::POST, URI, cookie, Some(body))
            .await
            .unwrap()
    }

    async fn put(state: &AppState, cookie: &str, id: i64, body: Value) -> Sent {
        let uri = format!("{URI}/{id}");
        call(state, Method::PUT, &uri, cookie, Some(body))
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn create_move_list_and_delete() {
        let (_dir, state, cookie) = admin().await;
        let sent = post(&state, &cookie, fields(None, "Retail", 0)).await;
        assert_eq!(sent.status, StatusCode::CREATED);
        let retail = sent.body["id"].as_i64().unwrap();
        assert_eq!(
            sent.body,
            json!({ "id": retail, "parent_id": null, "name": "Retail", "sort_order": 0 })
        );
        let people = fixtures::folder(&state.pool, "People", 1).await.id;
        let sent = post(&state, &cookie, fields(Some(people), "Sales", 2)).await;
        assert_eq!(sent.status, StatusCode::CREATED);
        let sales = sent.body["id"].as_i64().unwrap();

        // Moved into the other project, renamed on the way.
        let sent = put(&state, &cookie, sales, fields(Some(retail), "Shops", 3)).await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(
            sent.body,
            json!({ "id": sales, "parent_id": retail, "name": "Shops", "sort_order": 3 })
        );

        let list = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(
            list.body,
            json!([
                { "id": retail, "parent_id": null, "name": "Retail", "sort_order": 0 },
                { "id": people, "parent_id": null, "name": "People", "sort_order": 1 },
                { "id": sales, "parent_id": retail, "name": "Shops", "sort_order": 3 },
            ])
        );

        let uri = format!("{URI}/{sales}");
        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::NO_CONTENT, Value::Null)
        );
    }

    #[tokio::test]
    async fn a_folder_with_a_dashboard_or_a_folder_in_it_is_not_empty() {
        let (_dir, state, cookie) = admin().await;
        let project = fixtures::folder(&state.pool, "Retail", 0).await;
        let folder = fixtures::subfolder(&state.pool, project.id, "Main", 0).await;
        fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        for id in [project.id, folder.id] {
            let uri = format!("{URI}/{id}");
            let sent = call(&state, Method::DELETE, &uri, &cookie, None)
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::CONFLICT, "{id}");
            assert_eq!(sent.body, json!({ "code": "not_empty" }));
        }
    }

    /// The admin, who holds a grant of their own and who gets one from a
    /// role, on the folder or above it; no one else, and no one inactive.
    #[tokio::test]
    async fn the_viewers_of_a_folder_are_listed() {
        let (_dir, state, cookie) = admin().await;
        let project = fixtures::folder(&state.pool, "Retail", 0).await.id;
        let child = fixtures::subfolder(&state.pool, project, "Shops", 0)
            .await
            .id;
        let other = fixtures::folder(&state.pool, "People", 1).await.id;
        let role = roles::role(&state.pool, "Sales", &[(project, false)], &[]).await;
        let elsewhere = roles::role(&state.pool, "HR", &[(other, true)], &[]).await;
        let (by_role, _) = roles::holder(&state.pool, "r@x.com", role).await;
        let (gone, _) = roles::holder(&state.pool, "g@x.com", role).await;
        users::update(&state.pool, gone.id, role, false)
            .await
            .unwrap();
        roles::holder(&state.pool, "e@x.com", elsewhere).await;
        let (own, _) = signed_in(&state.pool, "o@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        fixtures::grant_folder(&state.pool, own.id, child).await;
        let admin_id = users::find_by_email(&state.pool, "a@x.com")
            .await
            .unwrap()
            .unwrap()
            .id;

        let viewers = async |folder: i64| {
            let uri = format!("{URI}/{folder}/viewers");
            call(&state, Method::GET, &uri, &cookie, None)
                .await
                .unwrap()
        };
        let sent = viewers(child).await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(
            sent.body,
            json!({ "user_ids": [admin_id, by_role.id, own.id] })
        );
        // The grant on the folder below does not reach up.
        let sent = viewers(project).await;
        assert_eq!(sent.body, json!({ "user_ids": [admin_id, by_role.id] }));
        let missing = viewers(999).await;
        assert_eq!(missing.status, StatusCode::NOT_FOUND);
        assert_eq!(missing.body, json!({ "code": "not_found" }));
    }

    #[tokio::test]
    async fn bad_folder_input_is_rejected() {
        let (_dir, state, cookie) = admin().await;
        let project = fixtures::folder(&state.pool, "Retail", 0).await;
        let child = fixtures::subfolder(&state.pool, project.id, "Main", 0).await;
        let refused = [
            fields(None, "  ", 0),
            fields(Some(999), "Main", 0),
            json!({ "name": "no parent field", "sort_order": 0 }),
            json!({ "parent_id": null, "name": "no order" }),
            json!({ "parent_id": null, "name": "extra", "sort_order": 0, "project_id": 1 }),
        ];
        for body in refused {
            let sent = post(&state, &cookie, body.clone()).await;
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{body}");
        }
        for parent in [project.id, child.id] {
            let body = fields(Some(parent), "Retail", 0);
            let sent = put(&state, &cookie, project.id, body).await;
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{parent}");
        }
        let missing = put(&state, &cookie, 999, fields(None, "Main", 0)).await;
        assert_eq!(missing.status, StatusCode::NOT_FOUND);
    }
}
