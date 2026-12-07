//! Extractors for request input, and the checks every route shares.
//!
//! Axum's own extractors reject with a plain-text body and a status of their
//! choosing. These wrap them so any malformed input answers
//! `422 { "code": "invalid_input" }` through `AppError`, like every other error.

use axum::Json;
use axum::extract::{FromRequest, FromRequestParts, Path, Query, Request};
use axum::http::request::Parts;
use serde::de::DeserializeOwned;

use crate::error::AppError;

/// A JSON body. Request structs carry `deny_unknown_fields`, so an unknown
/// field is rejected here too.
pub struct JsonBody<T>(pub T);

impl<T, S> FromRequest<S> for JsonBody<T>
where
    T: DeserializeOwned,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request(req: Request, state: &S) -> Result<Self, AppError> {
        match Json::<T>::from_request(req, state).await {
            Ok(Json(value)) => Ok(Self(value)),
            Err(rejection) => Err(invalid(&rejection)),
        }
    }
}

pub struct QueryParams<T>(pub T);

impl<T, S> FromRequestParts<S> for QueryParams<T>
where
    T: DeserializeOwned,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, AppError> {
        match Query::<T>::from_request_parts(parts, state).await {
            Ok(Query(value)) => Ok(Self(value)),
            Err(rejection) => Err(invalid(&rejection)),
        }
    }
}

pub struct PathParams<T>(pub T);

impl<T, S> FromRequestParts<S> for PathParams<T>
where
    T: DeserializeOwned + Send,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, AppError> {
        match Path::<T>::from_request_parts(parts, state).await {
            Ok(Path(value)) => Ok(Self(value)),
            Err(rejection) => Err(invalid(&rejection)),
        }
    }
}

// The rejection text says which field failed; it helps whoever debugs a
// client, and holds no secret.
fn invalid(rejection: &dyn std::fmt::Display) -> AppError {
    tracing::debug!(%rejection, "input rejected");
    AppError::InvalidInput
}

/// Turns a failed check into `invalid_input`.
pub fn require(ok: bool) -> Result<(), AppError> {
    if ok {
        Ok(())
    } else {
        Err(AppError::InvalidInput)
    }
}

/// True when `text` has at least one character that is not whitespace.
pub fn not_blank(text: &str) -> bool {
    !text.trim().is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blank_means_only_whitespace() {
        assert!(!not_blank(""));
        assert!(!not_blank("  \t\n"));
        assert!(not_blank(" a "));
    }

    #[test]
    fn require_maps_false_to_invalid_input() {
        assert!(require(true).is_ok());
        assert!(matches!(require(false), Err(AppError::InvalidInput)));
    }
}
