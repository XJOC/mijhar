//! The three headers every public answer carries, and what counts as public.

use axum::extract::Request;
use axum::http::{HeaderName, HeaderValue, header};
use axum::middleware::Next;
use axum::response::Response;

const ROBOTS: HeaderName = HeaderName::from_static("x-robots-tag");

/// A path that holds a link token: the page (`/p/:token`) and the API
/// (`/api/v1/public/*`). Leading slashes are ignored, because the page route
/// is a fallback that serves the app for a path like `//p/x` too.
pub(crate) fn is_public_path(path: &str) -> bool {
    let path = path.trim_start_matches('/');
    let under = |prefix: &str| {
        path.strip_prefix(prefix)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
    };
    under("p") || under("api/v1/public")
}

/// Runs around the whole router, so it also covers an answer the router makes
/// before a public handler runs (an `Origin` refusal, an unknown path, a wrong
/// method) and the page `index.html`, whose own `Referrer-Policy` and
/// `Cache-Control` it replaces. `no-referrer` keeps the token out of the
/// `Referer` of a link in a text card, `noindex` keeps the page out of search
/// engines, and `no-store` keeps the answer out of shared caches.
pub(crate) async fn public_headers(request: Request, next: Next) -> Response {
    let public = is_public_path(request.uri().path());
    let mut response = next.run(request).await;
    if public {
        let headers = response.headers_mut();
        headers.insert(
            header::REFERRER_POLICY,
            HeaderValue::from_static("no-referrer"),
        );
        headers.insert(ROBOTS, HeaderValue::from_static("noindex, nofollow"));
        headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    }
    response
}

#[cfg(test)]
mod tests {
    use super::is_public_path;

    #[test]
    fn the_page_and_the_api_are_public_and_nothing_else_is() {
        for path in [
            "/p",
            "/p/",
            "/p/abc",
            "//p/abc",
            "/api/v1/public",
            "/api/v1/public/abc",
            "/api/v1/public/abc/widgets/1/run",
        ] {
            assert!(is_public_path(path), "{path}");
        }
        for path in [
            "/",
            "/pages",
            "/p2/x",
            "/api/v1/publicity",
            "/api/v1/dashboards/1",
            "/assets/p/x.js",
            "/dashboards/p/1",
        ] {
            assert!(!is_public_path(path), "{path}");
        }
    }
}
