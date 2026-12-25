//! The built web UI, served by the binary itself. `/api/*` belongs to the
//! API alone: an unknown API path gets the JSON 404, never the page.

mod encoding;

use std::borrow::Cow;
use std::fmt::Write as _;

use axum::body::Body;
use axum::extract::State;
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use rust_embed::{EmbeddedFile, RustEmbed};
use sha2::{Digest, Sha256};

use crate::error::AppError;
use crate::identity::{self, page};
use crate::state::AppState;

/// The web build packs one copy of each asset into dist/embedded.
/// Debug builds read it from disk on each request. `allow_missing` lets clippy and the tests compile on
/// a checkout where the UI was never built: such a binary answers UI paths
/// with 404.
#[derive(RustEmbed)]
#[cfg_attr(not(test), folder = "../../frontend/dist/embedded/")]
#[cfg_attr(test, folder = "tests/fixtures/dist/")]
#[allow_missing = true]
struct Dist;

const INDEX: &str = "index.html";
/// Vite writes every bundled file here with a content hash in its name, so a
/// changed file gets a new URL and the old one can be cached for good.
const HASHED_DIR: &str = "assets/";
const CACHE_HASHED: &str = "public, max-age=31536000, immutable";
/// The page itself is revalidated on every load, so a new release reaches the
/// browser at once and pulls in the new hashed files.
const CACHE_PAGE: &str = "no-cache";
/// Everything from this origin only, with three exceptions. Inline styles:
/// CodeMirror adds its theme as a `<style>` element (it uses constructed
/// stylesheets only inside a shadow root), and without it the SQL editor
/// loses its layout. Allowing it with a nonce would mean rewriting
/// `index.html` per request and a frontend change. WebAssembly: the PDF
/// export compiles a module in the page, which `'wasm-unsafe-eval'` allows
/// without allowing `eval` of strings; scripts stay `'self'`. `blob:` images:
/// the identity screen shows a picked logo before it is saved, and only a
/// script of this origin can make such an address.
const CSP: &str = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

/// Whether this binary carries the UI, so startup can say when it does not.
pub(crate) fn is_embedded() -> bool {
    Dist::get(INDEX).is_some()
}

/// The router's fallback: every path no API route matched.
pub(crate) async fn serve(
    State(state): State<AppState>,
    method: Method,
    uri: Uri,
    request: HeaderMap,
) -> Response {
    let path = uri.path();
    let is_api = path == "/api" || path.starts_with("/api/");
    if is_api || !(method == Method::GET || method == Method::HEAD) {
        return not_found();
    }
    let asset = path.trim_start_matches('/');
    if asset.starts_with(HASHED_DIR) {
        // The .gz suffix is private to the embedded tree. Only expose the
        // URL referenced by the page, including to clients using identity.
        if asset.ends_with(".gz") {
            return not_found();
        }
        if let Some(file) = Dist::get(&format!("{asset}.gz")) {
            return encoding::serve(asset, file.data, &file.metadata.sha256_hash(), &request).await;
        }
    }
    let Some((name, file)) = lookup(path) else {
        return not_found();
    };
    let mut hash = file.metadata.sha256_hash();
    let mut data = file.data;
    if name == INDEX
        && let Some(page) = identity_page(&state, &data).await
    {
        hash = Sha256::digest(page.as_bytes()).into();
        data = Cow::Owned(page.into_bytes());
    }
    respond(name, data, &etag(&hash, false), &request)
}

/// `index.html` under the organization's identity, read on every load; `None`
/// to serve the built page. A database that cannot be read costs the identity,
/// not the page.
async fn identity_page(state: &AppState, built: &[u8]) -> Option<String> {
    let brand = match identity::load(&state.pool).await {
        Ok(brand) => brand,
        Err(error) => {
            let code = error.code();
            tracing::warn!(code, "index.html served without the identity");
            return None;
        }
    };
    page::personalise(std::str::from_utf8(built).ok()?, &brand)
}

/// The embedded file a page path names. A path that names no file is a route
/// of the single-page app and gets `index.html`. A missing hashed file does
/// not: a page left open across an upgrade asks for its old chunks, and
/// should see a 404 rather than HTML it would try to run as a script.
fn lookup(path: &str) -> Option<(&str, EmbeddedFile)> {
    let name = path.trim_start_matches('/');
    if !name.is_empty() {
        if let Some(file) = Dist::get(name) {
            return Some((name, file));
        }
        if name.starts_with(HASHED_DIR) {
            return None;
        }
    }
    Dist::get(INDEX).map(|file| (INDEX, file))
}

