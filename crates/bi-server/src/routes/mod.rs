pub(crate) mod access;
pub(crate) mod admin;
pub(crate) mod board_links;
pub(crate) mod build;
pub(crate) mod card;
pub(crate) mod catalog;
mod dashboards;
mod drill;
mod explorer;
mod export;
pub(crate) mod filter_values;
mod health;
pub(crate) mod identity;
pub(crate) mod input;
mod leave;
mod me;
pub(crate) mod periods;
pub(crate) mod pivot;
mod preview;
pub(crate) mod public;
pub(crate) mod questions;
mod search;
mod settings;
pub(crate) mod widgets;
mod workspace;

#[cfg(test)]
mod build_tests;
#[cfg(test)]
mod builder_card_tests;
#[cfg(test)]
mod card_tab_tests;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod drill_live_tests;
#[cfg(test)]
mod drill_tests;
#[cfg(test)]
mod labels_limit_tests;
#[cfg(test)]
mod labels_tests;
#[cfg(test)]
mod rows_source_tests;
#[cfg(test)]
mod tab_delete_tests;
#[cfg(test)]
mod tab_tests;
#[cfg(test)]
mod text_card_tests;
#[cfg(test)]
mod visual_config_tests;
#[cfg(test)]
mod widget_project_tests;

use axum::Router;
use axum::middleware;
use axum::routing::{get, post, put};

use crate::identity::page;
use crate::state::AppState;
use crate::{assets, auth};

pub fn router(state: AppState) -> Router {
    Router::new()
        .nest("/api/v1", api_v1(&state))
        .route(page::ICON_PATH, get(identity::icon))
        // The nested API router has no fallback of its own, so an unknown
        // `/api/v1/*` path lands here too; `assets::serve` answers it as API.
        .fallback(assets::serve)
        // Outermost, so every answer on a public path carries the headers,
        // the page and a refusal by the `Origin` check included.
        .layer(middleware::from_fn(public::public_headers))
        .with_state(state)
}

fn api_v1(state: &AppState) -> Router<AppState> {
    Router::new()
        .route("/health", get(health::health))
        .nest("/auth", auth::router())
        .nest("/admin", admin::router())
        .nest("/catalog", catalog::router())
        .nest("/public", public::router())
        .route("/workspace/tree", get(workspace::tree))
        .route("/search/index", get(search::index))
        .route("/settings", get(settings::get))
        .route("/questions", get(questions::list))
        .route("/questions/{id}", get(questions::get))
        .route("/questions/{id}/run", post(questions::run))
        .route("/questions/{id}/export.{format}", post(questions::export))
        .route(
            "/questions/{id}/filters/{name}/values",
            get(questions::values),
        )
        .route("/identity", get(identity::get))
        .route("/identity/logo/{slot}", get(identity::logo::get))
        .route("/me/password", put(me::password::change))
        .route("/me/recent", get(me::recent))
        .route(
            "/me/favorites/{dashboard_id}",
            put(me::add_favorite).delete(me::remove_favorite),
        )
        .route("/dashboards/{id}", get(dashboards::get))
        .route("/alerts/{id}/leave", get(leave::name).post(leave::leave))
        .route(
            "/schedules/{id}/leave",
            get(leave::schedule_name).post(leave::schedule_leave),
        )
        .route(
            "/dashboards/{id}/filters/{name}/values",
            get(filter_values::values),
        )
        .route("/widgets/{id}/run", post(widgets::run))
        .route("/widgets/{id}/board-link", post(board_links::open))
        .route("/widgets/{id}/export.csv", post(widgets::export))
        .route("/widgets/{id}/export.xlsx", post(export::widget))
        .route("/dashboards/{id}/export.xlsx", post(export::dashboard))
        .route("/widgets/{id}/rows", post(drill::rows))
        .route("/widgets/{id}/rows.csv", post(drill::rows_csv))
        .route("/projects/{id}/preview-sql", post(preview::preview))
        .route(
            "/projects/{id}/preview-sql/export.{format}",
            post(preview::export),
        )
        .route("/projects/{id}/schema", get(explorer::schema))
        .route("/projects/{id}/labels", get(explorer::labels))
        .route("/projects/{id}/tables/{table}/rows", get(explorer::rows))
        .route(
            "/projects/{id}/tables/{table}/export.csv",
            get(explorer::export),
        )
        .layer(middleware::from_fn_with_state(
            state.clone(),
            auth::require_same_origin,
        ))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Method, Request, StatusCode, header};
    use tower::ServiceExt;

    use super::router;
    use crate::test_support;

    async fn get(path: &str) -> (StatusCode, Option<String>) {
        let (_dir, state) = test_support::state().await.unwrap();
        let request = Request::builder().uri(path).body(Body::empty()).unwrap();
        let response = router(state).oneshot(request).await.unwrap();
        let content_type = response
            .headers()
            .get(header::CONTENT_TYPE)
            .map(|value| value.to_str().unwrap().to_owned());
        (response.status(), content_type)
    }

    #[tokio::test]
    async fn health_is_served_under_api_v1() {
        let (status, content_type) = get("/api/v1/health").await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(content_type.as_deref(), Some("application/json"));
    }

    #[tokio::test]
    async fn catalog_and_board_links_require_a_session_and_same_origin_posts() {
        let (_dir, state) = test_support::state().await.unwrap();
        for path in [
            "/api/v1/catalog/models?project_id=1&folder_id=2",
            "/api/v1/catalog/questions?model_id=1&folder_id=2",
            "/api/v1/catalog/metrics?model_id=1&folder_id=2",
        ] {
            let request = test_support::api_request(Method::GET, path, None, None);
            let sent = test_support::send(&state, request).await.unwrap();
            assert_eq!(sent.status, StatusCode::UNAUTHORIZED, "{path}");
        }
        for path in [
            "/api/v1/catalog/models/preview",
            "/api/v1/catalog/models/apply",
            "/api/v1/catalog/models/stop",
            "/api/v1/catalog/questions",
            "/api/v1/catalog/questions/1/run",
            "/api/v1/catalog/metrics/preview",
            "/api/v1/catalog/metrics/apply",
            "/api/v1/catalog/discard",
            "/api/v1/catalog/place",
            "/api/v1/widgets/1/board-link",
        ] {
            let request = test_support::api_request(Method::POST, path, None, None);
            let sent = test_support::send(&state, request).await.unwrap();
            assert_eq!(sent.status, StatusCode::UNAUTHORIZED, "{path}");

            let mut request = test_support::api_request(Method::POST, path, None, None);
            request.headers_mut().remove(header::ORIGIN);
            let sent = test_support::send(&state, request).await.unwrap();
            assert_eq!(sent.status, StatusCode::FORBIDDEN, "{path}");
        }
    }

    /// Outside `/api` every GET path is a page of the UI, so the health check
    /// exists under `/api/v1` only.
    #[tokio::test]
    async fn unversioned_health_is_the_page_not_the_check() {
        let (status, content_type) = get("/health").await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(content_type.as_deref(), Some("text/html; charset=utf-8"));
    }
}
