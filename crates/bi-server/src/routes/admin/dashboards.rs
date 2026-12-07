//! `/admin/dashboards`. The list is the workspace tree and the full read is
//! `GET /dashboards/:id`, so only writes live here. A dashboard stays in the
//! folder it was created in.

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::{Dashboard, Layout};
use bi_store::repos::dashboards::{self, DashboardInput};
use serde::{Deserialize, Serialize};

use crate::auth::AdminUser;
use crate::error::AppError;
use crate::query::filters;
use crate::routes::input::{JsonBody, PathParams, not_blank, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct DashboardBody {
    id: i64,
    folder_id: i64,
    title: String,
    description: String,
    layout: Layout,
    filters: Vec<DashboardFilter>,
}

impl From<Dashboard> for DashboardBody {
    fn from(dashboard: Dashboard) -> Self {
        Self {
            id: dashboard.id,
            folder_id: dashboard.folder_id,
            title: dashboard.title,
            description: dashboard.description,
            layout: dashboard.layout,
            filters: dashboard.filters,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewDashboard {
    folder_id: i64,
    title: String,
    description: String,
    layout: Layout,
    filters: Vec<DashboardFilter>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DashboardUpdate {
    title: String,
    description: String,
    layout: Layout,
    filters: Vec<DashboardFilter>,
}

pub async fn create(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<NewDashboard>,
) -> Result<(StatusCode, Json<DashboardBody>), AppError> {
    let input = validate(body.title, body.description, body.layout, body.filters)?;
    let dashboard = dashboards::create(&state.pool, body.folder_id, &input).await?;
    Ok((StatusCode::CREATED, Json(dashboard.into())))
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<DashboardUpdate>,
) -> Result<Json<DashboardBody>, AppError> {
    let input = validate(body.title, body.description, body.layout, body.filters)?;
    let dashboard = dashboards::update(&state.pool, id, &input).await?;
    state.cache.forget_dashboard(id);
    Ok(Json(dashboard.into()))
}

/// Its widgets go with it.
pub async fn delete(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
) -> Result<StatusCode, AppError> {
    dashboards::delete(&state.pool, id).await?;
    state.cache.forget_dashboard(id);
    Ok(StatusCode::NO_CONTENT)
}

fn validate(
    title: String,
    description: String,
    layout: Layout,
    filters: Vec<DashboardFilter>,
) -> Result<DashboardInput, AppError> {
    require(not_blank(&title) && filters::names_are_valid(&filters))?;
    Ok(DashboardInput {
        title,
        description,
        layout,
        filters,
    })
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use bi_store::repos::{dashboards, widgets};
    use serde_json::{Value, json};

    use crate::test_support::{self, call, fixtures, signed_in};

    const URI: &str = "/api/v1/admin/dashboards";

    fn filter(name: &str) -> Value {
        json!({ "name": name, "label": "City", "kind": "text", "multiple": false, "allowed_values": [] })
    }

    #[tokio::test]
    async fn create_and_update_a_dashboard() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let body = json!({
            "folder_id": folder.id, "title": "Revenue", "description": "", "layout": "spaced",
            "filters": [filter("city")]
        });
        let sent = call(&state, Method::POST, URI, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let id = sent.body["id"].as_i64().unwrap();
        assert_eq!(
            sent.body,
            json!({
                "id": id, "folder_id": folder.id, "title": "Revenue", "description": "",
                "layout": "spaced", "filters": [filter("city")]
            })
        );

        let update =
            json!({ "title": "Sales", "description": "d", "layout": "seamed", "filters": [] });
        let uri = format!("{URI}/{id}");
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(update))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["title"], json!("Sales"));
        assert_eq!(sent.body["layout"], json!("seamed"));
        assert_eq!(sent.body["filters"], json!([]));
    }

    #[tokio::test]
    async fn unknown_or_missing_layout_is_invalid() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        let fields = json!({ "title": "T", "description": "", "layout": "seamed", "filters": [] });
        let mut new = fields.clone();
        new["folder_id"] = json!(folder.id);
        let put_uri = format!("{URI}/{}", dashboard.id);
        for (method, uri, body) in [
            (Method::POST, URI, new),
            (Method::PUT, put_uri.as_str(), fields),
        ] {
            let mut unknown = body.clone();
            unknown["layout"] = json!("grid");
            let mut missing = body;
            missing.as_object_mut().unwrap().remove("layout");
            for bad in [unknown, missing] {
                let sent = call(&state, method.clone(), uri, &cookie, Some(bad.clone()))
                    .await
                    .unwrap();
                assert_eq!(
                    sent.status,
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "{method} {bad}"
                );
                assert_eq!(
                    sent.body,
                    json!({ "code": "invalid_input" }),
                    "{method} {bad}"
                );
            }
        }
    }

    #[tokio::test]
    async fn repeated_or_blank_filter_names_are_invalid() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let cases = [
            json!([filter("city"), filter("city")]),
            json!([filter(" ")]),
            json!([{ "name": "city", "label": "", "kind": "color", "multiple": false, "allowed_values": [] }]),
        ];
        for filters in cases {
            let body = json!({
                "folder_id": folder.id, "title": "T", "description": "", "layout": "seamed",
                "filters": filters
            });
            let sent = call(&state, Method::POST, URI, &cookie, Some(body))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{filters}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }));
        }
        let blank_title = json!({
            "folder_id": folder.id, "title": "", "description": "", "layout": "seamed", "filters": []
        });
        let sent = call(&state, Method::POST, URI, &cookie, Some(blank_title))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    }

    #[tokio::test]
    async fn deleting_a_dashboard_deletes_its_widgets() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "Main", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "Revenue").await;
        let widget = fixtures::widget(&state.pool, dashboard.id, "Total", 0).await;

        let uri = format!("{URI}/{}", dashboard.id);
        let sent = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NO_CONTENT);
        assert!(dashboards::get(&state.pool, dashboard.id).await.is_err());
        assert!(widgets::get(&state.pool, widget.id).await.is_err());
    }
}
