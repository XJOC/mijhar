//! `index.html` and the tab icon as each identity shows them.

use std::time::Instant;

use axum::body::{Body, to_bytes};
use axum::http::{HeaderMap, Request, StatusCode, header};
use bi_store::models::{ChartMode, LogoSlot};
use bi_store::repos::logos::{self, NewLogo};
use bi_store::repos::settings::{self, IdentitySettings};
use tower::ServiceExt;

use super::{personalise, style};
use crate::identity::{DEFAULT_NAME, palette};
use crate::routes::router;
use crate::state::AppState;
use crate::test_support;

const BUILT: &str = include_str!("../../tests/fixtures/dist/index.html");
const SOURCE: &str = include_str!("../../../../frontend/index.html");

async fn save(state: &AppState, name: &str, primary: Option<&str>) {
    let stored = IdentitySettings {
        product_name: Some(name.to_owned()),
        primary_color: primary.map(str::to_owned),
        second_color: None,
        chart_mode: ChartMode::Follow,
        currency: None,
    };
    settings::set_identity(&state.pool, &stored).await.unwrap();
}

async fn save_logo(state: &AppState, width: i64, height: i64) {
    let logo = NewLogo {
        slot: LogoSlot::Light,
        mime: "image/png",
        bytes: b"png",
        width,
        height,
        hash: &"a".repeat(64),
    };
    assert!(logos::put(&state.pool, &logo).await.unwrap());
}

async fn get(state: &AppState, path: &str, etag: Option<&str>) -> (StatusCode, HeaderMap, String) {
    let mut request = Request::builder().uri(path);
    if let Some(etag) = etag {
        request = request.header(header::IF_NONE_MATCH, etag);
    }
    let response = router(state.clone())
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap();
    let status = response.status();
    let headers = response.headers().clone();
    let body = to_bytes(response.into_body(), 64 * 1024).await.unwrap();
    (status, headers, String::from_utf8(body.to_vec()).unwrap())
}

#[tokio::test]
async fn mijhars_identity_is_served_as_built() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, fresh, body) = get(&state, "/", None).await;
    assert_eq!(body, BUILT);
    // Saved back after a client identity, it is the same page again.
    save(&state, "مِجهَر", None).await;
    let (_, headers, body) = get(&state, "/", None).await;
    assert_eq!(body, BUILT);
    assert_eq!(headers.get(header::ETAG), fresh.get(header::ETAG));
}

