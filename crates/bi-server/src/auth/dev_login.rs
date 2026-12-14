//! `GET /auth/dev-login?email=...&return_to=...`: a session without an identity provider,
//! for local development only.

// A release binary must never be able to hand out sessions this way.
#[cfg(not(debug_assertions))]
compile_error!("the `dev-login` feature is for debug builds only");

use axum::extract::{Query, State};
use axum::response::Redirect;
use axum_extra::extract::cookie::CookieJar;
use bi_store::repos::users;
use serde::Deserialize;

use crate::auth::flow::safe_return_to;
use crate::auth::session;
use crate::error::AppError;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct DevLoginParams {
    email: String,
    return_to: Option<String>,
}

/// Signs in as an existing active user, without any credential, and lands
/// where `return_to` points under the same rule as the OIDC flow.
pub async fn dev_login(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(params): Query<DevLoginParams>,
) -> Result<(CookieJar, Redirect), AppError> {
    let _guard = state.confirmations.lock().await;
    if !super::provider::Provider::load(&state)
        .await?
        .password_enabled()
    {
        return Err(AppError::Forbidden);
    }
    let user = users::find_by_email(&state.pool, &params.email)
        .await?
        .filter(|user| user.is_active)
        .ok_or(AppError::Forbidden)?;
    tracing::warn!(user_id = user.id, "dev-login session created");
    let cookie = session::start(&state.pool, user.id).await?;
    let target = safe_return_to(params.return_to.as_deref());
    Ok((jar.add(cookie), Redirect::to(&target)))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Request, StatusCode, header};
    use bi_store::models::Role;

    use crate::test_support::fixtures;
    use crate::test_support::{self, send};

    fn request(query: &str) -> Request<Body> {
        Request::builder()
            .uri(format!("/api/v1/auth/dev-login?{query}"))
            .body(Body::empty())
            .unwrap()
    }

    #[tokio::test]
    async fn signs_in_an_existing_user() {
        let (_dir, state) = test_support::state().await.unwrap();
        fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        let sent = send(&state, request("email=A%40x.com")).await.unwrap();
        assert_eq!(sent.status, StatusCode::SEE_OTHER);
        let session = sent
            .set_cookies
            .iter()
            .find(|c| c.starts_with("mijhar_session="))
            .unwrap();
        let pair = session.split(';').next().unwrap();
        let me = Request::builder()
            .uri("/api/v1/auth/me")
            .header(header::COOKIE, pair)
            .body(Body::empty())
            .unwrap();
        assert_eq!(send(&state, me).await.unwrap().status, StatusCode::OK);
    }

    #[tokio::test]
    async fn lands_on_a_local_return_to() {
        let (_dir, state) = test_support::state().await.unwrap();
        fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        let query = "email=a%40x.com&return_to=%2Fdashboards%2F3%3Ffrom%3D2026-01-01%26ids%3D1";
        let sent = send(&state, request(query)).await.unwrap();
        assert_eq!(sent.status, StatusCode::SEE_OTHER);
        assert_eq!(
            sent.location.as_deref(),
            Some("/dashboards/3?from=2026-01-01&ids=1")
        );
    }

    #[tokio::test]
    async fn a_foreign_or_missing_return_to_lands_home() {
        let (_dir, state) = test_support::state().await.unwrap();
        fixtures::user(&state.pool, "a@x.com", "", Role::Viewer)
            .await
            .unwrap();
        for query in [
            "email=a%40x.com&return_to=%2F%2Fevil.example.com",
            "email=a%40x.com",
        ] {
            let sent = send(&state, request(query)).await.unwrap();
            assert_eq!(sent.location.as_deref(), Some("/"), "{query}");
        }
    }

    #[tokio::test]
    async fn refuses_an_unknown_email() {
        let (_dir, state) = test_support::state().await.unwrap();
        let sent = send(&state, request("email=nobody%40x.com")).await.unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
    }
}
