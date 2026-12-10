//! The requests to Metabase: where they may go, how they are signed and how
//! much an answer may hold. Nothing here logs, and no error carries the
//! address, a header or a response body.

use std::time::Duration;

use reqwest::header::{HeaderName, HeaderValue};
use reqwest::{Client, Response, StatusCode, Url, redirect};

use super::FetchError;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
/// The whole request, the body included.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(120);
/// One answer. A real one is a few megabytes.
pub(super) const MAX_BODY_BYTES: u64 = 64 * 1024 * 1024;

/// An API key or a session value. It has no `Debug` and no `Display`, so it
/// cannot be formatted into a log or a message by mistake.
pub struct Secret(String);

impl Secret {
    pub fn new(value: String) -> Self {
        Self(value)
    }

    /// The header Metabase reads it from: an API key starts with `mb_`.
    fn header(&self) -> Result<(HeaderName, HeaderValue), FetchError> {
        let value = self.0.trim();
        if value.is_empty() {
            return Err(FetchError::Secret);
        }
        let name = if value.starts_with("mb_") {
            "x-api-key"
        } else {
            "x-metabase-session"
        };
        let mut value = HeaderValue::from_str(value).map_err(|_| FetchError::Secret)?;
        value.set_sensitive(true);
        Ok((HeaderName::from_static(name), value))
    }
}

/// One Metabase server and the credential for it.
pub struct Metabase {
    http: Client,
    /// Without a trailing slash; it may hold a path the server sits under.
    base: String,
    auth: (HeaderName, HeaderValue),
    plain: bool,
}

impl Metabase {
    /// `address` must be an `http` or `https` URL with no user name, query or
    /// fragment.
    pub fn new(address: &str, secret: Secret) -> Result<Self, FetchError> {
        let url = Url::parse(address.trim()).map_err(|_| FetchError::Address)?;
        let usable = matches!(url.scheme(), "http" | "https")
            && url.host_str().is_some_and(|host| !host.is_empty())
            && url.username().is_empty()
            && url.password().is_none()
            && url.query().is_none()
            && url.fragment().is_none();
        if !usable {
            return Err(FetchError::Address);
        }
        // No redirects: `reqwest` carries a custom header such as the key to
        // whatever host a redirect names.
        let mut builder = Client::builder()
            .redirect(redirect::Policy::none())
            .connect_timeout(CONNECT_TIMEOUT)
            .timeout(REQUEST_TIMEOUT);
        // Over `http` a proxy from the environment would read the key.
        if url.scheme() == "http" {
            builder = builder.no_proxy();
        }
        let http = builder
            .build()
            .map_err(|source| FetchError::Client(source.without_url()))?;
        Ok(Self {
            http,
            base: url.as_str().trim_end_matches('/').to_owned(),
            auth: secret.header()?,
            plain: url.scheme() == "http",
        })
    }

    /// The credential travels unencrypted to this address.
    pub fn is_plain_http(&self) -> bool {
        self.plain
    }

    /// `None` when this Metabase has no such route (404).
    pub(super) async fn find(&self, path: &str) -> Result<Option<Response>, FetchError> {
        let (name, value) = self.auth.clone();
        let sent = self
            .http
            .get(format!("{}/api/{path}", self.base))
            .header(name, value)
            .send()
            .await;
        let response = sent.map_err(|source| FetchError::Request {
            path: path.to_owned(),
            cause: root_cause(&source.without_url()),
        })?;
        let status = response.status();
        let path = path.to_owned();
        match status {
            StatusCode::NOT_FOUND => Ok(None),
            StatusCode::UNAUTHORIZED => Err(FetchError::Unauthorized),
            status if status.is_redirection() => Err(FetchError::Redirect),
            status if !status.is_success() => Err(FetchError::Status {
                path,
                status: status.as_u16(),
            }),
            _ => Ok(Some(response)),
        }
    }

    pub(super) async fn get(&self, path: &str) -> Result<Response, FetchError> {
        self.find(path).await?.ok_or_else(|| FetchError::Status {
            path: path.to_owned(),
            status: 404,
        })
    }
}

/// The innermost cause, such as a refused connection or an unknown
/// certificate: what the person running the command can act on.
fn root_cause(error: &dyn std::error::Error) -> String {
    let mut cause = error;
    while let Some(under) = cause.source() {
        cause = under;
    }
    cause.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn connect(address: &str) -> Result<Metabase, FetchError> {
        Metabase::new(address, Secret::new("mb_key".to_owned()))
    }

    #[test]
    fn only_plain_http_and_https_addresses_are_taken() {
        for address in [
            "https://metabase.example.com",
            "https://example.com/metabase/",
            "http://10.0.0.5:3000",
        ] {
            assert!(connect(address).is_ok(), "{address}");
        }
        for address in [
            "metabase.example.com",
            "file:///etc/passwd",
            "ftp://example.com",
            "https://user:pass@example.com",
            "https://user@example.com",
            "https://example.com/?a=1",
            "https://example.com/#top",
            "",
        ] {
            assert!(
                matches!(connect(address), Err(FetchError::Address)),
                "{address}"
            );
        }
    }

    #[test]
    fn the_prefix_picks_the_header_and_the_value_is_marked_secret() {
        let (name, value) = Secret::new(" mb_abc \n".to_owned()).header().unwrap();
        assert_eq!(name.as_str(), "x-api-key");
        assert_eq!(value.to_str().unwrap(), "mb_abc");
        assert!(value.is_sensitive());
        assert!(!format!("{value:?}").contains("mb_abc"));
        let (name, _) = Secret::new("0f9c-session".to_owned()).header().unwrap();
        assert_eq!(name.as_str(), "x-metabase-session");
        for bad in ["", "  ", "two\nlines"] {
            assert!(Secret::new(bad.to_owned()).header().is_err());
        }
    }
}
