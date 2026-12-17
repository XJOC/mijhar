use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_extra::extract::cookie::CookieJar;
use bi_store::models::User;
use sqlx::SqlitePool;

use super::session::current_access;
use crate::error::AppError;
use crate::state::AppState;

// Keep the original credentials private and never accept a client revision.
pub(crate) struct BrowserAccess {
    pub(crate) user: User,
    jar: CookieJar,
    revision: String,
}

impl FromRequestParts<AppState> for BrowserAccess {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let jar = CookieJar::from_headers(&parts.headers);
        let (user, revision) = current_access(&state.pool, &jar).await?;
        Ok(Self {
            user,
            jar,
            revision,
        })
    }
}

impl BrowserAccess {
    pub(crate) async fn recheck(&self, pool: &SqlitePool) -> Result<(), AppError> {
        let (_, current) = current_access(pool, &self.jar).await?;
        if current != self.revision {
            return Err(AppError::Forbidden);
        }
        Ok(())
    }
}
