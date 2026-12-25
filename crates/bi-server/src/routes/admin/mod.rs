//! `/admin/*`: every handler takes `AdminUser` first, so the admin check
//! lives in that extractor and nowhere else. The build routes of folders,
//! dashboards, tabs and cards take `BuildUser` first instead, and check the
//! folder.

pub(super) mod alerts;
mod arrangement;
mod assistant;
pub(super) mod dashboards;
mod draft_import;
mod edit_reviews;
pub(crate) mod fields;
mod folders;
mod labels;
mod layouts;
mod mail;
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
mod query_logs;
mod questions;
mod recipients;
mod roles;
pub(super) mod schedules;
mod sign_in;
#[cfg(test)]
mod sign_in_tests;
pub(super) mod tabs;
mod trash;
mod users;
pub(super) mod widgets;

use axum::Router;
use axum::routing::{delete, get, post, put};

use super::{identity, settings};
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/users", get(users::list).post(users::create))
        .route("/users/{id}", put(users::update))
        .route("/users/{id}/password", put(users::set_password))
        .route("/users/{id}/unlink", post(users::unlink))
        .route("/sign-in", get(sign_in::get).put(sign_in::update))
        .route("/sign-in/google", put(sign_in::google::update))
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
        .merge(draft_import::router())
        .merge(assistant::router())
        .merge(edit_reviews::router())
        .merge(fields::router())
        .merge(layouts::router())
        .route("/dashboards", post(dashboards::create))
        .route("/dashboards/{id}/copy", post(dashboards::copy))
        .route("/dashboards/{id}/arrangement", put(arrangement::save))
        .route("/dashboards/{id}/tabs", post(tabs::create))
        .route("/tabs/{id}", put(tabs::update).delete(tabs::delete))
        .route(
            "/dashboards/{id}",
            put(dashboards::update).delete(dashboards::delete),
        )
        .merge(sending_routes())
        .route("/query-logs", get(query_logs::list))
        .route("/query-logs/groups", get(query_logs::groups))
        .route("/query-logs/{id}/around", get(query_logs::around))
        .route("/public-links", get(public_links::list))
        .route("/dashboards/{id}/public-links", post(public_links::create))
        .route("/public-links/{id}", delete(public_links::delete))
        .route("/widgets", post(widgets::create))
        .route(
            "/widgets/{id}",
            put(widgets::update).delete(widgets::delete),
        )
        .route("/widgets/{id}/question", post(widgets::save_as_question))
        .route("/questions", post(questions::create))
        .route(
            "/questions/{id}",
            put(questions::update).delete(questions::delete),
        )
        .route("/trash", get(trash::list))
        .route("/trash/{kind}/{id}/restore", post(trash::restore))
        .route("/trash/{kind}/{id}", delete(trash::purge))
}

