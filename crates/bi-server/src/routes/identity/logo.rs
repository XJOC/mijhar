//! The two logo slots. An upload is the file itself as the body; a download is
//! public, cached for good under an address that carries the file's hash.

use axum::Json;
use axum::body::Body;
use axum::extract::State;
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::models::LogoSlot;
use bi_store::repos::logos::{self, NewLogo};
use futures_util::StreamExt;
use sha2::{Digest, Sha256};

use super::Logos;
use crate::auth::{AdminUser, hex};
use crate::error::AppError;
use crate::identity::IdentityError;
use crate::identity::logo::{self, MAX_BYTES};
use crate::routes::input::PathParams;
use crate::state::AppState;

/// A logo opened on its own runs nothing and loads nothing, and the sandbox
/// gives it no origin to act for, should anything in it slip past the checks.
const CSP: &str = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const CACHE: &str = "public, max-age=31536000, immutable";

pub async fn get(
    State(state): State<AppState>,
    PathParams(slot): PathParams<LogoSlot>,
) -> Result<Response, AppError> {
    // Read for every request: the HTTP cache is the only copy kept.
    let (mime, bytes) = logos::get(&state.pool, slot)
        .await?
        .ok_or(StoreError::NotFound)?;
    let headers = [
        (header::CONTENT_TYPE, mime.as_str()),
        (header::CACHE_CONTROL, CACHE),
        (header::CONTENT_SECURITY_POLICY, CSP),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
    ];
    Ok((headers, bytes).into_response())
}

pub async fn put(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(slot): PathParams<LogoSlot>,
    body: Body,
) -> Result<Json<Logos>, AppError> {
    let bytes = read_capped(body).await?;
    let file = logo::inspect(&bytes)?;
    let hash = hex::encode(&Sha256::digest(&bytes));
    let new = NewLogo {
        slot,
        mime: file.mime,
        bytes: &bytes,
        width: file.width.into(),
        height: file.height.into(),
        hash: &hash,
    };
    if !logos::put(&state.pool, &new).await? {
        return Err(IdentityError::LogoDarkWithoutLight.into());
    }
    let stored = logos::list(&state.pool).await?;
    Ok(Json(Logos::from(stored.as_slice())))
}

/// Deleting the light logo takes the dark one with it.
pub async fn delete(
    _admin: AdminUser,
    State(state): State<AppState>,
    PathParams(slot): PathParams<LogoSlot>,
) -> Result<StatusCode, AppError> {
    logos::delete(&state.pool, slot).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// The body, read no further than the first chunk past the size a logo may be.
async fn read_capped(body: Body) -> Result<Vec<u8>, AppError> {
    let mut chunks = body.into_data_stream();
    let mut bytes = Vec::new();
    while let Some(chunk) = chunks.next().await {
        let chunk = chunk.map_err(|_| AppError::InvalidInput)?;
        if bytes.len() + chunk.len() > MAX_BYTES {
            return Err(IdentityError::LogoTooLarge.into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}
