//! `/admin/projects` with a connection entered on the screen: the rules the
//! plan sets for `connection`, `password` and `SECRET_KEY`.

use axum::http::{Method, StatusCode};
use bi_engine::source::{Connection, Password};
use bi_store::models::{Project, Role};
use bi_store::repos::projects;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, SECRET_KEY, Sent, call, signed_in};

pub(super) const URI: &str = "/api/v1/admin/projects";

/// A project whose connection comes from the screen.
pub(super) fn body(slug: &str, password: Value) -> Value {
    json!({
        "name": "Sales", "slug": slug, "kind": "mysql", "env_url_key": null,
        "connection": { "host": "127.0.0.1", "port": 1, "user": "reader", "password": password },
        "db_name": "sales", "max_connections": 3, "max_rows": 5000,
        "max_bytes": 8_388_608, "query_timeout_ms": 10_000, "is_active": true
    })
}

pub(super) async fn admin(state: &AppState) -> String {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    cookie
}

pub(super) async fn send(
    state: &AppState,
    cookie: &str,
    method: Method,
    uri: &str,
    body: Option<Value>,
) -> Sent {
    call(state, method, uri, cookie, body).await.unwrap()
}

async fn saved(state: &AppState, id: i64) -> Project {
    projects::get(&state.pool, id).await.unwrap()
}

fn error(sent: &Sent, status: StatusCode, code: &str) {
    assert_eq!(sent.status, status, "{code}");
    assert_eq!(sent.body, json!({ "code": code }));
}

#[tokio::test]
async fn a_connection_from_fields_is_saved_and_listed_without_its_password() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;

    let sent = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("sales", json!("pw"))),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CREATED);
    let expected_connection =
        json!({ "host": "127.0.0.1", "port": 1, "user": "reader", "has_password": true });
    assert_eq!(sent.body["connection"], expected_connection);
    assert_eq!(sent.body["env_url_key"], Value::Null);

    let list = send(&state, &cookie, Method::GET, URI, None).await;
    assert_eq!(list.body[0]["connection"], expected_connection);

    // The stored value is the sealed one, never the text.
    let stored = saved(&state, sent.body["id"].as_i64().unwrap()).await;
    assert_ne!(stored.db_password_enc.unwrap().as_bytes(), b"pw");

    let no_password = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("hr", Value::Null)),
    )
    .await;
    assert_eq!(no_password.status, StatusCode::CREATED);
    assert_eq!(no_password.body["connection"]["has_password"], json!(false));
}

#[tokio::test]
async fn a_project_connects_one_way_only() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let mut cases = Vec::new();

    let mut both = body("sales", json!("pw"));
    both["env_url_key"] = json!("SALES_URL");
    cases.push(("both", both));
    let mut neither = body("sales", json!("pw"));
    neither["connection"] = Value::Null;
    cases.push(("neither", neither));
    let mut postgres = body("sales", json!("pw"));
    postgres["kind"] = json!("postgres");
    cases.push(("postgres with fields", postgres));
    let mut no_connection_key = body("sales", json!("pw"));
    no_connection_key
        .as_object_mut()
        .unwrap()
        .remove("connection");
    cases.push(("connection missing", no_connection_key));
    let mut no_env_key = body("sales", json!("pw"));
    no_env_key.as_object_mut().unwrap().remove("env_url_key");
    cases.push(("env_url_key missing", no_env_key));
    let mut no_password_key = body("sales", json!("pw"));
    no_password_key["connection"]
        .as_object_mut()
        .unwrap()
        .remove("password");
    cases.push(("password missing", no_password_key));
    let mut stray = body("sales", json!("pw"));
    stray["connection"]["ssl"] = json!(true);
    cases.push(("unknown connection field", stray));

    for (label, case) in cases {
        let sent = send(&state, &cookie, Method::POST, URI, Some(case)).await;
        error(&sent, StatusCode::UNPROCESSABLE_ENTITY, "invalid_input");
        assert!(
            projects::list(&state.pool).await.unwrap().is_empty(),
            "{label}"
        );
    }
}

