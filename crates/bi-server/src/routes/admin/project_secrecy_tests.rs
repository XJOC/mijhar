//! The project database password leaves no trace: not in a response, not in
//! the log, not in a file the server writes, not in a `Debug` dump. One
//! distinctive password goes through every route that touches a project.

use axum::http::Method;
use bi_store::repos::projects;
use serde_json::{Value, json};

use super::project_connection_tests::{URI, admin, body as plain_body, send};
use crate::log_capture::Capture;
use crate::state::AppState;
use crate::test_support::{self, SECRET_KEY, Sent, fixtures};

/// Holds the characters a URL would have to escape, and is unlike any word
/// the server writes by itself.
const PW: &str = "Zq9-marker@/:pw";

/// A project on a closed port that gives up quickly: the engine retries a
/// refused connection until the query timeout.
fn body(slug: &str, password: Value) -> Value {
    let mut body = plain_body(slug, password);
    body["query_timeout_ms"] = json!(300);
    body
}

/// Every kind of request that handles a project, answered or refused, with
/// the password in the request body wherever the route takes one. The project
/// points at a port nothing listens on, so `test` and `run` fail.
async fn exercise(state: &AppState, cookie: &str) -> Vec<Sent> {
    let mut sent = Vec::new();
    let created = send(
        state,
        cookie,
        Method::POST,
        URI,
        Some(body("secrecy", json!(PW))),
    )
    .await;
    let id = created.body["id"].as_i64().unwrap();
    sent.push(created);
    let uri = format!("{URI}/{id}");
    sent.push(
        send(
            state,
            cookie,
            Method::PUT,
            &uri,
            Some(body("secrecy", json!(PW))),
        )
        .await,
    );
    sent.push(
        send(
            state,
            cookie,
            Method::PUT,
            &uri,
            Some(body("secrecy", Value::Null)),
        )
        .await,
    );
    sent.push(send(state, cookie, Method::GET, URI, None).await);
    sent.push(send(state, cookie, Method::POST, &format!("{uri}/test"), None).await);

    let folder = fixtures::folder(&state.pool, id, "F", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let widget = fixtures::widget(&state.pool, dashboard.id, "w", 0).await;
    let run = format!("/api/v1/widgets/{}/run", widget.id);
    sent.push(
        send(
            state,
            cookie,
            Method::POST,
            &run,
            Some(json!({ "filters": {} })),
        )
        .await,
    );
    let preview = format!("/api/v1/projects/{id}/preview-sql");
    let request = json!({ "sql": "SELECT 1", "filters": [], "values": {} });
    sent.push(send(state, cookie, Method::POST, &preview, Some(request)).await);

    sent.extend(refused_with_password(state, cookie).await);
    sent
}

/// Requests that carried the password and were refused.
async fn refused_with_password(state: &AppState, cookie: &str) -> Vec<Sent> {
    let mut refused = Vec::new();
    let mut spaced = body("other", json!(PW));
    spaced["connection"]["host"] = json!("db host");
    refused.push(send(state, cookie, Method::POST, URI, Some(spaced)).await);
    let mut stray = body("other", json!(PW));
    stray["connection"]["secret"] = json!(PW);
    refused.push(send(state, cookie, Method::POST, URI, Some(stray)).await);
    refused.push(
        send(
            state,
            cookie,
            Method::PUT,
            &format!("{URI}/999"),
            Some(body("x", json!(PW))),
        )
        .await,
    );
    refused
}

fn has_key(value: &Value, name: &str) -> bool {
    match value {
        Value::Object(map) => map.iter().any(|(k, v)| k == name || has_key(v, name)),
        Value::Array(items) => items.iter().any(|v| has_key(v, name)),
        _ => false,
    }
}

/// The key of a second server, to make the stored password unreadable.
fn other_key() -> String {
    SECRET_KEY.replace('0', "f")
}

#[tokio::test]
async fn no_response_holds_the_password() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let all = exercise(&state, &cookie).await;

    assert!(all.len() >= 10);
    for sent in &all {
        let text = sent.body.to_string();
        assert!(!text.contains(PW), "{text}");
        assert!(!text.contains(SECRET_KEY), "{text}");
        assert!(!has_key(&sent.body, "password"), "{text}");
    }
    // The password was in the requests that worked, and these did fail where
    // the test means them to.
    assert_eq!(all[0].status.as_u16(), 201);
    assert_eq!(all[4].body, json!({ "code": "source_unavailable" }));
    assert_eq!(all[5].body, json!({ "code": "source_unavailable" }));
}

