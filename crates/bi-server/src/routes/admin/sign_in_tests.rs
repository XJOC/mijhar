//! `/admin/sign-in`: who may sign in with the identity provider, and whether a
//! first sign-in makes the account. Only the admin reads or changes it, and the
//! next sign-in obeys it.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::settings::{self, SignInSettings};
use serde_json::{Value, json};

use crate::auth::{Identity, admit};
use crate::log_capture::Capture;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, signed_in};

const PATH: &str = "/api/v1/admin/sign-in";

async fn admin(state: &AppState) -> (i64, String) {
    let (user, cookie) = signed_in(&state.pool, "admin@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    (user.id, cookie)
}

async fn put(state: &AppState, cookie: &str, body: Value) -> Sent {
    call(state, Method::PUT, PATH, cookie, Some(body))
        .await
        .unwrap()
}

async fn get(state: &AppState, cookie: &str) -> Sent {
    call(state, Method::GET, PATH, cookie, None).await.unwrap()
}

fn shape(auto_create: bool, domains: &[&str], from_env: bool, oidc: bool) -> Value {
    json!({
        "auto_create": auto_create,
        "domains": domains,
        "domains_from_env": from_env,
        "oidc_configured": oidc,
    })
}

fn claims(sub: &str, email: &str) -> Identity {
    Identity {
        issuer: "https://accounts.google.com".to_owned(),
        subject: sub.to_owned(),
        email: Some(email.to_owned()),
        email_verified: Some(true),
        hosted_domain: Some("x.com".to_owned()),
        name: Some("Ana".to_owned()),
    }
}

#[tokio::test]
async fn it_starts_closed_and_says_whether_the_provider_is_set_up() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, cookie) = admin(&state).await;
    let sent = get(&state, &cookie).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body, shape(false, &[], false, false));

    let (_dir, state) = test_support::state_with_sign_in(&[], true).await.unwrap();
    let (_id, cookie) = admin(&state).await;
    assert_eq!(
        get(&state, &cookie).await.body,
        shape(false, &[], false, true)
    );
}

#[tokio::test]
async fn saving_cleans_the_domains_and_the_next_read_returns_them() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, cookie) = admin(&state).await;
    let body = json!({ "auto_create": true, "domains": [" Y.org ", "@X.com", "x.com"] });
    let sent = put(&state, &cookie, body).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body, shape(true, &["x.com", "y.org"], false, false));
    assert_eq!(get(&state, &cookie).await.body, sent.body);
    let stored = settings::sign_in(&state.pool).await.unwrap();
    assert_eq!(stored.domains, ["x.com", "y.org"]);
}

#[tokio::test]
async fn the_switch_cannot_be_on_with_no_domain_left() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, cookie) = admin(&state).await;
    let refused = json!({ "code": "auto_create_needs_domains" });

    let sent = put(
        &state,
        &cookie,
        json!({ "auto_create": true, "domains": [] }),
    )
    .await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::UNPROCESSABLE_ENTITY, refused.clone())
    );
    assert_eq!(
        settings::sign_in(&state.pool).await.unwrap(),
        SignInSettings::default()
    );

    // Taking out the last domain while it is on is the same refusal, and
    // changes nothing.
    put(
        &state,
        &cookie,
        json!({ "auto_create": true, "domains": ["x.com"] }),
    )
    .await;
    let sent = put(
        &state,
        &cookie,
        json!({ "auto_create": true, "domains": [] }),
    )
    .await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::UNPROCESSABLE_ENTITY, refused)
    );
    let stored = settings::sign_in(&state.pool).await.unwrap();
    assert_eq!(
        (stored.domains, stored.auto_create),
        (vec!["x.com".to_owned()], true)
    );

    // Off, the list may be emptied.
    let sent = put(
        &state,
        &cookie,
        json!({ "auto_create": false, "domains": [] }),
    )
    .await;
    assert_eq!(sent.body, shape(false, &[], false, false));
}

