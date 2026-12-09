//! `GET /dashboards/:id`: a dashboard and its widgets, for anyone who may see
//! its folder. The SQL of each widget, its builder definition, and the SQL of
//! each filter's values query are for admins only.

use axum::Json;
use axum::extract::State;
use bi_store::repos::recent_views::Kind;
use bi_store::repos::{alerts, permissions, tabs, widgets};
use serde::{Deserialize, Serialize};

use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::rbac;
use crate::routes::access::{OpenDashboard, open_dashboard};
use crate::routes::admin::dashboards::DashboardBody;
use crate::routes::admin::tabs::TabBody;
use crate::routes::admin::widgets::WidgetBody;
use crate::routes::input::{PathParams, QueryParams};
use crate::routes::me;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct DashboardView {
    #[serde(flatten)]
    dashboard: DashboardBody,
    tabs: Vec<TabBody>,
    widgets: Vec<WidgetBody>,
}

/// `?peek=1` reads the dashboard without noting it as opened, for the browse
/// pages that rename or move a dashboard on the user's behalf. Any other value
/// is refused, like every malformed parameter.
#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OpenParams {
    peek: Option<Peek>,
}

#[derive(Debug, Clone, Copy, Deserialize)]
enum Peek {
    #[serde(rename = "1")]
    On,
}

pub async fn get(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    QueryParams(params): QueryParams<OpenParams>,
) -> Result<Json<DashboardView>, AppError> {
    let pool = &state.pool;
    let perms = permissions::for_user(pool, user.id).await?;
    let OpenDashboard { dashboard, project } = open_dashboard(pool, &user, &perms, id).await?;
    if params.peek.is_none() {
        me::note_view(&state, user.id, Kind::Dashboard, &id.to_string()).await;
    }
    let show_sql = rbac::is_admin(user.role);
    let tabs = tabs::list(pool, id).await?;
    // The builder definitions are the admin's: for anyone else the column is
    // not read at all.
    let widgets = if show_sql {
        widgets::list_with_builder(pool, id).await?
    } else {
        widgets::list(pool, id).await?
    };
    // One query for the whole board, and only for the admin who sees them.
    let counts = if show_sql {
        alerts::counts_for_dashboard(pool, id).await?
    } else {
        Vec::new()
    };
    Ok(Json(DashboardView {
        dashboard: DashboardBody::new(dashboard, show_sql),
        tabs: tabs.into_iter().map(TabBody::from).collect(),
        widgets: widgets
            .into_iter()
            .map(|widget| {
                let project_id = widget.project_in(project.id);
                let body = WidgetBody::new(widget, project_id, show_sql);
                if show_sql {
                    body.with_alerts(&counts)
                } else {
                    body
                }
            })
            .collect(),
    }))
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::{ProjectPermission, Role};
    use bi_store::repos::permissions;
    use serde_json::json;
    use sqlx::SqlitePool;

    use crate::test_support::{self, call, fixtures, signed_in};

    /// A dashboard in folder "A" of project "alpha" with widgets at positions
    /// 2, 0 and 1, and a second folder "B". Returns (project, a, b, dashboard).
    async fn seed(pool: &SqlitePool, active: bool) -> (i64, i64, i64, i64) {
        let project = fixtures::project(pool, "alpha", active).await;
        let a = fixtures::folder(pool, project.id, "A", 0).await;
        let b = fixtures::folder(pool, project.id, "B", 1).await;
        let dashboard = fixtures::dashboard(pool, a.id, "Revenue").await;
        for (title, position) in [("third", 2), ("first", 0), ("second", 1)] {
            fixtures::widget(pool, dashboard.id, title, position).await;
        }
        (project.id, a.id, b.id, dashboard.id)
    }

    async fn grant_folder(pool: &SqlitePool, user_id: i64, project_id: i64, folder_id: i64) {
        let perm = ProjectPermission {
            user_id,
            project_id,
            all_folders: false,
            can_browse_tables: false,
        };
        permissions::grant_project(pool, &perm).await.unwrap();
        permissions::grant_folder(pool, user_id, folder_id)
            .await
            .unwrap();
    }

    #[tokio::test]
    async fn viewer_gets_widgets_in_order_without_sql() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (project, a, _b, dashboard) = seed(&state.pool, true).await;
        grant_folder(&state.pool, viewer.id, project, a).await;

        let uri = format!("/api/v1/dashboards/{dashboard}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["title"], json!("Revenue"));
        assert_eq!(sent.body["folder_id"], json!(a));
        assert!(sent.body.get("layout").is_none());
        let widgets = sent.body["widgets"].as_array().unwrap();
        let titles: Vec<_> = widgets.iter().map(|w| w["title"].clone()).collect();
        assert_eq!(titles, [json!("first"), json!("second"), json!("third")]);
        assert!(widgets.iter().all(|w| w.get("sql_query").is_none()));
        let keys: Vec<_> = widgets[0].as_object().unwrap().keys().cloned().collect();
        assert_eq!(
            keys,
            [
                "body",
                "chart_type",
                "dashboard_id",
                "height",
                "id",
                "position",
                "project_id",
                "rows",
                "tab_id",
                "title",
                "visual_config",
                "width"
            ]
        );
    }

    #[tokio::test]
    async fn height_reads_back_as_written() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
        let dashboard = json!({
            "folder_id": folder.id, "title": "Revenue", "description": "",
            "filters": []
        });
        let sent = call(
            &state,
            Method::POST,
            "/api/v1/admin/dashboards",
            &cookie,
            Some(dashboard),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let id = sent.body["id"].as_i64().unwrap();
        let widget = json!({
            "dashboard_id": id, "title": "Orders", "chart_type": "table", "sql_query": "SELECT 1",
            "visual_config": { "x": null, "y": [] }, "position": 0, "width": 4, "height": 3
        });
        let sent = call(
            &state,
            Method::POST,
            "/api/v1/admin/widgets",
            &cookie,
            Some(widget),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);

        let uri = format!("/api/v1/dashboards/{id}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["widgets"][0]["height"], json!(3));
    }

    #[tokio::test]
    async fn admin_gets_the_sql() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (_project, _a, _b, dashboard) = seed(&state.pool, false).await;
        let uri = format!("/api/v1/dashboards/{dashboard}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        let widgets = sent.body["widgets"].as_array().unwrap();
        assert!(widgets.iter().all(|w| w["sql_query"] == json!("SELECT 1")));
    }

    #[tokio::test]
    async fn folder_not_allowed_is_forbidden() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (project, _a, b, dashboard) = seed(&state.pool, true).await;
        grant_folder(&state.pool, viewer.id, project, b).await;
        let uri = format!("/api/v1/dashboards/{dashboard}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({ "code": "forbidden" }));

        let sent = call(&state, Method::GET, "/api/v1/dashboards/999", &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn inactive_project_is_forbidden_for_viewers() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (project, a, _b, dashboard) = seed(&state.pool, false).await;
        grant_folder(&state.pool, viewer.id, project, a).await;
        let uri = format!("/api/v1/dashboards/{dashboard}");
        let sent = call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
    }
}
