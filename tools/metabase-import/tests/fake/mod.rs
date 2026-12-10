//! An HTTP server that stands in for Metabase. It serves the same folder the
//! script tests read with `file://`, so both exporters see one Metabase.

use std::error::Error;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use axum::Router;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, Uri, header};
use axum::response::{IntoResponse, Response};

/// What the server saw: each requested path and the headers that signed it.
#[derive(Default)]
pub struct Seen {
    pub paths: Vec<String>,
    pub api_keys: Vec<String>,
    pub sessions: Vec<String>,
}

#[derive(Clone)]
struct Fake {
    api: PathBuf,
    secret: String,
    seen: Arc<Mutex<Seen>>,
}

pub struct Server {
    pub url: String,
    pub seen: Arc<Mutex<Seen>>,
}

/// Serves `api` (the folder `fake_metabase` makes) to whoever sends
/// `secret`, as an API key or as a session.
pub async fn serve(api: PathBuf, secret: &str) -> Result<Server, Box<dyn Error>> {
    let seen = Arc::new(Mutex::new(Seen::default()));
    let fake = Fake {
        api,
        secret: secret.to_owned(),
        seen: Arc::clone(&seen),
    };
    let app = Router::new().fallback(answer).with_state(fake);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
    let url = format!("http://{}", listener.local_addr()?);
    tokio::spawn(async move { axum::serve(listener, app).await });
    Ok(Server { url, seen })
}

async fn answer(State(fake): State<Fake>, headers: HeaderMap, uri: Uri) -> Response {
    let sent = |name: &str| headers.get(name).and_then(|v| v.to_str().ok());
    let signed = [sent("x-api-key"), sent("x-metabase-session")].contains(&Some(&fake.secret));
    let path = uri.path().trim_start_matches("/api/").to_owned();
    if let Ok(mut seen) = fake.seen.lock() {
        seen.paths.push(path.clone());
        seen.api_keys.extend(sent("x-api-key").map(str::to_owned));
        let session = sent("x-metabase-session");
        seen.sessions.extend(session.map(str::to_owned));
    }
    if !signed {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    // On disk `api/dashboard` is the folder of single dashboards, and
    // `api/table/<id>` stands for both table routes.
    let file = match path.strip_suffix("/query_metadata") {
        Some(table) => table.to_owned(),
        None if path == "dashboard" => "dashboard-list".to_owned(),
        None => path,
    };
    match fs::read(fake.api.join(file)) {
        Ok(body) => ([(header::CONTENT_TYPE, "application/json")], body).into_response(),
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}
