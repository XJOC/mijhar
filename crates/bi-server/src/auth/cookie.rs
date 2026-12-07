//! Every cookie the server sets goes through here, so none can miss the
//! `HttpOnly`, `Secure` and `SameSite=Lax` attributes.

use std::time::Duration;

use axum_extra::extract::cookie::{Cookie, SameSite};

use crate::error::AppError;

pub fn build(
    name: &'static str,
    value: String,
    path: &'static str,
    max_age: Duration,
) -> Result<Cookie<'static>, AppError> {
    let max_age = max_age
        .try_into()
        .map_err(|_| AppError::Internal("cookie max-age out of range"))?;
    Ok(Cookie::build(base(name, value, path))
        .max_age(max_age)
        .build())
}

/// A cookie that deletes `name`. Path and attributes must match the original,
/// or the browser keeps it.
pub fn removal(name: &'static str, path: &'static str) -> Cookie<'static> {
    let mut cookie = base(name, String::new(), path);
    cookie.make_removal();
    cookie
}

fn base(name: &'static str, value: String, path: &'static str) -> Cookie<'static> {
    Cookie::build((name, value))
        .path(path)
        .http_only(true)
        .secure(true)
        .same_site(SameSite::Lax)
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cookies_carry_the_security_attributes() {
        let cookie = build("c", "v".to_owned(), "/x", Duration::from_secs(600)).unwrap();
        let header = cookie.to_string();
        for part in [
            "c=v",
            "HttpOnly",
            "Secure",
            "SameSite=Lax",
            "Path=/x",
            "Max-Age=600",
        ] {
            assert!(header.contains(part), "{header} lacks {part}");
        }
    }

    #[test]
    fn removal_expires_the_cookie_on_the_same_path() {
        let header = removal("c", "/x").to_string();
        assert!(header.contains("Max-Age=0"), "{header}");
        assert!(header.contains("Path=/x"), "{header}");
    }
}
