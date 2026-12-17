use axum::body::Body;
use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum::http::{HeaderValue, header};
use axum::response::Response;
use axum_extra::extract::cookie::CookieJar;
use bi_store::models::User;
use bi_store::repos::sessions::AdminStamp;
use futures_util::{StreamExt, stream};
use sqlx::SqlitePool;

use super::session::current_access;
use crate::error::AppError;
use crate::state::AppState;

// Keep the original credentials private and never accept a client revision.
pub(crate) struct BrowserAccess {
    pub(crate) user: User,
    jar: CookieJar,
    revision: String,
    admin: Option<AdminStamp>,
}

impl FromRequestParts<AppState> for BrowserAccess {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let jar = CookieJar::from_headers(&parts.headers);
        let session = current_access(&state.pool, &jar).await?;
        Ok(Self {
            user: session.user,
            jar,
            revision: session.revision,
            admin: session.admin,
        })
    }
}

pub(crate) struct AdminAccess(pub(crate) BrowserAccess);

impl FromRequestParts<AppState> for AdminAccess {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let access = BrowserAccess::from_request_parts(parts, state).await?;
        crate::rbac::require_admin(access.user.role)?;
        Ok(Self(access))
    }
}

impl BrowserAccess {
    pub(crate) fn review_owner(&self) -> Result<String, AppError> {
        super::session::current_stored_id(&self.jar).ok_or(AppError::Unauthenticated)
    }

    // Only for a committed mutation's receipt or a new read under the new revision.
    pub(crate) async fn after_write(&self, pool: &SqlitePool) -> Result<Self, AppError> {
        let current = current_access(pool, &self.jar).await?;
        if current.user.id != self.user.id
            || current.user.role != self.user.role
            || current.user.role_id != self.user.role_id
            || !current.user.is_active
            || !self.user.is_active
        {
            return Err(AppError::Forbidden);
        }
        Ok(Self {
            user: current.user,
            jar: self.jar.clone(),
            revision: current.revision,
            admin: current.admin,
        })
    }

    pub(crate) fn admin_stamp(&self) -> Result<AdminStamp, AppError> {
        self.admin.clone().ok_or(AppError::Forbidden)
    }

    pub(crate) async fn recheck(&self, pool: &SqlitePool) -> Result<(), AppError> {
        let current = current_access(pool, &self.jar).await?;
        if current.revision != self.revision {
            return Err(AppError::Forbidden);
        }
        Ok(())
    }

    pub(crate) async fn deliver(
        self,
        pool: &SqlitePool,
        response: Response,
    ) -> Result<Response, AppError> {
        self.deliver_with_completion(pool, response, None::<std::future::Ready<()>>)
            .await
    }

    pub(crate) async fn deliver_with_completion(
        self,
        pool: &SqlitePool,
        mut response: Response,
        completion: Option<impl Future<Output = ()> + Send + 'static>,
    ) -> Result<Response, AppError> {
        self.recheck(pool).await?;
        response.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("private, no-store"),
        );
        let pool = pool.clone();
        Ok(response.map(move |body| {
            let pending = (body.into_data_stream(), pool, self, completion);
            Body::from_stream(stream::try_unfold(
                pending,
                |(mut data, pool, access, completion)| async move {
                    let Some(chunk) = data.next().await else {
                        if let Some(finish) = completion
                            && access.recheck(&pool).await.is_ok()
                        {
                            finish.await;
                        }
                        return Ok::<_, std::io::Error>(None);
                    };
                    let chunk = chunk.map_err(std::io::Error::other)?;
                    // A slow read can outlive the grant even after headers are sent.
                    access
                        .recheck(&pool)
                        .await
                        .map_err(|_| std::io::Error::other("access ended"))?;
                    Ok(Some((chunk, (data, pool, access, completion))))
                },
            ))
        }))
    }
}