/// What needs the mail settings: the status, alerts and scheduled reports.
fn sending_routes() -> Router<AppState> {
    Router::new()
        .route("/mail", get(mail::status))
        .route("/identity", put(identity::update))
        .route(
            "/identity/logo/{slot}",
            put(identity::logo::put).delete(identity::logo::delete),
        )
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

    use crate::test_support::{self, api_request, fixtures, roles, send, signed_in};

    /// Every admin route that is the admin's alone, with a path that would
    /// match. The body is empty on purpose: the admin check must answer
    /// before the body is read.
    const ADMIN_ONLY: &[(Method, &str)] = &[
        (Method::GET, "/api/v1/admin/users"),
        (Method::POST, "/api/v1/admin/users"),
        (Method::PUT, "/api/v1/admin/users/1"),
        (Method::PUT, "/api/v1/admin/users/1/password"),
        (Method::POST, "/api/v1/admin/users/1/unlink"),
        (Method::GET, "/api/v1/admin/sign-in"),
        (Method::PUT, "/api/v1/admin/sign-in"),
        (Method::PUT, "/api/v1/admin/sign-in/google"),
        (Method::GET, "/api/v1/admin/roles"),
        (Method::POST, "/api/v1/admin/roles"),
        (Method::PUT, "/api/v1/admin/roles/1"),
        (Method::DELETE, "/api/v1/admin/roles/1"),
        (Method::GET, "/api/v1/admin/projects"),
        (Method::POST, "/api/v1/admin/projects"),
        (Method::PUT, "/api/v1/admin/projects/1"),
        (Method::DELETE, "/api/v1/admin/projects/1"),
        (Method::POST, "/api/v1/admin/projects/1/test"),
        (Method::GET, "/api/v1/admin/projects/1/fields"),
        (Method::GET, "/api/v1/admin/projects/1/fields/catalog"),
        (Method::POST, "/api/v1/admin/projects/1/fields/preview"),
        (Method::PUT, "/api/v1/admin/projects/1/fields"),
        (Method::POST, "/api/v1/admin/projects/1/fields/revoke"),
        (Method::POST, "/api/v1/admin/projects/1/fields/suspend"),
        (Method::PUT, "/api/v1/admin/projects/1/labels/orders"),
        (Method::GET, "/api/v1/admin/folders/1/viewers"),
        (Method::POST, "/api/v1/admin/metabase-layouts/preview"),
        (Method::POST, "/api/v1/admin/metabase-layouts/file"),
        (Method::PUT, "/api/v1/admin/metabase-layouts"),
        (Method::GET, "/api/v1/admin/mail"),
        (Method::GET, "/api/v1/admin/alerts"),
        (Method::POST, "/api/v1/admin/alerts"),
        (Method::POST, "/api/v1/admin/alerts/preview"),
        (Method::POST, "/api/v1/admin/alerts/test"),
        (Method::GET, "/api/v1/admin/alerts/1"),
        (Method::PUT, "/api/v1/admin/alerts/1"),
        (Method::DELETE, "/api/v1/admin/alerts/1"),
        (Method::POST, "/api/v1/admin/alerts/1/check"),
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
        (Method::PUT, "/api/v1/admin/settings"),
        (Method::GET, "/api/v1/admin/query-logs"),
        (Method::GET, "/api/v1/admin/query-logs/groups"),
        (Method::GET, "/api/v1/admin/query-logs/1/around"),
    ];

    /// The admin routes a role that builds may use too, in its folders (rule 16
    /// of section 7).
    const BUILD_ROUTES: &[(Method, &str)] = &[
        (Method::GET, "/api/v1/admin/folders"),
        (Method::POST, "/api/v1/admin/folders"),
        (Method::PUT, "/api/v1/admin/folders/1"),
        (Method::DELETE, "/api/v1/admin/folders/1"),
        (Method::POST, "/api/v1/admin/dashboards"),
        (Method::PUT, "/api/v1/admin/dashboards/1"),
        (Method::DELETE, "/api/v1/admin/dashboards/1"),
        (Method::POST, "/api/v1/admin/dashboards/1/copy"),
        (Method::PUT, "/api/v1/admin/dashboards/1/arrangement"),
        (Method::POST, "/api/v1/admin/dashboards/1/tabs"),
        (Method::PUT, "/api/v1/admin/tabs/1"),
        (Method::DELETE, "/api/v1/admin/tabs/1"),
        (Method::POST, "/api/v1/admin/widgets"),
        (Method::PUT, "/api/v1/admin/widgets/1"),
        (Method::DELETE, "/api/v1/admin/widgets/1"),
        (Method::POST, "/api/v1/admin/widgets/1/question"),
        (Method::POST, "/api/v1/admin/questions"),
        (Method::POST, "/api/v1/admin/drafts/preview"),
        (Method::POST, "/api/v1/admin/drafts/import/reviewed"),
        (Method::PUT, "/api/v1/admin/questions/1"),
        (Method::DELETE, "/api/v1/admin/questions/1"),
        (Method::GET, "/api/v1/admin/trash"),
        (Method::POST, "/api/v1/admin/trash/dashboard/1/restore"),
        (Method::DELETE, "/api/v1/admin/trash/question/1"),
    ];

    fn every_admin_route() -> impl Iterator<Item = &'static (Method, &'static str)> {
        ADMIN_ONLY.iter().chain(BUILD_ROUTES)
    }

    #[tokio::test]
    async fn viewer_is_forbidden_on_every_admin_route() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_user, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        for (method, uri) in every_admin_route() {
            let request = api_request(method.clone(), uri, Some(&cookie), None);
            let sent = send(&state, request).await.unwrap();
            assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri}");
            assert_eq!(sent.body, json!({ "code": "forbidden" }), "{method} {uri}");
        }
    }

    #[tokio::test]
    async fn a_builder_is_forbidden_on_every_admin_route_but_the_build_routes() {
        let (_dir, state) = test_support::state().await.unwrap();
        let folder = fixtures::folder(&state.pool, "Main", 0).await;
        let grants = [(folder.id, true)];
        let role = roles::role(&state.pool, "Builders", &grants, &[]).await;
        let (_user, cookie) = roles::holder(&state.pool, "b@x.com", role).await;
        for (method, uri) in ADMIN_ONLY {
            let request = api_request(method.clone(), uri, Some(&cookie), None);
            let sent = send(&state, request).await.unwrap();
            assert_eq!(sent.status, StatusCode::FORBIDDEN, "{method} {uri}");
            assert_eq!(sent.body, json!({ "code": "forbidden" }), "{method} {uri}");
        }
    }

    #[tokio::test]
    async fn no_session_is_unauthenticated_on_every_admin_route() {
        let (_dir, state) = test_support::state().await.unwrap();
        for (method, uri) in every_admin_route() {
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