#[tokio::test]
async fn a_domain_that_is_not_one_is_refused_and_nothing_is_saved() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, cookie) = admin(&state).await;
    let long_label = format!("{}.com", "a".repeat(64));
    let long_name = format!("{}.com", vec!["a".repeat(60); 5].join("."));
    let many: Vec<String> = (0..51).map(|n| format!("d{n}.com")).collect();
    let bad: Vec<Value> = vec![
        json!(["x"]),
        json!([""]),
        json!(["a b.com"]),
        json!(["-x.com"]),
        json!(["x-.com"]),
        json!(["x..com"]),
        json!([".com"]),
        json!(["x.com."]),
        json!(["x.com/path"]),
        json!(["http://x.com"]),
        json!(["a@x.com"]),
        json!(["*.x.com"]),
        json!(["exämple.com"]),
        json!([long_label]),
        json!([long_name]),
        json!(many),
        json!([7]),
        json!("x.com"),
    ];
    for domains in bad {
        let sent = put(
            &state,
            &cookie,
            json!({ "auto_create": false, "domains": domains }),
        )
        .await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{domains}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{domains}");
    }
    assert_eq!(
        settings::sign_in(&state.pool).await.unwrap(),
        SignInSettings::default()
    );
}

#[tokio::test]
async fn the_body_needs_both_fields_and_no_other() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, cookie) = admin(&state).await;
    for body in [
        json!({ "domains": ["x.com"] }),
        json!({ "auto_create": false }),
        json!({ "auto_create": false, "domains": [], "role_id": 1 }),
        json!({ "auto_create": "yes", "domains": [] }),
    ] {
        let sent = put(&state, &cookie, body.clone()).await;
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{body}");
    }
}

#[tokio::test]
async fn the_list_in_the_environment_wins_and_is_not_overwritten() {
    let (_dir, state) = test_support::state_with_sign_in(&["env.com"], true)
        .await
        .unwrap();
    let (_id, cookie) = admin(&state).await;
    // A list saved earlier is not the one in force.
    settings::set_sign_in(
        &state.pool,
        &SignInSettings {
            domains: vec!["screen.org".to_owned()],
            auto_create: false,
        },
    )
    .await
    .unwrap();
    assert_eq!(
        get(&state, &cookie).await.body,
        shape(false, &["env.com"], true, true)
    );

    // The switch may be turned on with the environment's list in force, and
    // the list in the body is checked but not kept.
    let sent = put(
        &state,
        &cookie,
        json!({ "auto_create": true, "domains": ["other.com"] }),
    )
    .await;
    assert_eq!(sent.body, shape(true, &["env.com"], true, true));
    let stored = settings::sign_in(&state.pool).await.unwrap();
    assert_eq!(
        (stored.domains, stored.auto_create),
        (vec!["screen.org".to_owned()], true)
    );

    let sent = put(
        &state,
        &cookie,
        json!({ "auto_create": true, "domains": ["not a domain"] }),
    )
    .await;
    assert_eq!(sent.body, json!({ "code": "invalid_input" }));
}

#[tokio::test]
async fn only_the_admin_reads_or_changes_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let body = json!({ "auto_create": false, "domains": [] });
    assert_eq!(get(&state, &cookie).await.status, StatusCode::FORBIDDEN);
    assert_eq!(
        put(&state, &cookie, body).await.status,
        StatusCode::FORBIDDEN
    );
    let sent = test_support::send(
        &state,
        test_support::api_request(Method::GET, PATH, None, None),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn a_change_is_logged_with_who_made_it_and_what_it_is() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (id, cookie) = admin(&state).await;
    let (capture, _guard) = Capture::start();
    put(
        &state,
        &cookie,
        json!({ "auto_create": true, "domains": ["x.com"] }),
    )
    .await;
    let log = capture.text();
    assert!(log.contains("sign-in settings changed"), "{log}");
    assert!(log.contains(&format!("user_id={id}")), "{log}");
    assert!(log.contains("auto_create=true"), "{log}");
    assert!(log.contains("x.com"), "{log}");
    // The provider's secret is not on this screen and never in this line.
    assert!(!log.contains("secret"), "{log}");
}

