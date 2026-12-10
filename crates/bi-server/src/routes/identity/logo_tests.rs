//! The logo routes: upload, serve and delete, and every file they refuse.

use std::convert::Infallible;

use axum::body::{Body, Bytes, to_bytes};
use axum::http::{HeaderMap, Method, Request, StatusCode, header};
use bi_store::models::Role;
use futures_util::stream;
use serde_json::{Value, json};
use tower::ServiceExt;

use super::tests::{READ, admin};
use crate::routes::router;
use crate::state::AppState;
use crate::test_support::{self, PUBLIC_URL, call, signed_in};

const LIMIT: usize = 512 * 1024;
const SVG: &str =
    r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><use href="#m"/></svg>"##;

/// A PNG as far as its header says.
fn png(width: u32, height: u32) -> Vec<u8> {
    let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
    bytes.extend_from_slice(&width.to_be_bytes());
    bytes.extend_from_slice(&height.to_be_bytes());
    bytes.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
    bytes
}

fn upload(slot: &str, cookie: &str, body: impl Into<Body>) -> Request<Body> {
    Request::builder()
        .method(Method::PUT)
        .uri(format!("/api/v1/admin/identity/logo/{slot}"))
        .header(header::ORIGIN, PUBLIC_URL)
        .header(header::COOKIE, cookie)
        .body(body.into())
        .unwrap()
}

/// The status, headers and body of one request.
async fn raw(state: &AppState, request: Request<Body>) -> (StatusCode, HeaderMap, Bytes) {
    let response = router(state.clone()).oneshot(request).await.unwrap();
    let status = response.status();
    let headers = response.headers().clone();
    let body = to_bytes(response.into_body(), 2 * LIMIT).await.unwrap();
    (status, headers, body)
}

async fn put(state: &AppState, slot: &str, cookie: &str, bytes: Vec<u8>) -> (StatusCode, Value) {
    let (status, _, body) = raw(state, upload(slot, cookie, bytes)).await;
    (status, serde_json::from_slice(&body).unwrap())
}

/// `GET` without a session, as the login page's `<img>` sends it.
async fn fetch(state: &AppState, uri: &str) -> (StatusCode, HeaderMap, Bytes) {
    let request = Request::builder().uri(uri).body(Body::empty()).unwrap();
    raw(state, request).await
}

async fn logos(state: &AppState) -> Value {
    let (_, _, body) = fetch(state, READ).await;
    serde_json::from_slice::<Value>(&body).unwrap()["logos"].clone()
}

#[tokio::test]
async fn an_uploaded_logo_is_listed_and_served_to_anyone_under_a_strict_policy() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    for (bytes, mime, width, height, wide) in [
        (png(512, 128), "image/png", 512, 128, true),
        (SVG.as_bytes().to_vec(), "image/svg+xml", 64, 64, false),
    ] {
        let (status, answer) = put(&state, "light", &cookie, bytes.clone()).await;
        assert_eq!(status, StatusCode::OK, "{answer}");
        let url = answer["light"]["url"].as_str().unwrap().to_owned();
        let hash = url.strip_prefix("/api/v1/identity/logo/light?v=").unwrap();
        assert_eq!(hash.len(), 64);
        let light = json!({ "url": url, "width": width, "height": height, "wide": wide });
        let expected = json!({ "light": light, "dark": null });
        assert_eq!(answer, expected);
        assert_eq!(logos(&state).await, expected);

        let (status, headers, body) = fetch(&state, &url).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body, bytes);
        for (name, value) in [
            (header::CONTENT_TYPE, mime),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
            (
                header::CONTENT_SECURITY_POLICY,
                "default-src 'none'; style-src 'unsafe-inline'; sandbox",
            ),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ] {
            assert_eq!(headers.get(&name).unwrap(), value, "{name}");
        }
    }
}

