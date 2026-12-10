//! How the program talks to Metabase: where the credential goes, what an
//! answer may not do, and what no error message may say.

mod fake;

use std::error::Error;
use std::fs;
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::IntoResponse;
use metabase_import::fetch::{FetchError, Metabase, Secret, Summary, fetch};

type TestResult<T> = Result<T, Box<dyn Error>>;

const KEY: &str = "mb_key-sentinel-8842=";

/// Serves `app` and returns its address.
async fn serve(app: Router) -> TestResult<String> {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
    let url = format!("http://{}", listener.local_addr()?);
    tokio::spawn(async move { axum::serve(listener, app).await });
    Ok(url)
}

/// An empty Metabase whose user is, or is not, an admin.
async fn empty(admin: bool) -> TestResult<(tempfile::TempDir, fake::Server)> {
    let dir = tempfile::tempdir()?;
    let api = dir.path().join("api");
    fs::create_dir_all(api.join("user"))?;
    for list in ["card", "dashboard-list", "collection", "alert", "pulse"] {
        fs::write(api.join(list), "[]")?;
    }
    fs::write(api.join("database"), r#"{"data": []}"#)?;
    let user = format!(r#"{{"is_superuser": {admin}}}"#);
    fs::write(api.join("user/current"), user)?;
    let server = fake::serve(api, KEY).await?;
    Ok((dir, server))
}

async fn fetch_from(url: &str, secret: &str) -> Result<Summary, FetchError> {
    let out = tempfile::tempdir().map_err(FetchError::Write)?;
    let metabase = Metabase::new(url, Secret::new(secret.to_owned()))?;
    fetch(&metabase, out.path()).await
}

/// The message and every cause under it, as a log would print them.
fn all_of(error: &dyn Error) -> String {
    let mut text = format!("{error} {error:?}");
    let mut cause = error.source();
    while let Some(under) = cause {
        text.push_str(&format!(" {under} {under:?}"));
        cause = under.source();
    }
    text
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn an_api_key_and_a_session_go_in_their_own_headers() {
    let (_dir, server) = empty(true).await.unwrap();
    assert!(fetch_from(&server.url, KEY).await.unwrap().admin);
    {
        let seen = server.seen.lock().unwrap();
        assert!(!seen.paths.is_empty());
        assert_eq!(seen.api_keys.len(), seen.paths.len());
        assert!(seen.sessions.is_empty());
    }

    // A value that is not a key travels as a session, and is refused here.
    let refused = fetch_from(&server.url, "plain-session-1291").await;
    assert!(matches!(refused, Err(FetchError::Unauthorized)));
    assert_eq!(server.seen.lock().unwrap().sessions, ["plain-session-1291"]);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_user_who_is_not_an_admin_is_told_apart() {
    let (_dir, server) = empty(false).await.unwrap();
    assert!(!fetch_from(&server.url, KEY).await.unwrap().admin);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_redirect_is_refused_and_the_key_never_follows_it() {
    let stolen = Arc::new(Mutex::new(0));
    let hits = Arc::clone(&stolen);
    let elsewhere = serve(Router::new().fallback(move |_: HeaderMap| async move {
        *hits.lock().unwrap() += 1;
        StatusCode::OK
    }))
    .await
    .unwrap();
    let target = format!("{elsewhere}/api/user/current");
    let redirecting = serve(Router::new().fallback(move || async move {
        (StatusCode::FOUND, [(header::LOCATION, target)]).into_response()
    }))
    .await
    .unwrap();
    let error = fetch_from(&redirecting, KEY).await.unwrap_err();
    assert!(matches!(error, FetchError::Redirect), "{error}");
    assert_eq!(*stolen.lock().unwrap(), 0);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn no_error_names_the_key_the_address_or_the_answer() {
    let failing = serve(
        Router::new()
            .fallback(|| async { (StatusCode::INTERNAL_SERVER_ERROR, "body-sentinel-3318") }),
    )
    .await
    .unwrap();
    let garbled = serve(Router::new().fallback(|| async { "body-sentinel-3318" }))
        .await
        .unwrap();
    // Nothing listens on the last one.
    for address in [&failing, &garbled, "http://127.0.0.1:9/hidden-path-7"] {
        let error = fetch_from(address, KEY).await.unwrap_err();
        let said = all_of(&error);
        for secret in ["key-sentinel", "body-sentinel", "hidden-path-7"] {
            assert!(!said.contains(secret), "{secret} in {said}");
        }
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn an_answer_over_the_byte_cap_is_refused() {
    // One object over the cap, then a list over it.
    let huge = || " ".repeat(65 * 1024 * 1024);
    let object = serve(Router::new().fallback(move || async move { huge() }))
        .await
        .unwrap();
    let error = fetch_from(&object, KEY).await.unwrap_err();
    assert!(matches!(error, FetchError::TooLarge), "{error}");

    let list = serve(
        Router::new()
            .route(
                "/api/user/current",
                axum::routing::get(|| async { r#"{"is_superuser": true}"# }),
            )
            .fallback(move || async move { format!("[{}]", huge()) }),
    )
    .await
    .unwrap();
    let error = fetch_from(&list, KEY).await.unwrap_err();
    assert!(matches!(error, FetchError::TooLarge), "{error}");
}
