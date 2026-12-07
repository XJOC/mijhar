//! `GET /auth/dev-login?email=...`: a session without an identity provider,
//! for local development only.

// A release binary must never be able to hand out sessions this way.
#[cfg(not(debug_assertions))]
compile_error!("the `dev-login` feature is for debug builds only");

use axum::extract::{Query, State};
use axum::response::Redirect;
use axum_extra::extract::cookie::CookieJar;
use bi_store::repos::users;
use serde::Deserialize;

use crate::auth::session;
use crate::error::AppError;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
pub struct DevLoginParams {
    email: String,
}

/// Signs in as an existing active user, without any credential.
pub async fn dev_login(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(params): Query<DevLoginParams>,
) -> Result<(CookieJar, Redirect), AppError> {
    let user = users::find_by_email(&state.pool, &params.email)
        .await?
        .filter(|user| user.is_active)
        .ok_or(AppError::Forbidden)?;
    tracing::warn!(user_id = user.id, "dev-login session created");
    let cookie = session::start(&state.pool, user.id).await?;
    Ok((jar.add(cookie), Redirect::to("/")))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::{Request, StatusCode, header};
    use bi_store::models::Role;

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
        bi_store::repos::users::create(&state.pool, "a@x.com", "", Role::Viewer)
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
    async fn refuses_an_unknown_email() {
        let (_dir, state) = test_support::state().await.unwrap();
        let sent = send(&state, request("email=nobody%40x.com")).await.unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
    }
}