#[tokio::test]
async fn the_dark_logo_needs_the_light_one_and_leaves_with_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let refused = json!({ "code": "identity_logo_dark_without_light" });
    let answer = put(&state, "dark", &cookie, png(112, 112)).await;
    assert_eq!(answer, (StatusCode::UNPROCESSABLE_ENTITY, refused));
    assert_eq!(logos(&state).await, json!({ "light": null, "dark": null }));

    put(&state, "light", &cookie, png(112, 112)).await;
    let (status, answer) = put(&state, "dark", &cookie, png(224, 112)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(answer["dark"]["width"], json!(224));

    let delete = |slot: &'static str| {
        let (state, cookie) = (state.clone(), cookie.clone());
        async move {
            let uri = format!("/api/v1/admin/identity/logo/{slot}");
            let sent = call(&state, Method::DELETE, &uri, &cookie, None).await;
            assert_eq!(sent.unwrap().status, StatusCode::NO_CONTENT, "{slot}");
        }
    };
    delete("dark").await;
    assert!(logos(&state).await["light"].is_object());
    put(&state, "dark", &cookie, png(224, 112)).await;
    delete("light").await;
    assert_eq!(logos(&state).await, json!({ "light": null, "dark": null }));
    // Deleting what is not there is no failure: a reset sends it either way.
    delete("light").await;
    let (status, _, body) = fetch(&state, "/api/v1/identity/logo/dark").await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(body, r#"{"code":"not_found"}"#);
}

#[tokio::test]
async fn each_bad_file_has_its_code_and_keeps_the_logo_before_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    put(&state, "light", &cookie, png(512, 128)).await;
    let before = logos(&state).await;
    let mut heavy = png(512, 128);
    heavy.resize(LIMIT + 1, 0);
    let active = br#"<svg viewBox="0 0 1 1" onload="alert(1)"/>"#.to_vec();
    for (bytes, code) in [
        (b"GIF89a".to_vec(), "identity_logo_type"),
        (b"<html><svg/></html>".to_vec(), "identity_logo_type"),
        (Vec::new(), "identity_logo_type"),
        (heavy, "identity_logo_too_large"),
        (png(512, 111), "identity_logo_too_small"),
        (active, "identity_logo_unsafe"),
    ] {
        let answer = put(&state, "light", &cookie, bytes).await;
        let refused = json!({ "code": code });
        assert_eq!(answer, (StatusCode::UNPROCESSABLE_ENTITY, refused));
        assert_eq!(logos(&state).await, before, "{code}");
    }
}

#[tokio::test]
async fn a_file_of_exactly_the_limit_is_taken() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let mut bytes = png(512, 128);
    bytes.resize(LIMIT, 0);
    let (status, _) = put(&state, "light", &cookie, bytes).await;
    assert_eq!(status, StatusCode::OK);
}

/// A body with no end: only a reader that stops at the limit answers it.
#[tokio::test]
async fn the_limit_stops_the_reading_of_the_body() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let chunk = Bytes::from_static(&[0x89; 64 * 1024]);
    let endless = stream::repeat_with(move || Ok::<_, Infallible>(chunk.clone()));
    let request = upload("light", &cookie, Body::from_stream(endless));
    let (status, _, body) = raw(&state, request).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body, r#"{"code":"identity_logo_too_large"}"#);
}

#[tokio::test]
async fn only_the_admin_changes_the_logos() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_viewer, viewer) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    for slot in ["light", "dark"] {
        let (status, _) = put(&state, slot, &viewer, png(112, 112)).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        let (status, _) = put(&state, slot, "", png(112, 112)).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        let uri = format!("/api/v1/admin/identity/logo/{slot}");
        let sent = call(&state, Method::DELETE, &uri, &viewer, None).await;
        assert_eq!(sent.unwrap().status, StatusCode::FORBIDDEN);
    }
    assert_eq!(logos(&state).await, json!({ "light": null, "dark": null }));
}

#[tokio::test]
async fn there_are_two_slots() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let (status, answer) = put(&state, "wide", &cookie, png(112, 112)).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(answer, json!({ "code": "invalid_input" }));
}
