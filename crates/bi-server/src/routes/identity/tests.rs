//! `GET /identity` and `PUT /admin/identity`: who may read and write, the
//! derived tokens, and every refusal of a save.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::settings;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, api_request, call, send, signed_in};

pub const READ: &str = "/api/v1/identity";
pub const WRITE: &str = "/api/v1/admin/identity";

pub async fn admin(state: &AppState) -> String {
    signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap()
        .1
}

/// `GET /identity` as the login page sends it: with no session.
async fn read(state: &AppState) -> Value {
    let sent = send(state, api_request(Method::GET, READ, None, None))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    sent.body
}

pub fn mijhar() -> Value {
    json!({
        "product_name": "مِجهَر", "primary_color": null, "second_color": null,
        "chart_mode": "follow", "currency": "SAR", "tokens": null,
        "logos": { "light": null, "dark": null },
    })
}

fn input(name: &str, primary: Option<&str>, second: Option<&str>) -> Value {
    json!({
        "product_name": name, "primary_color": primary, "second_color": second,
        "chart_mode": "follow", "currency": "SAR",
    })
}

#[tokio::test]
async fn a_fresh_install_is_mijhar() {
    let (_dir, state) = test_support::state().await.unwrap();
    assert_eq!(read(&state).await, mijhar());
}

#[tokio::test]
async fn a_saved_identity_comes_back_with_its_tokens_to_anyone() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let body = input("  لوحات الرواسي ", Some("#2747a8"), Some("#B8862B"));
    let sent = call(&state, Method::PUT, WRITE, &cookie, Some(body))
        .await
        .unwrap();

    assert_eq!(sent.status, StatusCode::OK);
    let saved = json!({
        "product_name": "لوحات الرواسي", "primary_color": "#2747A8",
        "second_color": "#B8862B", "chart_mode": "follow", "currency": "SAR",
        "tokens": {
            "dark": { "accent": "#486ED3", "accent_text": "#648DF5", "on_accent": "#FFFFFF" },
            "light": { "accent": "#2747A8", "accent_text": "#2747A8", "on_accent": "#FFFFFF" },
        },
        "logos": { "light": null, "dark": null },
    });
    assert_eq!(sent.body, saved);
    assert_eq!(read(&state).await, saved);
}

#[tokio::test]
async fn only_the_admin_saves() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_viewer, viewer) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let body = input("ours", Some("#2747A8"), None);

    let sent = call(&state, Method::PUT, WRITE, &viewer, Some(body.clone()))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::FORBIDDEN);
    let sent = send(&state, api_request(Method::PUT, WRITE, None, Some(body)))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
    assert_eq!(read(&state).await, mijhar());
}

#[tokio::test]
async fn each_refusal_has_its_code_and_changes_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let long = "ا".repeat(41);
    let cases = [
        (input("   ", None, None), "identity_name_empty"),
        (input(&long, None, None), "identity_name_too_long"),
        (input("n", Some("2747A8"), None), "identity_color_invalid"),
        (input("n", None, Some("#GGGGGG")), "identity_color_invalid"),
        (input("n", Some("#808080"), None), "identity_color_grey"),
        (
            input("n", None, Some("#777777")),
            "identity_second_color_grey",
        ),
        (
            input("n", None, Some("#4CB5D5")),
            "identity_second_color_close",
        ),
        (
            input("n", Some("#2747A8"), Some("#754AB8")),
            "identity_second_color_close",
        ),
    ];
    let mut unknown_mode = input("n", None, None);
    unknown_mode["chart_mode"] = json!("rainbow");
    let mut unknown_field = input("n", None, None);
    unknown_field["tokens"] = json!(null);
    let currency = |code: &str| {
        let mut body = input("n", None, None);
        body["currency"] = json!(code);
        body
    };
    let unreadable = [
        unknown_mode,
        unknown_field,
        json!({ "product_name": "n" }),
        currency("usd"),
        currency("US"),
        currency("\"><b"),
    ];

    let cases = cases
        .into_iter()
        .chain(unreadable.map(|body| (body, "invalid_input")));
    for (body, code) in cases {
        let sent = call(&state, Method::PUT, WRITE, &cookie, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(sent.body, json!({ "code": code }), "{body}");
    }
    assert_eq!(read(&state).await, mijhar());
}

#[tokio::test]
async fn a_chosen_currency_is_read_by_anyone_and_the_riyal_leaves_no_row() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    for (code, stored) in [("USD", Some("USD".to_owned())), ("SAR", None)] {
        let mut body = input("مِجهَر", None, None);
        body["currency"] = json!(code);
        let sent = call(&state, Method::PUT, WRITE, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(read(&state).await["currency"], json!(code));
        assert_eq!(settings::currency(&state.pool).await.unwrap(), stored);
    }
}

#[tokio::test]
async fn a_name_is_counted_in_characters_not_bytes() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let name = "ا".repeat(40);
    let sent = call(
        &state,
        Method::PUT,
        WRITE,
        &cookie,
        Some(input(&name, None, None)),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["product_name"], json!(name));
}

#[tokio::test]
async fn putting_mijhars_values_back_restores_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let theirs = input("theirs", Some("#2747A8"), Some("#B8862B"));
    let ours = input("مِجهَر", None, None);
    for body in [theirs, ours] {
        let sent = call(&state, Method::PUT, WRITE, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
    }
    assert_eq!(read(&state).await, mijhar());
    let colors: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM app_settings WHERE key LIKE '%color'")
            .fetch_one(&state.pool)
            .await
            .unwrap();
    assert_eq!(colors, 0);
}

/// The identity routes write the identity's four keys and no other setting.
#[tokio::test]
async fn saving_the_identity_keeps_the_board_layout() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;
    let layout = json!({ "board_layout": "spaced" });
    call(
        &state,
        Method::PUT,
        "/api/v1/admin/settings",
        &cookie,
        Some(layout.clone()),
    )
    .await
    .unwrap();
    call(
        &state,
        Method::PUT,
        WRITE,
        &cookie,
        Some(input("n", None, None)),
    )
    .await
    .unwrap();
    let sent = call(&state, Method::GET, "/api/v1/settings", &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.body, layout);
}
