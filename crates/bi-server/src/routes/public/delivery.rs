//! Keep the original link and revision through the last response frame.

use axum::body::Body;
use axum::response::Response;
use bi_store::StoreError;
use bi_store::repos::public_links::{PublicLink, require_shareable};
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

    // Neither revocation nor linking filters must wait for a revision bump.
    // Read both in the same snapshot and release it before yielding the frame.
    async fn check_token(&self, pool: &SqlitePool) -> Result<(), AppError> {
        let mut tx = pool.begin().await.map_err(StoreError::from)?;
        let valid: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM public_links l
             JOIN field_state f ON f.id = 1
             WHERE l.id = ? AND l.token_hash = ? AND l.dashboard_id = ? AND f.revision = ?)",
        )
        .bind(self.link.id)
        .bind(&self.link.token_hash)
        .bind(self.link.dashboard_id)
        .bind(self.revision)
        .fetch_one(&mut *tx)
        .await
        .map_err(StoreError::from)?;
        if !valid {
            return Err(AppError::PublicLinkNotFound);
        }
        require_shareable(&mut tx, self.link.dashboard_id)
            .await
            .map_err(|_| AppError::PublicLinkNotFound)?;
        tx.commit().await.map_err(StoreError::from)?;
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

#[cfg(test)]
mod tests {
    use axum::extract::State;
    use axum::http::{Method, StatusCode};
    use bi_engine::limits::Output;
    use bi_store::models::Role;
    use futures_util::StreamExt;
    use serde_json::json;

    use super::super::run::run;
    use super::super::tests::{board, make_link};
    use crate::query::cache::{Owner, generation};
    use crate::query::filters::FilterValues;
    use crate::query::unattended::branch_filters;
    use crate::routes::input::PathParams;
    use crate::test_support::{self, call, signed_in};

    #[tokio::test]
    async fn linking_filters_stops_a_cached_stream_but_still_allows_revocation() {
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let (project_id, dashboard_id, widget_id) = board(&state).await;
        let (id, token) = make_link(&state, dashboard_id, json!({})).await;
        let owner = Owner {
            project_id,
            dashboard_id,
            widget_id,
        };
        let output = Output {
            chunks: vec![b"[1,".to_vec(), b"2]".to_vec()],
            rows: 2,
            truncated: false,
        };
        let (revision, _) =
            test_support::warm_widget(&state, owner, FilterValues::default(), output).await;
        let response = run(State(state.clone()), PathParams((token, widget_id)))
            .await
            .unwrap();
        let mut data = response.into_body().into_data_stream();
        assert_eq!(&data.next().await.unwrap().unwrap()[..], b"[1,");

        let filters = branch_filters(project_id, true);
        sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
            .bind(serde_json::to_string(&filters).unwrap())
            .bind(dashboard_id)
            .execute(pool)
            .await
            .unwrap();
        assert_eq!(generation(pool).await.unwrap(), revision);
        assert!(data.next().await.unwrap().is_err());
        assert!(data.next().await.is_none());

        let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let uri = format!("/api/v1/admin/public-links/{id}");
        let deleted = call(&state, Method::DELETE, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(deleted.status, StatusCode::NO_CONTENT);
    }
}
