//! The one bearer endpoint returns a projection. All other operations require a browser.
mod grant;
mod policy;
mod proposal;
mod review;
#[cfg(test)]
mod review_tests;
#[cfg(test)]
mod tests;

use axum::Router;
use axum::extract::{DefaultBodyLimit, Request};
use axum::http::{HeaderValue, header};
use axum::middleware::{Next, from_fn};
use axum::response::Response;
use axum::routing::{get, post};
use axum_extra::extract::cookie::CookieJar;
use bi_store::repos::{edit_reviews, sessions};
use serde::Serialize;
use sqlx::{Sqlite, Transaction};
use tracing::{Instrument, Span, field};

use crate::auth::{current_stored_id, stored_id};
use crate::error::AppError;
use crate::routes::build::BuildUser;
use crate::state::AppState;

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/assistant/policies/{id}",
            get(policy::read).put(policy::update),
        )
        .route(
            "/assistant/link",
            get(grant::options).post(grant::issue).delete(grant::revoke),
        )
        .route("/assistant/catalog", post(grant::catalog))
        .route("/assistant/review", post(review::preview))
        .route("/assistant/publish", post(review::publish))
        .layer(DefaultBodyLimit::max(16384))
        .layer(from_fn(private))
}

async fn private(request: Request, next: Next) -> Response {
    let action = request
        .uri()
        .path()
        .rsplit('/')
        .next()
        .and_then(|name| match name {
            "catalog" => Some("catalog"),
            "link" => Some("link"),
            "review" => Some("review"),
            "publish" => Some("publish"),
            _ => None,
        })
        .unwrap_or("policy");
    let method = request.method().clone();
    let span = tracing::info_span!("assistant", action, %method, user_id = field::Empty, role_id = field::Empty);
    let mut response = next.run(request).instrument(span.clone()).await;
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    tracing::info!(parent: &span, status = response.status().as_u16(), "assistant request");
    response
}

fn audit(user: &bi_store::models::User) {
    Span::current()
        .record("user_id", user.id)
        .record("role_id", user.role_id);
}

fn digest(value: &impl Serialize) -> Result<String, AppError> {
    let text =
        serde_json::to_string(value).map_err(|_| AppError::Internal("assistant encoding"))?;
    Ok(stored_id(&text))
}

fn session(jar: &CookieJar) -> Result<String, AppError> {
    current_stored_id(jar).ok_or(AppError::Unauthenticated)
}

struct Access {
    tx: Transaction<'static, Sqlite>,
    session: String,
    user: BuildUser,
}

impl Access {
    async fn browser(state: &AppState, jar: &CookieJar) -> Result<Self, AppError> {
        Self::load(edit_reviews::begin(&state.pool).await?, session(jar)?).await
    }

    async fn load(mut tx: Transaction<'static, Sqlite>, session: String) -> Result<Self, AppError> {
        let current = sessions::find_active(&mut *tx, &session)
            .await?
            .ok_or(AppError::Unauthenticated)?;
        let user = BuildUser::load(&mut tx, current.user).await?;
        audit(&user.user);
        Ok(Self { tx, session, user })
    }

    async fn commit(self) -> Result<(), AppError> {
        self.tx.commit().await.map_err(bi_store::StoreError::from)?;
        Ok(())
    }
}
