//! `/admin/*`: every handler takes `AdminUser` first, so the admin check
//! lives in that extractor and nowhere else.

pub(super) mod alerts;
pub(super) mod dashboards;
mod folders;
mod labels;
mod mail;
mod permissions;
#[cfg(test)]
mod project_address_tests;
#[cfg(test)]
mod project_connection_tests;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod project_live_tests;
#[cfg(test)]
mod project_secrecy_tests;
mod projects;
mod public_links;
#[cfg(test)]
mod public_links_tests;
mod recipients;
mod roles;
pub(super) mod schedules;
pub(super) mod tabs;
mod users;
pub(super) mod widgets;

use axum::Router;
use axum::routing::{delete, get, post, put};

use super::settings;
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/users", get(users::list).post(users::create))
        .route("/users/{id}", put(users::update))
        .route("/users/{id}/password", put(users::set_password))
        .route("/users/{id}/unlink", post(users::unlink))
        .route("/projects", get(projects::list).post(projects::create))
        .route(
            "/projects/{id}",
            put(projects::update).delete(projects::delete),
        )
        .route("/projects/{id}/test", post(projects::test))
        .route("/projects/{id}/labels/{table}", put(labels::replace))
        .route("/folders", get(folders::list).post(folders::create))
        .route(
            "/folders/{id}",
            put(folders::update).delete(folders::delete),
        )
        .route("/folders/{id}/viewers", get(folders::viewers))
        .route("/roles", get(roles::list).post(roles::create))
        .route("/roles/{id}", put(roles::update).delete(roles::delete))
        .route("/permissions", get(permissions::for_user))
        .route("/permissions/folders", post(permissions::grant_folder))
        .route(
            "/permissions/folders/{user_id}/{folder_id}",
            delete(permissions::revoke_folder),
        )
        .route("/permissions/databases", post(permissions::grant_database))
        .route(
            "/permissions/databases/{user_id}/{project_id}",
            delete(permissions::revoke_database),
        )
        .route("/dashboards", post(dashboards::create))
        .route("/dashboards/{id}/tabs", post(tabs::create))
        .route("/tabs/{id}", put(tabs::update).delete(tabs::delete))
        .route(
            "/dashboards/{id}",
            put(dashboards::update).delete(dashboards::delete),
        )
        .merge(sending_routes())
        .route("/public-links", get(public_links::list))
        .route("/dashboards/{id}/public-links", post(public_links::create))
        .route("/public-links/{id}", delete(public_links::delete))
        .route("/widgets", post(widgets::create))
        .route(
            "/widgets/{id}",
            put(widgets::update).delete(widgets::delete),
        )
}