#[tokio::test]
async fn the_connection_fields_keep_to_their_limits() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let long = |n: usize| json!("x".repeat(n));
    let cases = [
        ("host", json!("")),
        ("host", json!("db host")),
        ("host", long(256)),
        ("port", json!(0)),
        ("port", json!(65536)),
        ("port", json!("3306")),
        ("user", json!("  ")),
        ("user", long(81)),
        ("password", json!("")),
        ("password", long(257)),
        ("password", json!(5)),
    ];
    for (field, value) in cases {
        let mut case = body("sales", json!("pw"));
        case["connection"][field] = value.clone();
        let sent = send(&state, &cookie, Method::POST, URI, Some(case)).await;
        error(&sent, StatusCode::UNPROCESSABLE_ENTITY, "invalid_input");
        assert!(
            projects::list(&state.pool).await.unwrap().is_empty(),
            "{field} {value}"
        );
    }
    for (field, value) in [
        ("host", long(255)),
        ("port", json!(65535)),
        ("user", long(80)),
        ("password", long(256)),
    ] {
        let mut case = body(&format!("ok-{field}"), json!("pw"));
        case["connection"][field] = value;
        let sent = send(&state, &cookie, Method::POST, URI, Some(case)).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{field}");
    }
}

#[tokio::test]
async fn without_a_key_a_new_password_is_refused_before_anything_is_written() {
    let (_dir, state) = test_support::state().await.unwrap();
    let cookie = admin(&state).await;

    let sent = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("sales", json!("pw"))),
    )
    .await;
    error(&sent, StatusCode::SERVICE_UNAVAILABLE, "secret_key_missing");
    assert!(projects::list(&state.pool).await.unwrap().is_empty());

    // Saving without a new password encrypts nothing, so it works; so does
    // a project that reads its URL from the environment.
    let sent = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("sales", Value::Null)),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CREATED);
    let id = sent.body["id"].as_i64().unwrap();
    let mut env = body("env", Value::Null);
    env["connection"] = Value::Null;
    env["env_url_key"] = json!("ENV_URL");
    let sent = send(&state, &cookie, Method::POST, URI, Some(env)).await;
    assert_eq!(sent.status, StatusCode::CREATED);

    let uri = format!("{URI}/{id}");
    let before = saved(&state, id).await;
    let sent = send(
        &state,
        &cookie,
        Method::PUT,
        &uri,
        Some(body("sales", json!("pw"))),
    )
    .await;
    error(&sent, StatusCode::SERVICE_UNAVAILABLE, "secret_key_missing");
    assert_eq!(saved(&state, id).await, before);
}

#[tokio::test]
async fn a_null_password_keeps_the_stored_one_and_the_other_method_drops_it() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let sent = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("sales", json!("pw"))),
    )
    .await;
    let id = sent.body["id"].as_i64().unwrap();
    let uri = format!("{URI}/{id}");
    let first = saved(&state, id).await.db_password_enc;

    // Same address, other name, database and limits: the password stays.
    let mut renamed = body("sales", Value::Null);
    renamed["name"] = json!("Sales 2");
    renamed["db_name"] = json!("sales2");
    renamed["max_rows"] = json!(10);
    let sent = send(&state, &cookie, Method::PUT, &uri, Some(renamed)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["connection"]["has_password"], json!(true));
    assert_eq!(saved(&state, id).await.db_password_enc, first);

    let sent = send(
        &state,
        &cookie,
        Method::PUT,
        &uri,
        Some(body("sales", json!("pw"))),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
    let second = saved(&state, id).await.db_password_enc;
    assert_ne!(second, first, "a new seal even for the same text");

    let mut env = body("sales", Value::Null);
    env["connection"] = Value::Null;
    env["env_url_key"] = json!("SALES_URL");
    let sent = send(&state, &cookie, Method::PUT, &uri, Some(env)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["connection"], Value::Null);
    let row = saved(&state, id).await;
    assert_eq!((row.db_host, row.db_password_enc), (None, None));
}

/// A project saved with the password "pw" at 127.0.0.1:1 as reader.
async fn project_with_password(state: &AppState, cookie: &str) -> (String, Project) {
    let sent = send(
        state,
        cookie,
        Method::POST,
        URI,
        Some(body("sales", json!("pw"))),
    )
    .await;
    let id = sent.body["id"].as_i64().unwrap();
    (format!("{URI}/{id}"), saved(state, id).await)
}

