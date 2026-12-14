use super::*;
use crate::test_support::{SECRET_KEY, api_request, send, state_with_key};

const GOOGLE: &str = "/api/v1/admin/sign-in/google";

fn client() -> Value {
    json!({"action":"connect","client_id":"demo-id","client_secret":"demo-secret"})
}

async fn change(state: &AppState, cookie: &str, body: Value) -> Sent {
    call(state, Method::PUT, GOOGLE, cookie, Some(body))
        .await
        .unwrap()
}

async fn methods(state: &AppState) -> Value {
    send(
        state,
        api_request(Method::GET, "/api/v1/auth/methods", None, None),
    )
    .await
    .unwrap()
    .body
}

async fn google_sign_in(state: &AppState) -> String {
    // The existing admission test seam starts after the provider verified the identity.
    let identity = claims("test-admin", "admin@x.com");
    let cookie = admit(state, &identity).await.unwrap();
    format!("{}={}", cookie.name(), cookie.value())
}

async fn local_admin(state: &AppState) -> String {
    let (id, cookie) = admin(state).await;
    let keep = crate::auth::stored_id(cookie.split_once('=').unwrap().1);
    let hash = state
        .hasher
        .hash("a synthetic passphrase".to_owned())
        .await
        .unwrap();
    bi_store::repos::users::set_password_hash(&state.pool, id, &hash, Some(&keep))
        .await
        .unwrap();
    cookie
}

async fn require_google(state: &AppState, google: &str, request: Value) {
    let result = change(state, google, request).await;
    if cfg!(feature = "dev-login") {
        assert_eq!(result.status, StatusCode::CONFLICT);
        assert_eq!(methods(state).await["password"], true);
        // A development build can open a database saved by the normal build.
        let mut saved = settings::google(&state.pool).await.unwrap().unwrap();
        assert!(!saved.only);
        saved.only = true;
        settings::set_google(&state.pool, Some(&saved))
            .await
            .unwrap();
        let dev = api_request(
            Method::GET,
            "/api/v1/auth/dev-login?email=admin%40x.com",
            None,
            None,
        );
        let denied = send(state, dev).await.unwrap();
        assert_eq!(denied.status, StatusCode::FORBIDDEN);
        assert!(denied.set_cookies.is_empty());
    } else {
        assert_eq!(result.status, StatusCode::NO_CONTENT);
    }
}

#[tokio::test]
async fn only_a_confirmed_google_login_can_close_password_and_the_decision_persists() {
    let (_dir, state) = state_with_key(SECRET_KEY).await.unwrap();
    let local = local_admin(&state).await;
    assert_eq!(methods(&state).await["oidc"], false);
    assert_eq!(
        change(&state, &local, client()).await.status,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        methods(&state).await,
        json!({"oidc":true,"password":true,"setup":false})
    );
    let require = json!({"action":"require_google"});
    assert_eq!(
        change(&state, &local, require.clone()).await.body["code"],
        "google_sign_in_required"
    );
    let google = google_sign_in(&state).await;
    assert_eq!(get(&state, &google).await.body["google_verified"], true);
    assert_eq!(get(&state, &local).await.body["google_verified"], false);
    assert_eq!(
        change(&state, &local, require.clone()).await.status,
        StatusCode::CONFLICT
    );
    require_google(&state, &google, require).await;
    let restarted = AppState::new(state.pool.clone(), (*state.config).clone());
    assert_eq!(
        methods(&restarted).await,
        json!({"oidc":true,"password":false,"setup":false})
    );
    assert_eq!(
        get(&restarted, &google).await.body["google_verified"],
        false
    );
    check_password_recovery(&restarted, &google).await;
}