fn respond(name: &str, data: Cow<'static, [u8]>, etag: &str, request: &HeaderMap) -> Response {
    let mut response = if matches_etag(request, etag) {
        StatusCode::NOT_MODIFIED.into_response()
    } else {
        // In a release build `data` borrows the bytes inside the binary, so
        // the body is sent from there with no copy per request.
        let mut response = Response::new(Body::from(data));
        response.headers_mut().insert(
            header::CONTENT_TYPE,
            HeaderValue::from_static(content_type(name)),
        );
        response
    };
    let headers = response.headers_mut();
    if let Ok(value) = HeaderValue::from_str(etag) {
        headers.insert(header::ETAG, value);
    }
    let cache = if name.starts_with(HASHED_DIR) {
        CACHE_HASHED
    } else {
        CACHE_PAGE
    };
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    if name == INDEX {
        headers.insert(
            header::REFERRER_POLICY,
            HeaderValue::from_static("same-origin"),
        );
        headers.insert(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static(CSP),
        );
    }
    response
}

/// The first half of the SHA-256 that `rust-embed` computes at build time:
/// enough to tell two versions of a file apart.
fn etag(hash: &[u8; 32], gzip: bool) -> String {
    let mut tag = String::with_capacity(39);
    tag.push('"');
    if gzip {
        tag.push_str("gzip-");
    }
    for byte in &hash[..16] {
        // Writing to a `String` cannot fail.
        let _ = write!(tag, "{byte:02x}");
    }
    tag.push('"');
    tag
}

/// A proxy that compresses a page on its way marks the tag as weak, `W/"..."`,
/// and the browser sends it back like that. It still names the same page.
fn matches_etag(request: &HeaderMap, etag: &str) -> bool {
    request
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|tags| {
            tags.split(',')
                .map(str::trim)
                .any(|tag| tag.strip_prefix("W/").unwrap_or(tag) == etag)
        })
}