/// What needs the mail settings: the status, alerts and scheduled reports.
fn sending_routes() -> Router<AppState> {
    Router::new()
        .route("/mail", get(mail::status))
        .route("/settings", put(settings::update))
        .route("/alerts", get(alerts::list).post(alerts::create))
        .route("/alerts/preview", post(alerts::preview))
        .route("/alerts/test", post(alerts::test))
        .route(
            "/alerts/{id}",
            get(alerts::get).put(alerts::update).delete(alerts::delete),
        )
        .route("/alerts/{id}/check", post(alerts::check_now))
        .route("/schedules", get(schedules::list).post(schedules::create))
        .route("/schedules/preview", post(schedules::preview))
        .route("/schedules/test", post(schedules::test))
        .route(
            "/schedules/{id}",
            get(schedules::get)
                .put(schedules::update)
                .delete(schedules::delete),
        )
        .route("/schedules/{id}/send", post(schedules::send))
        .route(
            "/schedules/{id}/runs/{run_id}/html",
            get(schedules::run_html),
        )
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::json;

    use crate::test_support::{self, api_request, send, signed_in};

    /// Every admin route with a path that would match. The body is empty on
    /// purpose: the admin check must answer before the body is read.
    const ADMIN_ROUTES: &[(Method, &str)] = &[
        (Method::GET, "/api/v1/admin/users"),
        (Method::POST, "/api/v1/admin/users"),
        (Method::PUT, "/api/v1/admin/users/1"),
        (Method::GET, "/api/v1/admin/projects"),
        (Method::POST, "/api/v1/admin/projects"),
        (Method::PUT, "/api/v1/admin/projects/1"),
        (Method::DELETE, "/api/v1/admin/projects/1"),
        (Method::POST, "/api/v1/admin/projects/1/test"),
        (Method::PUT, "/api/v1/admin/projects/1/labels/orders"),
        (Method::GET, "/api/v1/admin/folders"),
        (Method::POST, "/api/v1/admin/folders"),
        (Method::PUT, "/api/v1/admin/folders/1"),
        (Method::DELETE, "/api/v1/admin/folders/1"),
        (Method::GET, "/api/v1/admin/roles"),
        (Method::POST, "/api/v1/admin/roles"),
        (Method::PUT, "/api/v1/admin/roles/1"),
        (Method::DELETE, "/api/v1/admin/roles/1"),
        (Method::GET, "/api/v1/admin/folders/1/viewers"),
        (Method::GET, "/api/v1/admin/permissions?user_id=1"),
        (Method::POST, "/api/v1/admin/permissions/databases"),
        (Method::DELETE, "/api/v1/admin/permissions/databases/1/1"),
        (Method::POST, "/api/v1/admin/permissions/folders"),
        (Method::DELETE, "/api/v1/admin/permissions/folders/1/1"),
        (Method::POST, "/api/v1/admin/dashboards"),
        (Method::PUT, "/api/v1/admin/dashboards/1"),
        (Method::DELETE, "/api/v1/admin/dashboards/1"),
        (Method::POST, "/api/v1/admin/dashboards/1/tabs"),
        (Method::PUT, "/api/v1/admin/tabs/1"),
        (Method::DELETE, "/api/v1/admin/tabs/1"),
        (Method::GET, "/api/v1/admin/schedules"),
        (Method::POST, "/api/v1/admin/schedules"),
        (Method::POST, "/api/v1/admin/schedules/preview"),
        (Method::POST, "/api/v1/admin/schedules/test"),
        (Method::GET, "/api/v1/admin/schedules/1"),
        (Method::PUT, "/api/v1/admin/schedules/1"),
        (Method::DELETE, "/api/v1/admin/schedules/1"),
        (Method::POST, "/api/v1/admin/schedules/1/send"),
        (Method::GET, "/api/v1/admin/schedules/1/runs/1/html"),
        (Method::GET, "/api/v1/admin/public-links"),
        (Method::POST, "/api/v1/admin/dashboards/1/public-links"),
        (Method::DELETE, "/api/v1/admin/public-links/1"),
        (Method::POST, "/api/v1/admin/widgets"),
        (Method::PUT, "/api/v1/admin/widgets/1"),
        (Method::DELETE, "/api/v1/admin/widgets/1"),
        (Method::PUT, "/api/v1/admin/settings"),
    ];

    #[tokio::test]
    async fn viewer_is_forbidden_on_every_admin_route() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_user, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        for (method, uri) in ADMIN_ROUTES {
            let request = api_request(method.clone(), uri, Some(&cookie), None);
            let sent = send(&state, request).await.unwrap();
            assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri}");
            assert_eq!(sent.body, json!({ "code": "forbidden" }), "{method} {uri}");
        }
    }

    #[tokio::test]
    async fn no_session_is_unauthenticated_on_every_admin_route() {
        let (_dir, state) = test_support::state().await.unwrap();
        for (method, uri) in ADMIN_ROUTES {
            let request = api_request(method.clone(), uri, None, None);
            let sent = send(&state, request).await.unwrap();
            assert_eq!(sent.status, StatusCode::UNAUTHORIZED, "{method} {uri}");
            assert_eq!(
                sent.body,
                json!({ "code": "unauthenticated" }),
                "{method} {uri}"
            );
        }
    }
}