async fn check_password_recovery(state: &AppState, google: &str) {
    let login = json!({"email":"admin@x.com","password":"a synthetic passphrase"});
    let req = api_request(
        Method::POST,
        "/api/v1/auth/password",
        None,
        Some(login.clone()),
    );
    assert_eq!(
        send(state, req).await.unwrap().status,
        StatusCode::NOT_FOUND
    );
    for body in [client(), json!({"action":"disconnect"})] {
        assert_eq!(
            change(state, google, body).await.status,
            StatusCode::CONFLICT
        );
    }
    assert_eq!(
        change(state, google, json!({"action":"allow_password"}))
            .await
            .status,
        StatusCode::NO_CONTENT
    );
    let req = api_request(Method::POST, "/api/v1/auth/password", None, Some(login));
    assert_eq!(send(state, req).await.unwrap().status, StatusCode::OK);
    assert_eq!(
        change(state, google, json!({"action":"disconnect"}))
            .await
            .status,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        methods(state).await,
        json!({"oidc":false,"password":true,"setup":false})
    );
    assert!(settings::google(&state.pool).await.unwrap().is_none());
}

#[tokio::test]
async fn the_confirmation_must_match_the_active_client_and_effective_domains() {
    let (_dir, state) = state_with_key(SECRET_KEY).await.unwrap();
    let local = local_admin(&state).await;
    change(&state, &local, client()).await;
    let first = google_sign_in(&state).await;
    assert_eq!(
        change(&state, &local, client()).await.status,
        StatusCode::NO_CONTENT
    );
    let require = json!({"action":"require_google"});
    assert_eq!(
        change(&state, &first, require.clone()).await.status,
        StatusCode::CONFLICT
    );
    let google = google_sign_in(&state).await;
    let other = json!({"auto_create":false,"domains":["other.org"]});
    let own = json!({"auto_create":false,"domains":["x.com"]});
    assert_eq!(
        put(&state, &local, other.clone()).await.status,
        StatusCode::OK
    );
    assert_eq!(
        change(&state, &google, require.clone()).await.status,
        StatusCode::CONFLICT
    );
    assert_eq!(put(&state, &local, own).await.status, StatusCode::OK);
    require_google(&state, &google, require).await;
    assert_eq!(
        put(&state, &google, other).await.status,
        StatusCode::CONFLICT
    );
    assert_eq!(get(&state, &google).await.body["domains"], json!(["x.com"]));
}

#[tokio::test]
async fn an_admin_without_a_local_password_cannot_remove_or_replace_their_only_login() {
    let (_dir, state) = state_with_key(SECRET_KEY).await.unwrap();
    let (_, local) = admin(&state).await;
    assert_eq!(
        change(&state, &local, client()).await.status,
        StatusCode::NO_CONTENT
    );
    let google = google_sign_in(&state).await;
    for body in [client(), json!({"action":"disconnect"})] {
        assert_eq!(
            change(&state, &google, body).await.status,
            StatusCode::CONFLICT
        );
    }
    assert_eq!(methods(&state).await["oidc"], true);
}

#[tokio::test]
async fn client_details_are_write_only_and_server_settings_cannot_be_replaced() {
    let (_dir, state) = state_with_key(SECRET_KEY).await.unwrap();
    let (_, local) = admin(&state).await;
    let (capture, _guard) = Capture::start();
    for bad in [
        json!({"action":"connect","client_id":"","client_secret":"demo-secret"}),
        json!({"action":"connect","client_id":"demo-id","client_secret":" "}),
        json!({"action":"connect","client_id":"demo-id","client_secret":"a".repeat(513)}),
        json!({"action":"require_google","google_verified":true}),
        json!({"action":"connect","client_id":"demo-id","client_secret":"demo-secret","issuer":"https://example.org"}),
    ] {
        assert_eq!(
            change(&state, &local, bad).await.status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    assert!(settings::google(&state.pool).await.unwrap().is_none());
    let response = change(&state, &local, client()).await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert_eq!(response.body, Value::Null);
    let displayed = get(&state, &local).await.body.to_string();
    for text in [displayed, capture.text()] {
        assert!(!text.contains("demo-id") && !text.contains("demo-secret"));
    }
    let (_dir, managed) = test_support::state_with_sign_in(&[], true).await.unwrap();
    let (_, admin) = admin(&managed).await;
    for body in [
        client(),
        json!({"action":"disconnect"}),
        json!({"action":"allow_password"}),
    ] {
        assert_eq!(
            change(&managed, &admin, body).await.status,
            StatusCode::CONFLICT
        );
    }
    assert!(settings::google(&managed.pool).await.unwrap().is_none());
}