#[tokio::test]
async fn a_mismatched_key_answers_a_code_and_nothing_else() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let created = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("secrecy", json!(PW))),
    )
    .await;
    let uri = format!("{URI}/{}/test", created.body["id"]);

    let mut config = (*state.config).clone();
    config.secret_key = crate::secret::SecretKey::from_hex(&other_key());
    let wrong = AppState::new(state.pool.clone(), config);
    let sent = send(&wrong, &cookie, Method::POST, &uri, None).await;
    assert_eq!(sent.body, json!({ "code": "secret_key_mismatch" }));
}

#[tokio::test]
async fn the_log_holds_neither_the_password_nor_the_key_at_trace_level() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let (capture, _guard) = Capture::start();

    exercise(&state, &cookie).await;
    // The warning a key that no longer fits writes.
    let mut config = (*state.config).clone();
    config.secret_key = crate::secret::SecretKey::from_hex(&other_key());
    let wrong = AppState::new(state.pool.clone(), config);
    let uri = format!("{URI}/1/test");
    send(&wrong, &cookie, Method::POST, &uri, None).await;

    let log = capture.text();
    // A log that caught nothing would pass the checks below for no reason.
    assert!(log.contains("stored password cannot be opened"), "{log}");
    assert!(log.contains("project_id=1"), "{log}");
    for secret in [PW, SECRET_KEY, &other_key()] {
        assert!(!log.contains(secret), "found {secret} in the log");
    }
    // Every value of the password, as the request body or as a URL would write it.
    assert!(!log.contains("Zq9-marker"), "{log}");
}

#[tokio::test]
async fn no_file_the_server_writes_holds_the_password() {
    let (dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    exercise(&state, &cookie).await;

    let db = state.config.database_path.clone();
    let mut wal = db.clone().into_os_string();
    wal.push("-wal");
    let backup = dir.path().join("backup.db");
    crate::backup::write(&db, &backup).await.unwrap();

    // The slug is stored as text: proof that the files read are the ones with
    // the project in them. The database and its WAL hold it between them.
    let mut with_project = 0;
    for path in [db, std::path::PathBuf::from(wal), backup] {
        let bytes = std::fs::read(&path).unwrap();
        let held = |needle: &[u8]| bytes.windows(needle.len()).any(|window| window == needle);
        with_project += usize::from(held(b"secrecy"));
        assert!(!held(PW.as_bytes()), "{}", path.display());
        assert!(!held(b"Zq9-marker"), "{}", path.display());
        assert!(!held(SECRET_KEY.as_bytes()), "{}", path.display());
    }
    assert!(
        with_project >= 2,
        "the backup and the live files hold the project"
    );
}

#[tokio::test]
async fn debug_output_holds_neither_password_nor_key_nor_ciphertext() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let created = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("secrecy", json!(PW))),
    )
    .await;
    let project = projects::get(&state.pool, created.body["id"].as_i64().unwrap())
        .await
        .unwrap();
    let source = crate::query::project_source(&state, &project).unwrap();
    // The ciphertext as `Debug` of raw bytes would write it.
    let sealed = project
        .db_password_enc
        .as_ref()
        .unwrap()
        .as_bytes()
        .to_vec();
    let sealed_list = format!("{sealed:?}");

    let dumps = [
        format!("{project:?}"),
        format!("{source:?}"),
        format!("{:?}", state.config),
        format!("{:#?}", state.config),
    ];
    for dump in dumps {
        assert!(!dump.contains(PW), "{dump}");
        assert!(!dump.contains(SECRET_KEY), "{dump}");
        assert!(
            !dump.contains(&sealed_list[1..sealed_list.len().min(20)]),
            "{dump}"
        );
    }
    // The config does hold a key, so the dump above is a real test.
    assert!(state.config.secret_key.is_some());
}

#[tokio::test]
async fn one_password_saved_twice_is_stored_as_two_different_values() {
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let first = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("one", json!(PW))),
    )
    .await;
    let second = send(
        &state,
        &cookie,
        Method::POST,
        URI,
        Some(body("two", json!(PW))),
    )
    .await;
    let stored = |sent: &Sent| {
        let id = sent.body["id"].as_i64().unwrap();
        let pool = state.pool.clone();
        async move {
            projects::get(&pool, id)
                .await
                .unwrap()
                .db_password_enc
                .unwrap()
        }
    };
    let (a, b) = (stored(&first).await, stored(&second).await);
    assert_ne!(a.as_bytes(), b.as_bytes());
    assert_eq!(
        state.config.secret_key.as_ref().unwrap().open(&a).unwrap(),
        PW
    );
    assert_eq!(
        state.config.secret_key.as_ref().unwrap().open(&b).unwrap(),
        PW
    );

    let other = crate::secret::SecretKey::from_hex(&other_key()).unwrap();
    assert!(other.open(&a).is_err());
}
