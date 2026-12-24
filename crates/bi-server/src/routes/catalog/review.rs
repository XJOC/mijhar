//! Approval is private to the browser that reviewed the publication. The
//! publishers rebuild their evidence before saving on the same SQLite writer.

#[cfg(test)]
mod tests;

use std::io;

use axum::extract::State;
use axum::http::StatusCode;
use bi_store::StoreError;
use bi_store::repos::edit_reviews::{self, ReviewKey};
use bi_store::repos::permissions;
use serde::Serialize;
use sha2::{Digest, Sha256};
use sqlx::{Sqlite, SqliteConnection, Transaction};

use super::{MetricDraft, ModelDraft, Review};
use crate::auth::{AdminAccess, BrowserAccess, hex, new_session_id};
use crate::error::AppError;
use crate::routes::input::{JsonBody, require};
use crate::state::AppState;

pub(crate) enum Draft<'a> {
    Model(&'a ModelDraft),
    Metric(&'a MetricDraft),
}

impl Draft<'_> {
    fn request_hash(&self) -> Result<String, AppError> {
        let hash = match self {
            Self::Model(draft) => {
                require((1..=200).contains(&draft.fields.len()))?;
                Fingerprint::of(b"catalog/model/v1", draft)?
            }
            Self::Metric(draft) => Fingerprint::of(b"catalog/metric/v1", draft)?,
        };
        require(hash.bytes <= 64 * 1024)?;
        Ok(hash.finish())
    }
}

// A review can cover hundreds of uses. Hash the ordered evidence directly,
// without keeping another copy of the definitions or calculated amounts.
struct Fingerprint {
    hash: Sha256,
    bytes: usize,
}

impl Fingerprint {
    fn of(domain: &[u8], value: &impl Serialize) -> Result<Self, AppError> {
        let mut output = Self {
            hash: Sha256::new().chain_update(domain),
            bytes: 0,
        };
        serde_json::to_writer(&mut output, value)
            .map_err(|_| AppError::Internal("catalog review encoding"))?;
        Ok(output)
    }

    fn finish(self) -> String {
        hex::encode(&self.hash.finalize())
    }
}

impl io::Write for Fingerprint {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.hash.update(buf);
        self.bytes = self.bytes.saturating_add(buf.len());
        Ok(buf.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

pub(crate) async fn begin(
    state: &AppState,
    browser: &BrowserAccess,
    write_revision: i64,
) -> Result<Transaction<'static, Sqlite>, AppError> {
    let stamp = browser.admin_stamp()?;
    let mut tx = edit_reviews::begin(&state.pool).await?;
    stamp.require(&mut tx).await?;
    permissions::require_revision(&mut tx, write_revision).await?;
    Ok(tx)
}

// The existing edit-discard route accepts any string and hashes it directly.
// Give catalog receipts a disjoint namespace even within the same session.
fn id_hash(user_id: i64, session_id: &str, id: &str) -> Result<String, AppError> {
    require(id.len() == 64 && id.bytes().all(|byte| byte.is_ascii_hexdigit()))?;
    let hash = Sha256::new()
        .chain_update(user_id.to_be_bytes())
        .chain_update(session_id)
        .chain_update(id)
        .finalize();
    Ok(format!("catalog:{}", hex::encode(&hash)))
}

struct Approval {
    user_id: i64,
    session_id: String,
    id_hash: String,
    request_hash: String,
    state_hash: String,
}

impl Approval {
    async fn check(
        conn: &mut SqliteConnection,
        browser: &BrowserAccess,
        id: &str,
        draft: Draft<'_>,
        semantic: &impl Serialize,
    ) -> Result<Self, AppError> {
        let user_id = browser.user.id;
        let session_id = browser.review_owner()?;
        let id_hash = id_hash(user_id, &session_id, id)?;
        let request_hash = draft.request_hash()?;
        // A lock or connection can change without advancing the read revision.
        let revision: i64 = sqlx::query_scalar("SELECT write_revision FROM field_state WHERE id=1")
            .fetch_one(&mut *conn)
            .await
            .map_err(StoreError::from)?;
        let evidence = (browser.user.role_id, revision, &request_hash, semantic);
        let state_hash = Fingerprint::of(b"catalog/review/v1", &evidence)?.finish();
        browser.admin_stamp()?.require(conn).await?;
        Ok(Self {
            user_id,
            session_id,
            id_hash,
            request_hash,
            state_hash,
        })
    }

    fn key(&self) -> ReviewKey<'_> {
        ReviewKey {
            user_id: self.user_id,
            session_id: &self.session_id,
            id_hash: &self.id_hash,
            request_hash: &self.request_hash,
        }
    }
}

pub(crate) async fn issue(
    conn: &mut SqliteConnection,
    browser: &BrowserAccess,
    draft: Draft<'_>,
    semantic: &impl Serialize,
) -> Result<String, AppError> {
    let id = new_session_id()?;
    let approval = Approval::check(conn, browser, &id, draft, semantic).await?;
    edit_reviews::issue(conn, &approval.key(), &approval.state_hash).await?;
    Ok(id)
}

pub(crate) async fn consume(
    conn: &mut SqliteConnection,
    browser: &BrowserAccess,
    review_id: &str,
    draft: Draft<'_>,
    semantic: &impl Serialize,
) -> Result<(), AppError> {
    let approval = Approval::check(conn, browser, review_id, draft, semantic).await?;
    edit_reviews::consume(conn, &approval.key(), &approval.state_hash).await?;
    Ok(())
}

pub(crate) async fn discard(
    AdminAccess(browser): AdminAccess,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<Review>,
) -> Result<StatusCode, AppError> {
    let session_id = browser.review_owner()?;
    let hash = id_hash(browser.user.id, &session_id, &input.review_id)?;
    let mut tx = edit_reviews::begin(&state.pool).await?;
    browser.admin_stamp()?.require(&mut tx).await?;
    edit_reviews::discard_in(&mut tx, &session_id, &hash).await?;
    tx.commit().await.map_err(StoreError::from)?;
    Ok(StatusCode::NO_CONTENT)
}
