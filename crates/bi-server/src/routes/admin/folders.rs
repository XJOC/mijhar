//! `/admin/folders`. A folder stays in the project it was created in:
//! `bi-store` has no move, and moving would carry its dashboards across
//! databases.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::models::Folder;
use bi_store::repos::folders;
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::routes::input::{JsonBody, PathParams, QueryParams, not_blank, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct FolderBody {
    id: i64,
    project_id: i64,
    name: String,
    sort_order: i64,
}

impl From<Folder> for FolderBody {
    fn from(folder: Folder) -> Self {
        Self {
            id: folder.id,
            project_id: folder.project_id,
            name: folder.name,
            sort_order: folder.sort_order,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FolderQuery {
    project_id: i64,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewFolder {
    project_id: i64,
    name: String,
    sort_order: i64,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FolderUpdate {
    name: String,
    sort_order: i64,
}

pub async fn list(
    _admin: AdminUser,
    State(state): State<AppState>,
    QueryParams(query): QueryParams<FolderQuery>,
) -> Result<Json<Vec<FolderBody>>, AppError> {
    let folders = folders::list(&state.pool, query.project_id).await?;
    Ok(Json(folders.into_iter().map(FolderBody::from).collect()))
}

pub async fn create(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<NewFolder>,
) -> Result<(StatusCode, Json<FolderBody>), AppError> {
    require(not_blank(&input.name))?;
    let folder =
        folders::create(&state.pool, input.project_id, &input.name, input.sort_order).await?;
    Ok((StatusCode::CREATED, Json(folder.into())))
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(input): JsonBody<FolderUpdate>,
) -> Result<Json<FolderBody>, AppError> {
    require(not_blank(&input.name))?;
    let folder = folders::update(&state.pool, id, &input.name, input.sort_order).await?;
    Ok(Json(folder.into()))
}

pub async fn delete(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    folders::delete(&state.pool, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::{Value, json};

    use crate::test_support::{self, call, fixtures, signed_in};

    const URI: &str = "/api/v1/admin/folders";

    #[tokio::test]
    async fn create_update_list_and_delete() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let body = json!({ "project_id": project.id, "name": "Second", "sort_order": 2 });
        let sent = call(&state, Method::POST, URI, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let id = sent.body["id"].as_i64().unwrap();
        assert_eq!(
            sent.body,
            json!({ "id": id, "project_id": project.id, "name": "Second", "sort_order": 2 })
        );
        fixtures::folder(&state.pool, project.id, "First", 1).await;

        let uri = format!("{URI}/{id}");
        let body = json!({ "name": "Renamed", "sort_order": 0 });
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["name"], json!("Renamed"));

        let list_uri = format!("{URI}?project_id={}", project.id);
        let list = call(&state, Method::GET, &list_uri, &cookie, None)
            .await
            .unwrap();
        let names: Vec<_> = list
            .body
            .as_array()
            .unwrap()
            .iter()
            .map(|f| f["name"].clone())
            .collect();
        assert_eq!(names, [json!("Renamed"), json!("First")]);

        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
        assert_eq!(sent.body, Value::Null);
    }

    #[tokio::test]
    async fn folder_with_a_dashboard_is_not_empty() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        let uri = format!("{URI}/{}", folder.id);
        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({ "code": "not_empty" }));
    }

    #[tokio::test]
    async fn bad_folder_input_is_rejected() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let blank = json!({ "project_id": project.id, "name": "  ", "sort_order": 0 });
        let sent = call(&state, Method::POST, URI, &cookie, Some(blank))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);

        let no_project = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(no_project.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(no_project.body, json!({ "code": "invalid_input" }));

        let missing = json!({ "project_id": 99, "name": "Main", "sort_order": 0 });
        let sent = call(&state, Method::POST, URI, &cookie, Some(missing))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }
}
