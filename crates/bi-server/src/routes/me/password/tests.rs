use std::convert::Infallible;

use axum::http::{Method, StatusCode};
use bi_store::models::{Role, User};
use bi_store::repos::{sessions, users};
use serde_json::{Value, json};

use crate::log_capture::Capture;
use crate::state::AppState;
use crate::test_support::{self, Sent, api_request, call, queued, send, signed_in};

const OLD: &str = "correct horse battery";
const NEW: &str = "another long password";
const URI: &str = "/api/v1/me/password";

async fn hashed(state: &AppState, password: &str) -> String {
    state.hasher.hash(password.to_owned()).await.unwrap()
}

/// A signed-in viewer whose password is `OLD`, with their cookie.
async fn owner(state: &AppState) -> (User, String) {
    let (user, cookie) = signed_in(&state.pool, "a@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let hash = hashed(state, OLD).await;
    let user = users::set_password_hash(&state.pool, user.id, &hash, Some(&session(&cookie)))
        .await
        .unwrap();
    (user, cookie)
}

fn session(cookie: &str) -> String {
    crate::auth::stored_id(cookie.strip_prefix("mijhar_session=").unwrap())
}

fn body(current: &str, password: &str) -> Value {
    json!({ "current": current, "password": password })
}

async fn change(state: &AppState, cookie: &str, current: &str, password: &str) -> Sent {
    let body = Some(body(current, password));
    call(state, Method::PUT, URI, cookie, body).await.unwrap()
}

async fn sign_in(state: &AppState, password: &str) -> Sent {
    let body = json!({ "email": "a@x.com", "password": password });
    let uri = "/api/v1/auth/password";
    send(state, api_request(Method::POST, uri, None, Some(body)))
        .await
        .unwrap()
}

async fn stored_hash(state: &AppState, id: i64) -> Option<String> {
    users::get(&state.pool, id).await.unwrap().password_hash
}

fn answer(sent: &Sent) -> (StatusCode, &str) {
    (sent.status, sent.body["code"].as_str().unwrap_or_default())
}

#[tokio::test]
async fn a_change_replaces_the_password_and_keeps_only_the_asking_session() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie) = owner(&state).await;
    assert_eq!(sign_in(&state, OLD).await.status, StatusCode::OK);
    let others = "SELECT COUNT(*) FROM sessions WHERE user_id = ?";
    let count = || sqlx::query_scalar::<_, i64>(others).bind(user.id);
    assert_eq!(count().fetch_one(&state.pool).await.unwrap(), 2);

    let sent = change(&state, &cookie, OLD, NEW).await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::NO_CONTENT, Value::Null)
    );
    assert_eq!(count().fetch_one(&state.pool).await.unwrap(), 1);
    let asking = session(&cookie);
    let kept = sessions::find_active(&state.pool, &asking).await.unwrap();
    assert!(kept.is_some());
    assert_eq!(sign_in(&state, OLD).await.status, StatusCode::UNAUTHORIZED);
    assert_eq!(sign_in(&state, NEW).await.status, StatusCode::OK);
}

#[tokio::test]
async fn it_takes_a_session_the_same_origin_and_a_password_to_change() {
    let (_dir, state) = test_support::state().await.unwrap();
    let request = api_request(Method::PUT, URI, None, Some(body(OLD, NEW)));
    let sent = send(&state, request).await.unwrap();
    assert_eq!(answer(&sent), (StatusCode::UNAUTHORIZED, "unauthenticated"));

    let (user, cookie) = signed_in(&state.pool, "a@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let sent = change(&state, &cookie, OLD, NEW).await;
    assert_eq!(answer(&sent), (StatusCode::CONFLICT, "conflict"));
    assert_eq!(stored_hash(&state, user.id).await, None);

    let mut request = api_request(Method::PUT, URI, Some(&cookie), Some(body(OLD, NEW)));
    request.headers_mut().remove(axum::http::header::ORIGIN);
    let sent = send(&state, request).await.unwrap();
    assert_eq!(answer(&sent), (StatusCode::FORBIDDEN, "forbidden"));
}

/// A wrong current password is not a `401`, which would end the session.
#[tokio::test]
async fn a_wrong_current_password_changes_nothing() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie) = owner(&state).await;
    for current in ["not the password", &"a".repeat(129)] {
        let sent = change(&state, &cookie, current, NEW).await;
        assert_eq!(
            answer(&sent),
            (StatusCode::UNPROCESSABLE_ENTITY, "wrong_password")
        );
    }
    assert_eq!(stored_hash(&state, user.id).await, user.password_hash);
}

