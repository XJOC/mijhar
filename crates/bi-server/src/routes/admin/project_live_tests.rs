//! A project connected from fields, on a real MySQL or MariaDB server. Needs
//! `just test-db`, which sets `MIJHAR_TEST_URL` and keeps the root password
//! `root` (the tests create their own user, whose password a URL could not
//! carry unescaped).

use std::str::FromStr;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use sqlx::mysql::MySqlConnectOptions;
use sqlx::{Connection, MySqlConnection};

use super::project_connection_tests::{URI, admin, body, send};
use crate::log_capture::Capture;
use crate::state::AppState;
use crate::test_support::{self, SECRET_KEY, fixtures};

const PW: &str = "Pw@/:#?%9-marker";
const WRONG: &str = "Wr0ng@/:-marker";

async fn server() -> MySqlConnectOptions {
    let url = std::env::var("MIJHAR_TEST_URL").unwrap();
    MySqlConnectOptions::from_str(&url).unwrap()
}

/// A user whose password holds the characters that break a URL.
async fn awkward_user(options: &MySqlConnectOptions) {
    let root = options.clone().username("root").password("root");
    let mut conn = MySqlConnection::connect_with(&root).await.unwrap();
    for sql in [
        // Idempotent: both tests call this at once, and the server is thrown away after the run.
        "CREATE USER IF NOT EXISTS 'awkward'@'%' IDENTIFIED BY 'Pw@/:#?%9-marker'",
        "GRANT SELECT ON mijhar_test.* TO 'awkward'@'%'",
    ] {
        sqlx::query(sql).execute(&mut conn).await.unwrap();
    }
}

fn live_body(options: &MySqlConnectOptions, password: Value) -> Value {
    let mut body = body("live", password);
    body["connection"]["host"] = json!(options.get_host());
    body["connection"]["port"] = json!(options.get_port());
    body["connection"]["user"] = json!("awkward");
    body["db_name"] = json!("mijhar_test");
    body["query_timeout_ms"] = json!(2000);
    body
}

/// A project on the live server through a user whose password is `PW`,
/// saved from the screen: its id and the `test` route's path.
async fn saved(state: &AppState, cookie: &str, options: &MySqlConnectOptions) -> (i64, String) {
    let created = send(
        state,
        cookie,
        Method::POST,
        URI,
        Some(live_body(options, json!(PW))),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let id = created.body["id"].as_i64().unwrap();
    (id, format!("{URI}/{id}"))
}

async fn passes(state: &AppState, cookie: &str, project: &str) -> bool {
    let sent = send(
        state,
        cookie,
        Method::POST,
        &format!("{project}/test"),
        None,
    )
    .await;
    match sent.body {
        body if body == json!({ "ok": true }) => true,
        body => {
            assert_eq!(body, json!({ "code": "source_unavailable" }));
            false
        }
    }
}

#[tokio::test]
async fn fields_connect_with_a_password_a_url_could_not_carry() {
    let options = server().await;
    awkward_user(&options).await;
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let (id, project) = saved(&state, &cookie, &options).await;
    assert!(passes(&state, &cookie, &project).await);

    // A card reads through the same path.
    let folder = fixtures::folder(&state.pool, id, "F", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let widget = fixtures::widget(&state.pool, dashboard.id, "w", 0).await;
    let run = format!("/api/v1/widgets/{}/run", widget.id);
    let sent = send(
        &state,
        &cookie,
        Method::POST,
        &run,
        Some(json!({ "filters": {} })),
    )
    .await;
    assert_eq!(sent.status, StatusCode::OK);
}

#[tokio::test]
async fn a_changed_password_alone_opens_a_new_pool_and_the_log_stays_clean() {
    let options = server().await;
    awkward_user(&options).await;
    let (_dir, state) = test_support::state_with_key(SECRET_KEY).await.unwrap();
    let cookie = admin(&state).await;
    let (capture, _guard) = Capture::start();
    let (_id, project) = saved(&state, &cookie, &options).await;
    assert!(passes(&state, &cookie, &project).await);

    // The pool that connected fine is dropped, or this would still pass.
    let put = |password: Value| {
        send(
            &state,
            &cookie,
            Method::PUT,
            &project,
            Some(live_body(&options, password)),
        )
    };
    assert_eq!(put(json!(WRONG)).await.status, StatusCode::OK);
    assert!(!passes(&state, &cookie, &project).await);
    assert_eq!(put(json!(PW)).await.status, StatusCode::OK);
    assert!(passes(&state, &cookie, &project).await);

    // Saving again without a password keeps the one that works.
    let kept = put(Value::Null).await;
    assert_eq!(kept.body["connection"]["has_password"], json!(true));
    assert!(passes(&state, &cookie, &project).await);

    let log = capture.text();
    assert!(
        log.contains("query finished"),
        "the capture caught the engine's log"
    );
    for secret in [PW, WRONG, SECRET_KEY, "Pw@/:#?%9", "Wr0ng@"] {
        assert!(!log.contains(secret), "found {secret} in the log");
    }
}
