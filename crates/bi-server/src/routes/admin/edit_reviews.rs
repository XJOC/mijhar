//! MCP can propose three fields locally. Only the browser that reviewed
//! both targets receives a short-lived approval credential in its response.

mod review;
#[cfg(test)]
mod tests;

use axum::extract::{DefaultBodyLimit, State};
use axum::http::StatusCode;
use axum::http::header;
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json, Router};
use axum_extra::extract::cookie::CookieJar;
use bi_store::StoreError;
use bi_store::repos::edit_reviews::{self, ReviewKey};
use bi_store::repos::sessions;
use serde::{Deserialize, Serialize};
use sqlx::{Sqlite, Transaction};

use self::review::{Comparison, Edit, digest};
use crate::auth::{current_stored_id, new_session_id, stored_id};
use crate::error::AppError;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, require};
use crate::state::AppState;

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route("/edits/preview", post(preview))
        .route("/edits/apply", post(apply))
        .route("/edits/discard", post(discard))
        .layer(DefaultBodyLimit::max(8192))
}

#[derive(Serialize)]
struct Preview {
    review_id: Option<String>,
    before: Comparison,
    edit: Edit,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Approval {
    review_id: String,
    edit: Edit,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Discard {
    review_id: String,
}

pub(super) use review::{Audience, revision};

pub(super) struct Reviewer {
    pub(super) tx: Transaction<'static, Sqlite>,
    pub(super) user: BuildUser,
    session_id: String,
}

impl Reviewer {
    pub(super) async fn deliver(
        mut self,
        state: &AppState,
        body: impl Serialize,
    ) -> Result<Response, AppError> {
        // The import itself may advance the access revision, so it is read after its writes. Locks have a number of
        // their own: a public link, a report or an alert stops pending edits, never an answer.
        let revision = sessions::find_active_access(&mut *self.tx, &self.session_id)
            .await?
            .ok_or(AppError::Unauthenticated)?
            .revision;
        let response = ([(header::CACHE_CONTROL, "private, no-store")], Json(body)).into_response();
        self.tx.commit().await.map_err(StoreError::from)?;
        let current = sessions::find_active_access(&state.pool, &self.session_id)
            .await?
            .ok_or(AppError::Unauthenticated)?;
        let user = current.session.user;
        if current.revision != revision
            || user.id != self.user.user.id
            || user.role_id != self.user.user.role_id
            || user.role != self.user.user.role
        {
            return Err(AppError::Forbidden);
        }
        Ok(response)
    }

    pub(super) async fn begin(
        state: &AppState,
        jar: &CookieJar,
        builder: BuildUser,
    ) -> Result<Self, AppError> {
        let session_id = current_stored_id(jar).ok_or(AppError::Unauthenticated)?;
        // The first check keeps the normal permission-before-body rule. A
        // revocation may also have committed while we waited for the writer.
        let mut tx = edit_reviews::begin(&state.pool).await?;
        let session = sessions::find_active(&mut *tx, &session_id)
            .await?
            .filter(|session| session.user.id == builder.user.id)
            .ok_or(AppError::Unauthenticated)?;
        let user = BuildUser::load(&mut tx, session.user).await?;
        Ok(Self {
            tx,
            user,
            session_id,
        })
    }
}

async fn preview(
    builder: BuildUser,
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(edit): JsonBody<Edit>,
) -> Result<Response, AppError> {
    let mut reviewer = Reviewer::begin(&state, &jar, builder).await?;
    let review = edit.review(&mut reviewer.tx, &reviewer.user).await?;
    require(review.valid)?;
    let before = review.before;
    let changed =
        edit.question_change(&before).is_some() || edit.dashboard_change(&before).is_some();
    let review_id = if changed {
        let id = new_session_id()?;
        let key = ReviewKey {
            id_hash: &stored_id(&id),
            user_id: reviewer.user.user.id,
            session_id: &reviewer.session_id,
            request_hash: &digest(&edit)?,
        };
        edit_reviews::issue(&mut reviewer.tx, &key, &review.state_hash).await?;
        Some(id)
    } else {
        None
    };
    reviewer
        .deliver(
            &state,
            Preview {
                review_id,
                before,
                edit,
            },
        )
        .await
}

async fn apply(
    builder: BuildUser,
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(approval): JsonBody<Approval>,
) -> Result<StatusCode, AppError> {
    let Reviewer {
        mut tx,
        user,
        session_id,
    } = Reviewer::begin(&state, &jar, builder).await?;
    let edit = approval.edit;
    let key = ReviewKey {
        id_hash: &stored_id(&approval.review_id),
        session_id: &session_id,
        user_id: user.user.id,
        request_hash: &digest(&edit)?,
    };
    let receipt = edit_reviews::find(&mut tx, &key).await?;
    let review = edit.review(&mut tx, &user).await?;
    if receipt.applied {
        return Ok(StatusCode::NO_CONTENT);
    }
    if receipt.state_hash != review.state_hash {
        return Err(AppError::Conflict);
    }
    require(review.valid)?;
    let question = edit.question_change(&review.before);
    let dashboard = edit.dashboard_change(&review.before);
    edit_reviews::apply(&mut tx, &key, question, dashboard).await?;
    tx.commit().await.map_err(StoreError::from)?;
    if question.is_some() {
        state.cache.forget_widgets(review.cards);
    }
    if dashboard.is_some() {
        state.cache.forget_dashboard(edit.dashboard_id);
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn discard(
    _builder: BuildUser,
    State(state): State<AppState>,
    jar: CookieJar,
    JsonBody(input): JsonBody<Discard>,
) -> Result<StatusCode, AppError> {
    let session_id = current_stored_id(&jar).ok_or(AppError::Unauthenticated)?;
    edit_reviews::discard(&state.pool, &session_id, &stored_id(&input.review_id)).await?;
    Ok(StatusCode::NO_CONTENT)
}