/// Refused before a hash or an attempt is spent: six in a row never reach the
/// limit of five.
/// Every level and every library, the statements of the store included.
#[tokio::test]
async fn the_log_names_the_person_and_never_a_password_or_its_hash() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie) = owner(&state).await;
    let (log, _guard) = Capture::start();
    change(&state, &cookie, "a wrong password", NEW).await;
    let sent = change(&state, &cookie, OLD, NEW).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let log = log.text();
    let line = log
        .lines()
        .find(|l| l.contains("password changed by its owner"))
        .unwrap();
    assert!(line.contains(&format!("user_id={}", user.id)), "{line}");
    for secret in [OLD, NEW, "a wrong password", "$argon2"] {
        assert!(!log.contains(secret), "{secret} is in the log");
    }
}

#[tokio::test]
async fn a_new_password_of_a_bad_length_is_refused_before_anything_is_spent() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie) = owner(&state).await;
    let long = "a".repeat(129);
    for _ in 0..3 {
        for (password, expected) in [("short", "password_too_short"), (&*long, "invalid_input")] {
            let sent = change(&state, &cookie, "not the password", password).await;
            assert_eq!(answer(&sent), (StatusCode::UNPROCESSABLE_ENTITY, expected));
        }
    }
    assert_eq!(stored_hash(&state, user.id).await, user.password_hash);
}

#[tokio::test]
async fn both_doors_share_one_count_of_five_and_success_clears_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_user, cookie) = owner(&state).await;
    for _ in 0..4 {
        change(&state, &cookie, "not the password", NEW).await;
    }
    assert_eq!(
        change(&state, &cookie, OLD, NEW).await.status,
        StatusCode::NO_CONTENT
    );
    for _ in 0..3 {
        let sent = sign_in(&state, "not the password").await;
        assert_eq!(sent.status, StatusCode::UNAUTHORIZED);
    }
    for _ in 0..2 {
        let sent = change(&state, &cookie, "not the password", OLD).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    let sent = change(&state, &cookie, NEW, OLD).await;
    assert_eq!(
        answer(&sent),
        (StatusCode::TOO_MANY_REQUESTS, "too_many_attempts")
    );
    assert!(sent.retry_after.unwrap().parse::<u64>().unwrap() > 0);
    assert_eq!(
        sign_in(&state, NEW).await.status,
        StatusCode::TOO_MANY_REQUESTS
    );
}

/// The write itself, against what can happen while the request hashes.
#[tokio::test]
async fn the_write_refuses_what_changed_since_the_password_was_read() {
    use users::PasswordReplaced::{Done, SessionEnded, Stale};

    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie) = owner(&state).await;
    let (pool, id, session) = (&state.pool, user.id, session(&cookie));
    let verified = user.password_hash.unwrap();
    let write = async |verified: &str, session: &str| {
        users::replace_password_hash(pool, id, verified, "new hash", session)
            .await
            .unwrap()
    };

    let (_other, theirs) = signed_in(pool, "b@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    assert_eq!(
        write(&verified, &self::session(&theirs)).await,
        SessionEnded
    );
    assert_eq!(write(&verified, "no such session").await, SessionEnded);
    assert_eq!(write("the hash before a reset", &session).await, Stale);
    // Disabled with the session left behind, so the account itself is checked.
    let active = "UPDATE users SET is_active = ? WHERE id = ?";
    sqlx::query(active)
        .bind(false)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(write(&verified, &session).await, SessionEnded);
    sqlx::query(active)
        .bind(true)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(stored_hash(&state, id).await.as_deref(), Some(&*verified));
    assert_eq!(write(&verified, &session).await, Done);
}

/// A sign-in that proved the old password while a new one was being set gets no
/// session, whoever set it.
#[tokio::test]
async fn a_sign_in_overtaken_by_a_new_password_opens_no_session() {
    for (by_owner, left) in [(true, 1), (false, 0)] {
        let (_dir, state) = test_support::state().await.unwrap();
        let (user, cookie) = owner(&state).await;
        let waiting = sign_in(&state, OLD);
        tokio::pin!(waiting);
        // The password check ends at this lock.
        let lock = async || Ok::<_, Infallible>(state.confirmations.lock().await);
        queued(lock, waiting.as_mut()).await;
        if by_owner {
            let sent = change(&state, &cookie, OLD, NEW).await;
            assert_eq!(sent.status, StatusCode::NO_CONTENT);
        } else {
            let hash = hashed(&state, NEW).await;
            users::set_password_hash(&state.pool, user.id, &hash, None)
                .await
                .unwrap();
        }
        assert_eq!(
            answer(&waiting.await),
            (StatusCode::UNAUTHORIZED, "invalid_credentials")
        );
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM sessions")
            .fetch_one(&state.pool)
            .await
            .unwrap();
        assert_eq!(count, left, "only the session that asked stays");
    }
}
