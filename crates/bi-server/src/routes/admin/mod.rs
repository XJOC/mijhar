//! `/admin/*`: every handler takes `AdminUser` first, so the admin check
//! lives in that extractor and nowhere else.

mod folders;
mod projects;
mod users;

use axum::Router;
use axum::routing::{get, put};

use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/users", get(users::list).post(users::create))
        .route("/users/{id}", put(users::update))
        .route("/projects", get(projects::list).post(projects::create))
        .route(
            "/projects/{id}",
            put(projects::update).delete(projects::delete),
        )
        .route("/folders", get(folders::list).post(folders::create))
        .route(
            "/folders/{id}",
            put(folders::update).delete(folders::delete),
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
        (Method::GET, "/api/v1/admin/folders?project_id=1"),
        (Method::POST, "/api/v1/admin/folders"),
        (Method::PUT, "/api/v1/admin/folders/1"),
        (Method::DELETE, "/api/v1/admin/folders/1"),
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
