//! Keep the original link and revision through the last response frame.

use axum::body::Body;
use axum::response::Response;
use bi_store::StoreError;
use bi_store::repos::public_links::PublicLink;
use futures_util::{StreamExt, stream};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::rbac::content::unprotected_dashboard;

pub(super) struct Delivery {
    pub(super) link: PublicLink,
    pub(super) revision: i64,
}

impl Delivery {
    pub(super) async fn recheck(&self, pool: &SqlitePool) -> Result<(), AppError> {
        if !unprotected_dashboard(pool, self.link.dashboard_id).await? {
            return Err(AppError::PublicLinkNotFound);
        }
        self.check_token(pool).await
    }

    // One snapshot per frame. Revoking a link need not change the revision,
    // and a revision change can leave the same link valid for new requests.
    async fn check_token(&self, pool: &SqlitePool) -> Result<(), AppError> {
        let valid: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM public_links l
             JOIN dashboards d ON d.id = l.dashboard_id
             JOIN field_state f ON f.id = 1
             WHERE l.id = ? AND l.token_hash = ? AND l.dashboard_id = ? AND f.revision = ?)",
        )
        .bind(self.link.id)
        .bind(&self.link.token_hash)
        .bind(self.link.dashboard_id)
        .bind(self.revision)
        .fetch_one(pool)
        .await
        .map_err(StoreError::from)?;
        if !valid {
            return Err(AppError::PublicLinkNotFound);
        }
        Ok(())
    }

    pub(super) async fn deliver(
        self,
        pool: &SqlitePool,
        response: Response,
    ) -> Result<Response, AppError> {
        self.recheck(pool).await?;
        let pool = pool.clone();
        Ok(response.map(move |body| {
            Body::from_stream(stream::try_unfold(
                (body.into_data_stream(), pool, self),
                |(mut data, pool, access)| async move {
                    let Some(chunk) = data.next().await else {
                        return Ok::<_, std::io::Error>(None);
                    };
                    let chunk = chunk.map_err(std::io::Error::other)?;
                    // Headers are already out. Abort without exposing the reason.
                    access
                        .check_token(&pool)
                        .await
                        .map_err(|_| std::io::Error::other("access ended"))?;
                    Ok(Some((chunk, (data, pool, access))))
                },
            ))
        }))
    }
}
