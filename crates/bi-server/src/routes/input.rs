//! Extractors for request input, and the checks every route shares.
//!
//! Axum's own extractors reject with a plain-text body and a status of their
//! choosing. These wrap them so any malformed input answers
//! `422 { "code": "invalid_input" }` through `AppError`, like every other error.

use std::cmp::Ordering;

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

/// A decimal number written as text (`-12.50`), as every DECIMAL is in the
/// API. Kept as digits, never as a float, so two of them compare without
/// losing any. Leading zeros of the whole part and trailing zeros of the
/// fraction are dropped, so equal numbers are equal values.
#[derive(Debug, PartialEq, Eq)]
pub struct Decimal {
    negative: bool,
    whole: String,
    fraction: String,
}

impl Decimal {
    /// An optional minus sign, digits, and optionally a point with digits
    /// after it. Anything else (spaces, a sign of plus, an exponent, a
    /// point with nothing on one side, non-ASCII digits) is `None`.
    pub fn parse(text: &str) -> Option<Self> {
        let (negative, unsigned) = match text.strip_prefix('-') {
            Some(rest) => (true, rest),
            None => (false, text),
        };
        let (whole, fraction) = match unsigned.split_once('.') {
            Some((_, "")) => return None,
            Some(parts) => parts,
            None => (unsigned, ""),
        };
        let digits = |part: &str| part.bytes().all(|byte| byte.is_ascii_digit());
        if whole.is_empty() || !digits(whole) || !digits(fraction) {
            return None;
        }
        let whole = match whole.trim_start_matches('0') {
            "" => "0",
            trimmed => trimmed,
        };
        let fraction = fraction.trim_end_matches('0');
        // Zero has no sign, so `-0` equals `0`.
        let zero = whole == "0" && fraction.is_empty();
        Some(Self {
            negative: negative && !zero,
            whole: whole.to_owned(),
            fraction: fraction.to_owned(),
        })
    }

    pub fn is_positive(&self) -> bool {
        !self.negative && !(self.whole == "0" && self.fraction.is_empty())
    }

    // A longer whole part is the larger number; the fractions then compare as
    // text, which is their numeric order once trailing zeros are gone.
    fn magnitude_cmp(&self, other: &Self) -> Ordering {
        self.whole
            .len()
            .cmp(&other.whole.len())
            .then_with(|| self.whole.cmp(&other.whole))
            .then_with(|| self.fraction.cmp(&other.fraction))
    }
}

impl Ord for Decimal {
    fn cmp(&self, other: &Self) -> Ordering {
        match (self.negative, other.negative) {
            (false, true) => Ordering::Greater,
            (true, false) => Ordering::Less,
            (false, false) => self.magnitude_cmp(other),
            (true, true) => other.magnitude_cmp(self),
        }
    }
}

impl PartialOrd for Decimal {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dec(text: &str) -> Decimal {
        Decimal::parse(text).unwrap()
    }

    #[test]
    fn decimals_parse_only_plain_numbers() {
        for good in [
            "0",
            "7",
            "-7",
            "0.5",
            "-0.5",
            "12.340",
            "0007",
            "10000000000000000000000.000000000001",
        ] {
            assert!(Decimal::parse(good).is_some(), "{good}");
        }
        for bad in [
            "", "-", ".", "5.", ".5", "+5", "1e3", " 5", "5 ", "5,5", "--5", "1.2.3", "a", "٥",
        ] {
            assert!(Decimal::parse(bad).is_none(), "{bad:?}");
        }
    }

    #[test]
    fn decimals_compare_by_value_not_by_text() {
        assert!(dec("9") < dec("10"));
        assert!(dec("9.75") < dec("10"));
        assert!(dec("0.25") < dec("0.3"));
        assert!(dec("0.5") < dec("0.55"));
        assert!(dec("-10") < dec("-9"));
        assert!(dec("-0.5") < dec("0"));
        assert!(dec("-1") < dec("1"));
        assert_eq!(dec("60"), dec("60.0"));
        assert_eq!(dec("007.50"), dec("7.5"));
        assert_eq!(dec("-0"), dec("0"));
        assert!(dec("10000000000000000000000.000000000001") > dec("10000000000000000000000"));
    }

    #[test]
    fn only_a_number_above_zero_is_positive() {
        assert!(dec("0.001").is_positive());
        assert!(!dec("0").is_positive());
        assert!(!dec("0.000").is_positive());
        assert!(!dec("-0").is_positive());
        assert!(!dec("-5").is_positive());
    }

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