#[tokio::test]
async fn the_next_sign_in_obeys_the_screen_and_the_new_person_shows_in_the_list() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, cookie) = admin(&state).await;
    let identity = claims("sub-1", "ana@x.com");
    let refused = admit(&state, &identity).await;
    assert!(refused.is_err());

    let on = json!({ "auto_create": true, "domains": ["x.com"] });
    put(&state, &cookie, on).await;
    let session = admit(&state, &identity).await.unwrap();
    assert_eq!(session.name(), "mijhar_session");
    let people = call(&state, Method::GET, "/api/v1/admin/users", &cookie, None)
        .await
        .unwrap();
    let joined: Vec<&Value> = people
        .body
        .as_array()
        .unwrap()
        .iter()
        .filter(|person| person["email"] == "ana@x.com")
        .collect();
    assert_eq!(joined.len(), 1);
    assert_eq!(joined[0]["joined_by_sign_in"], true);
    assert_eq!(joined[0]["role"], "viewer");
    assert_eq!(joined[0]["is_active"], true);
    let admins = people
        .body
        .as_array()
        .unwrap()
        .iter()
        .filter(|p| p["email"] == "admin@x.com");
    assert!(admins.into_iter().all(|p| p["joined_by_sign_in"] == false));

    // Off again, the next stranger is refused; the person made stays.
    put(
        &state,
        &cookie,
        json!({ "auto_create": false, "domains": ["x.com"] }),
    )
    .await;
    assert!(admit(&state, &claims("sub-2", "bo@x.com")).await.is_err());
    assert!(admit(&state, &identity).await.is_ok());
}

#[tokio::test]
async fn the_switch_on_with_the_list_gone_creates_nobody() {
    // The list was the environment's, and the variable was taken out after the
    // switch was turned on: the server must not read the empty list as "any".
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, _cookie) = admin(&state).await;
    settings::set_sign_in(
        &state.pool,
        &SignInSettings {
            domains: vec![],
            auto_create: true,
        },
    )
    .await
    .unwrap();
    let result = admit(&state, &claims("sub-1", "ana@anywhere.com")).await;
    assert!(result.is_err());
    let people = bi_store::repos::users::list(&state.pool).await.unwrap();
    assert_eq!(people.len(), 1);
}

#[tokio::test]
async fn the_environment_list_also_bounds_who_signs_in_at_all() {
    let (_dir, state) = test_support::state_with_sign_in(&["x.com"], true)
        .await
        .unwrap();
    test_support::fixtures::user(&state.pool, "out@evil.com", "", Role::Viewer)
        .await
        .unwrap();
    let result = admit(&state, &claims("sub-1", "out@evil.com")).await;
    assert!(result.is_err());
}

#[tokio::test]
async fn a_change_from_another_site_is_refused_and_changes_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_id, cookie) = admin(&state).await;
    let body = json!({ "auto_create": true, "domains": ["x.com"] });
    for origin in [None, Some("https://evil.example.com")] {
        let mut request = axum::http::Request::builder()
            .method(Method::PUT)
            .uri(PATH)
            .header(axum::http::header::COOKIE, &cookie)
            .header(axum::http::header::CONTENT_TYPE, "application/json");
        if let Some(origin) = origin {
            request = request.header(axum::http::header::ORIGIN, origin);
        }
        let request = request
            .body(axum::body::Body::from(body.to_string()))
            .unwrap();
        let sent = test_support::send(&state, request).await.unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{origin:?}");
    }
    assert_eq!(
        settings::sign_in(&state.pool).await.unwrap(),
        SignInSettings::default()
    );
}
