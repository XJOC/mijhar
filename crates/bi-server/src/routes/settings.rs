//! Organization settings: any signed-in user reads them, the admin writes.
//! The public page reads the layout itself, because a visitor has no session.

use axum::Json;
use axum::extract::State;
use bi_store::models::Layout;
use bi_store::repos::settings;
use serde::{Deserialize, Serialize};

use crate::auth::{AdminUser, CurrentUser};
use crate::error::AppError;
use crate::routes::input::JsonBody;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct Settings {
    board_layout: Layout,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SettingsUpdate {
    board_layout: Layout,
}

pub async fn get(
    _user: CurrentUser,
    State(state): State<AppState>,
) -> Result<Json<Settings>, AppError> {
    Ok(Json(Settings {
        board_layout: settings::board_layout(&state.pool).await?,
    }))
}

pub async fn update(
    _admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(body): JsonBody<SettingsUpdate>,
) -> Result<Json<Settings>, AppError> {
    settings::set_board_layout(&state.pool, body.board_layout).await?;
    Ok(Json(Settings {
        board_layout: body.board_layout,
    }))
}

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::json;

    use crate::test_support::{self, api_request, call, send, signed_in};

    const READ: &str = "/api/v1/settings";
    const WRITE: &str = "/api/v1/admin/settings";

    #[tokio::test]
    async fn any_user_reads_and_only_the_admin_writes() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_a, admin) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (_v, viewer) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();

        let sent = call(&state, Method::GET, READ, &viewer, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body, json!({ "board_layout": "seamed" }));

        let body = json!({ "board_layout": "spaced" });
        let refused = call(&state, Method::PUT, WRITE, &viewer, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(refused.status, StatusCode::FORBIDDEN);

        let sent = call(&state, Method::PUT, WRITE, &admin, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body, body);
        let sent = call(&state, Method::GET, READ, &viewer, None)
            .await
            .unwrap();
        assert_eq!(sent.body, body);
    }

    #[tokio::test]
    async fn reading_needs_a_session() {
        let (_dir, state) = test_support::state().await.unwrap();
        let sent = send(&state, api_request(Method::GET, READ, None, None))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn an_unknown_layout_or_field_is_invalid_and_changes_nothing() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_a, admin) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        for bad in [
            json!({ "board_layout": "grid" }),
            json!({ "board_layout": "spaced", "theme": "dark" }),
            json!({}),
        ] {
            let sent = call(&state, Method::PUT, WRITE, &admin, Some(bad.clone()))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
            assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{bad}");
        }
        let sent = call(&state, Method::GET, READ, &admin, None).await.unwrap();
        assert_eq!(sent.body, json!({ "board_layout": "seamed" }));
    }
}
