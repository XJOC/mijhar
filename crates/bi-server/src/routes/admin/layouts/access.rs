use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum::response::{IntoResponse, Response};
use bi_store::models::FieldSourceState;
use bi_store::repos::permissions::{self, content};
use futures_util::TryStreamExt;
use sqlx::SqliteConnection;

use super::{
    AdminUser, AppError, AppState, BOARD_LIMIT, HashSet, Snapshot, SqlitePool, StoreError, read,
};
use crate::auth::BrowserAccess;
use crate::rbac::{self, content::ContentAccess};

pub(super) struct PreviewAccess {
    session: BrowserAccess,
    content: ContentAccess,
}

impl FromRequestParts<AppState> for PreviewAccess {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let session = BrowserAccess::from_request_parts(parts, state).await?;
        let user = &session.user;
        rbac::require_admin(user.role)?;
        let perms = permissions::for_user(&state.pool, user.id).await?;
        let content = ContentAccess::load(&state.pool, user.role, &perms).await?;
        session.recheck(&state.pool).await?;
        Ok(Self { session, content })
    }
}

impl PreviewAccess {
    pub(super) fn check(&self, id: i64) -> Result<(), AppError> {
        if self.content.dashboard(id) {
            Ok(())
        } else {
            Err(StoreError::NotFound.into())
        }
    }

    pub(super) async fn read(&self, pool: &SqlitePool, id: i64) -> Result<Snapshot, AppError> {
        self.check(id)?;
        self.session.recheck(pool).await?;
        read(pool, id).await
    }

    pub(super) async fn list(&self, pool: &SqlitePool) -> Result<Vec<(i64, String)>, AppError> {
        // snapshot::list limits before filtering, which can hide a unique match.
        let mut rows = sqlx::query_as::<_, (i64, String)>(
            "SELECT id, title FROM dashboards ORDER BY title, id",
        )
        .fetch(pool);
        let mut local = Vec::new();
        while let Some(row) = rows.try_next().await.map_err(StoreError::from)? {
            if self.content.dashboard(row.0) {
                local.push(row);
                if local.len() > BOARD_LIMIT {
                    break;
                }
            }
        }
        Ok(local)
    }

    pub(super) async fn deliver(
        self,
        pool: &SqlitePool,
        result: impl IntoResponse,
    ) -> Result<Response, AppError> {
        self.session.deliver(pool, result.into_response()).await
    }
}

// A layout fingerprint omits filter sources. Resolve them once under the write lock.
pub(super) async fn blocked(
    conn: &mut SqliteConnection,
    admin: &AdminUser,
) -> Result<HashSet<i64>, AppError> {
    let role = sqlx::query_scalar("SELECT role FROM user_accounts WHERE id = ? AND is_active = 1")
        .bind(admin.0.id)
        .fetch_optional(&mut *conn)
        .await
        .map_err(StoreError::from)?
        .ok_or(AppError::Forbidden)?;
    rbac::require_admin(role)?;
    let deps = content::dependencies_in(conn).await?;
    let perms = permissions::for_user_in(conn, admin.0.id).await?;
    Ok(deps
        .dashboards
        .into_iter()
        .filter_map(|(id, sources)| {
            let allowed = !sources.is_empty()
                && sources.iter().all(|source| {
                    perms.field_sources.get(source) == Some(&FieldSourceState::Ready)
                });
            (!allowed).then_some(id)
        })
        .collect())
}