#[tokio::test]
async fn a_client_identity_is_on_the_page_before_any_script_runs() {
    let (_dir, state) = test_support::state().await.unwrap();
    save(&state, r#"<Rawasi & "co">"#, Some("#2747A8")).await;
    let (status, headers, body) = get(&state, "/dashboards/3", None).await;

    assert_eq!(status, StatusCode::OK);
    assert!(
        body.contains("<title>&lt;Rawasi &amp; &quot;co&quot;&gt;</title>"),
        "{body}"
    );
    assert!(!body.contains("fixture"));
    assert_eq!(body.matches(r#"rel="icon""#).count(), 1);
    assert!(body.contains(r#"href="/identity-icon.svg?v="#), "{body}");
    let expected = "<style id=\"identity-tokens\">\
        :root{--color-accent:#486ED3;--color-accent-text:#648DF5;--color-on-accent:#FFFFFF}\
        :root[data-theme='light'],[data-theme='light']\
        {--color-accent:#2747A8;--color-accent-text:#2747A8;--color-on-accent:#FFFFFF}\
        @media (prefers-color-scheme:light){:root:not([data-theme])\
        {--color-accent:#2747A8;--color-accent-text:#2747A8;--color-on-accent:#FFFFFF}}\
        </style></head>";
    // After the bundle's stylesheet, so it wins over the default tokens.
    assert!(body.contains(expected), "{body}");
    assert_eq!(headers.get(header::CACHE_CONTROL).unwrap(), "no-cache");
    assert!(headers.contains_key(header::CONTENT_SECURITY_POLICY));
    let length = headers.get(header::CONTENT_TYPE).unwrap();
    assert_eq!(length, "text/html; charset=utf-8");
}

#[tokio::test]
async fn the_entity_tag_follows_the_identity() {
    let (_dir, state) = test_support::state().await.unwrap();
    save(&state, "ours", Some("#2747A8")).await;
    let (_, headers, _) = get(&state, "/", None).await;
    let tag = headers
        .get(header::ETAG)
        .unwrap()
        .to_str()
        .unwrap()
        .to_owned();

    let (status, _, body) = get(&state, "/", Some(&tag)).await;
    assert_eq!((status, body.as_str()), (StatusCode::NOT_MODIFIED, ""));
    save(&state, "ours", Some("#FFE600")).await;
    let (status, _, body) = get(&state, "/", Some(&tag)).await;
    assert_eq!(status, StatusCode::OK);
    assert!(body.contains("--color-accent:#FFE600"), "{body}");
}

#[tokio::test]
async fn a_name_alone_changes_the_title_and_the_icon_and_no_colour() {
    let (_dir, state) = test_support::state().await.unwrap();
    save(&state, "ours", None).await;
    let (_, _, body) = get(&state, "/", None).await;
    assert!(body.contains("<title>ours</title>"));
    assert!(body.contains("/identity-icon.svg?v="));
    assert!(!body.contains("<style"));
}

#[tokio::test]
async fn a_square_logo_is_the_tab_icon_and_a_wide_one_is_not() {
    let (_dir, state) = test_support::state().await.unwrap();
    save_logo(&state, 300, 200).await;
    let (_, _, body) = get(&state, "/", None).await;
    let logo = format!(
        r#"<link rel="icon" type="image/png" href="/api/v1/identity/logo/light?v={}" />"#,
        "a".repeat(64)
    );
    assert!(body.contains(&logo), "{body}");
    assert!(body.contains("<title>مِجهَر</title>"));

    save_logo(&state, 301, 200).await;
    let (_, _, body) = get(&state, "/", None).await;
    assert!(body.contains("/identity-icon.svg?v="), "{body}");
}

#[tokio::test]
async fn the_letter_icon_is_the_first_letter_on_the_accent() {
    let (_dir, state) = test_support::state().await.unwrap();
    save(&state, "<ours", Some("#FFE600")).await;
    let (status, headers, svg) = get(&state, "/identity-icon.svg?v=1", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(headers.get(header::CONTENT_TYPE).unwrap(), "image/svg+xml");
    assert_eq!(
        headers.get(header::X_CONTENT_TYPE_OPTIONS).unwrap(),
        "nosniff"
    );
    // The light theme's fill and its ink.
    assert!(svg.contains(r##"fill="#938400""##), "{svg}");
    assert!(svg.contains(r##"fill="#0B0D10">&lt;</text>"##), "{svg}");

    save(&state, "رواسي", None).await;
    let (_, _, svg) = get(&state, "/identity-icon.svg", None).await;
    assert!(svg.contains(r##"fill="#0E7799""##), "{svg}");
    assert!(svg.contains(r##"fill="#FFFFFF">ر</text>"##), "{svg}");
}

#[tokio::test]
async fn a_public_link_page_wears_the_identity_and_keeps_its_headers() {
    let (_dir, state) = test_support::state().await.unwrap();
    save(&state, "ours", None).await;
    let path = format!("/p/{}", "ab".repeat(32));
    let (_, headers, body) = get(&state, &path, None).await;
    assert!(body.contains("<title>ours</title>"));
    assert_eq!(headers.get(header::CACHE_CONTROL).unwrap(), "no-store");
    assert_eq!(headers.get(header::REFERRER_POLICY).unwrap(), "no-referrer");
}

/// The page the repository's UI builds from holds what the server replaces.
#[test]
fn the_real_page_is_personalised() {
    let brand = crate::identity::Brand {
        name: "ours".to_owned(),
        primary: None,
        second: None,
        chart_mode: ChartMode::Follow,
        currency: "SAR".to_owned(),
        tokens: None,
        logos: Vec::new(),
    };
    let page = personalise(SOURCE, &brand).unwrap();
    assert!(page.contains("<title>ours</title>"), "{page}");
    assert!(!page.contains("/favicon.svg"), "{page}");
    assert_eq!(page.matches(r#"rel="icon""#).count(), 1);
    let themed = palette::tokens(crate::identity::color::Rgb::new(0x27_47_A8)).unwrap();
    assert!(style(&themed).starts_with("<style id=\"identity-tokens\">:root{"));
}

/// Four settings and the logos from SQLite and the tokens computed, on every
/// load with nothing cached: about 0.3 ms in a debug build. The ceiling leaves
/// room for a slow runner.
#[tokio::test]
async fn personalising_the_page_is_cheap() {
    let (_dir, state) = test_support::state().await.unwrap();
    save(&state, "ours", Some("#FFE600")).await;
    save_logo(&state, 512, 128).await;
    const LOADS: u32 = 100;
    let started = Instant::now();
    for _ in 0..LOADS {
        let brand = crate::identity::load(&state.pool).await.unwrap();
        assert!(personalise(BUILT, &brand).is_some());
    }
    let per_load = started.elapsed() / LOADS;
    assert!(per_load.as_millis() < 20, "{per_load:?}");
}

#[tokio::test]
async fn a_chosen_currency_is_on_the_page_and_changes_nothing_else() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, _, built) = get(&state, "/", None).await;
    let stored = IdentitySettings {
        currency: Some("USD".to_owned()),
        ..IdentitySettings::default()
    };
    settings::set_identity(&state.pool, &stored).await.unwrap();
    let (_, _, page) = get(&state, "/", None).await;
    assert!(page.contains("<html data-currency=\"USD\""), "{page}");
    // The fixture's title is not the product's name, which the built page has.
    let built = built.replacen("fixture", DEFAULT_NAME, 1);
    assert_eq!(page.replacen(" data-currency=\"USD\"", "", 1), built);
}