/// The types of the files Vite emits. `rust-embed` can guess types, but only
/// through a crate outside the approved list.
fn content_type(name: &str) -> &'static str {
    match name.rsplit_once('.').map(|(_, ext)| ext) {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json" | "map") => "application/json",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("ico") => "image/x-icon",
        Some("woff2") => "font/woff2",
        Some("wasm") => "application/wasm",
        Some("txt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn not_found() -> Response {
    AppError::Store(StoreError::NotFound).into_response()
}

#[cfg(test)]
mod tests {
    use axum::body::{Body, Bytes, to_bytes};
    use axum::http::{HeaderMap, HeaderName, Method, Request, StatusCode, header};
    use tower::ServiceExt;

    use crate::routes::router;
    use crate::test_support;

    const ASSET: &str = "/assets/app-0a1b2c3d.js";

    struct Reply {
        status: StatusCode,
        headers: HeaderMap,
        body: Bytes,
    }

    impl Reply {
        fn header(&self, name: header::HeaderName) -> Option<&str> {
            self.headers.get(name).and_then(|value| value.to_str().ok())
        }

        fn is_index(&self) -> bool {
            self.body.starts_with(b"<!doctype html>")
        }
    }

    async fn send(method: Method, path: &str, if_none_match: Option<&str>) -> Reply {
        let (_dir, state) = test_support::state().await.unwrap();
        let mut request = Request::builder().method(method).uri(path);
        if let Some(tag) = if_none_match {
            request = request.header(header::IF_NONE_MATCH, tag);
        }
        let response = router(state)
            .oneshot(request.body(Body::empty()).unwrap())
            .await
            .unwrap();
        Reply {
            status: response.status(),
            headers: response.headers().clone(),
            body: to_bytes(response.into_body(), 64 * 1024).await.unwrap(),
        }
    }

    async fn get(path: &str) -> Reply {
        send(Method::GET, path, None).await
    }

    fn assert_index(reply: &Reply) {
        assert_eq!(reply.status, StatusCode::OK);
        assert!(reply.is_index());
        assert_eq!(
            reply.header(header::CONTENT_TYPE),
            Some("text/html; charset=utf-8")
        );
        assert_eq!(reply.header(header::CACHE_CONTROL), Some("no-cache"));
    }

    fn assert_not_found_json(reply: &Reply) {
        assert_eq!(reply.status, StatusCode::NOT_FOUND);
        let body: serde_json::Value = serde_json::from_slice(&reply.body).unwrap();
        assert_eq!(body, serde_json::json!({ "code": "not_found" }));
    }

    #[tokio::test]
    async fn root_serves_the_index() {
        assert_index(&get("/").await);
    }

    #[tokio::test]
    async fn a_deep_link_serves_the_index() {
        assert_index(&get("/dashboards/3").await);
    }

    #[tokio::test]
    async fn an_unknown_api_path_is_the_json_404() {
        assert_not_found_json(&get("/api/v1/nope").await);
        assert_not_found_json(&get("/api/v2/health").await);
        assert_not_found_json(&get("/api").await);
    }

    #[tokio::test]
    async fn a_hashed_asset_has_its_type_and_a_long_cache() {
        let reply = get(ASSET).await;
        assert_eq!(reply.status, StatusCode::OK);
        assert_eq!(&reply.body[..], b"export const fixture = true;\n");
        assert_eq!(
            reply.header(header::CONTENT_TYPE),
            Some("text/javascript; charset=utf-8")
        );
        assert_eq!(
            reply.header(header::CACHE_CONTROL),
            Some("public, max-age=31536000, immutable")
        );
    }

    #[tokio::test]
    async fn a_missing_hashed_asset_is_not_the_page() {
        assert_not_found_json(&get("/assets/app-gone.js").await);
    }

    #[tokio::test]
    async fn a_post_on_a_page_path_is_not_the_page() {
        assert_not_found_json(&send(Method::POST, "/dashboards/3", None).await);
    }

    #[tokio::test]
    async fn the_page_carries_the_security_headers() {
        for path in ["/", "/index.html", "/dashboards/3"] {
            let reply = get(path).await;
            assert_eq!(
                reply.header(header::X_CONTENT_TYPE_OPTIONS),
                Some("nosniff")
            );
            assert_eq!(reply.header(header::REFERRER_POLICY), Some("same-origin"));
            assert_eq!(
                reply.header(header::CONTENT_SECURITY_POLICY),
                Some(
                    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
                )
            );
        }
    }

    /// `/p/:token` is the app's own page, so it is `index.html`, but its
    /// address holds a link token: it must not leave in a `Referer`, be
    /// indexed or be cached.
    #[tokio::test]
    async fn the_page_of_a_public_link_is_the_index_that_is_never_cached_or_indexed() {
        let token = "ab".repeat(32);
        for path in [format!("/p/{token}"), format!("/p/{token}?tab=2")] {
            let reply = get(&path).await;
            assert!(reply.is_index(), "{path}");
            assert_eq!(reply.header(header::REFERRER_POLICY), Some("no-referrer"));
            assert_eq!(
                reply.header(HeaderName::from_static("x-robots-tag")),
                Some("noindex, nofollow")
            );
            assert_eq!(reply.header(header::CACHE_CONTROL), Some("no-store"));
            // The rest of the page's headers are kept.
            assert!(reply.header(header::CONTENT_SECURITY_POLICY).is_some());
        }
        let other = get("/dashboards/3").await;
        assert_eq!(other.header(HeaderName::from_static("x-robots-tag")), None);
        assert_eq!(other.header(header::CACHE_CONTROL), Some("no-cache"));
    }

    /// The PDF export compiles a WebAssembly module in the page; only that
    /// is allowed, never `eval` of strings.
    #[tokio::test]
    async fn the_policy_allows_webassembly_and_not_eval() {
        let reply = get("/").await;
        let csp = reply.header(header::CONTENT_SECURITY_POLICY).unwrap();
        assert!(csp.contains("script-src 'self' 'wasm-unsafe-eval';"));
        assert!(!csp.contains("'unsafe-eval'"));
    }

    #[tokio::test]
    async fn a_wasm_file_is_served_as_wasm() {
        let reply = get("/assets/engine-0a1b2c3d.wasm").await;
        assert_eq!(reply.status, StatusCode::OK);
        assert_eq!(reply.header(header::CONTENT_TYPE), Some("application/wasm"));
    }

    #[tokio::test]
    async fn an_asset_is_never_sniffed() {
        let reply = get(ASSET).await;
        assert_eq!(
            reply.header(header::X_CONTENT_TYPE_OPTIONS),
            Some("nosniff")
        );
        assert_eq!(reply.header(header::CONTENT_SECURITY_POLICY), None);
    }

    #[tokio::test]
    async fn a_matching_etag_is_not_modified() {
        let first = get(ASSET).await;
        let tag = first.header(header::ETAG).unwrap();
        let again = send(Method::GET, ASSET, Some(tag)).await;
        assert_eq!(again.status, StatusCode::NOT_MODIFIED);
        assert!(again.body.is_empty());
        assert_eq!(again.header(header::ETAG), Some(tag));
    }

    #[tokio::test]
    async fn a_tag_a_proxy_marked_as_weak_is_not_modified_either() {
        let first = get("/").await;
        let tag = first.header(header::ETAG).unwrap();
        for sent in [format!("W/{tag}"), format!("\"older\", W/{tag}")] {
            let again = send(Method::GET, "/", Some(&sent)).await;
            assert_eq!(again.status, StatusCode::NOT_MODIFIED, "{sent}");
        }
        let changed = send(Method::GET, "/", Some("W/\"older\"")).await;
        assert_index(&changed);
    }
}