#[tokio::test]
async fn a_new_address_without_a_new_password_is_refused_and_changes_nothing() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let (uri, before) = project_with_password(&state, &cookie).await;

    for (field, value) in [
        ("host", json!("db.example.com")),
        ("port", json!(2)),
        ("user", json!("other")),
    ] {
        let mut changed = body("sales", Value::Null);
        changed["connection"][field] = value;
        let sent = send(&state, &cookie, Method::PUT, &uri, Some(changed)).await;
        error(&sent, StatusCode::UNPROCESSABLE_ENTITY, "invalid_input");
        assert_eq!(saved(&state, before.id).await, before, "{field}");
    }
}

#[tokio::test]
async fn a_new_address_with_a_new_password_is_saved() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let (uri, before) = project_with_password(&state, &cookie).await;

    let mut changed = body("sales", json!("new-pw"));
    changed["connection"]["host"] = json!("db.example.com");
    let sent = send(&state, &cookie, Method::PUT, &uri, Some(changed)).await;
    assert_eq!(sent.status, StatusCode::OK);
    let after = saved(&state, before.id).await;
    assert_eq!(after.db_host.as_deref(), Some("db.example.com"));
    assert_ne!(after.db_password_enc, before.db_password_enc);
}

#[tokio::test]
async fn a_new_address_is_free_when_no_password_is_stored() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let sent = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("sales", Value::Null)),
    )
    .await;
    let uri = format!("{URI}/{}", sent.body["id"]);

    let mut changed = body("sales", Value::Null);
    changed["connection"]["host"] = json!("db.example.com");
    let sent = send(&state, &cookie, Method::PUT, &uri, Some(changed)).await;
    assert_eq!(sent.status, StatusCode::OK);
}

#[tokio::test]
async fn a_stored_password_is_opened_in_one_place_with_the_current_key() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let sent = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("sales", json!("pw"))),
    )
    .await;
    let id = sent.body["id"].as_i64().unwrap();
    let project = saved(&state, id).await;

    let source = crate::query::project_source(&state, &project).unwrap();
    assert_eq!(
        source.connection,
        Connection::Fields {
            host: "127.0.0.1".to_owned(),
            port: 1,
            user: "reader".to_owned(),
            password: Some(Password::new("pw".to_owned())),
        }
    );

    let test_uri = format!("{URI}/{id}/test");
    let other_key = SECRET_KEY.replace('0', "f");
    let mut config = (*state.config).clone();
    config.secret_key = crate::secret::SecretKey::from_hex(&other_key);
    let wrong = AppState::new(state.pool.clone(), config);
    let sent = send(&wrong, &cookie, Method::POST, &test_uri, None).await;
    error(
        &sent,
        StatusCode::SERVICE_UNAVAILABLE,
        "secret_key_mismatch",
    );

    let mut config = (*state.config).clone();
    config.secret_key = None;
    let none = AppState::new(state.pool.clone(), config);
    let sent = send(&none, &cookie, Method::POST, &test_uri, None).await;
    error(&sent, StatusCode::SERVICE_UNAVAILABLE, "secret_key_missing");

    // No password entered yet: nothing to open, and the engine says so.
    let sent = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("hr", Value::Null)),
    )
    .await;
    let test_uri = format!("{URI}/{}/test", sent.body["id"]);
    let sent = send(&none, &cookie, Method::POST, &test_uri, None).await;
    error(
        &sent,
        StatusCode::SERVICE_UNAVAILABLE,
        "source_not_configured",
    );
}

#[tokio::test]
async fn postgres_connects_through_its_url_variable_only() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;

    let mut fields = body("pg", json!("pw"));
    fields["kind"] = json!("postgres");
    let sent = send(&state, &cookie, Method::POST, URI, Some(fields)).await;
    error(&sent, StatusCode::UNPROCESSABLE_ENTITY, "invalid_input");

    let mut env = body("pg", Value::Null);
    env["kind"] = json!("postgres");
    env["connection"] = Value::Null;
    env["env_url_key"] = json!("PG_URL");
    let sent = send(&state, &cookie, Method::POST, URI, Some(env)).await;
    assert_eq!(sent.status, StatusCode::CREATED);
}
