//! Preview reads only layout metadata. The second request carries no Metabase
//! credentials and commits every selected board in one local transaction.

mod access;
mod file;
mod manual;
mod matching;
mod partial;
#[cfg(test)]
mod tests;

use std::collections::HashSet;

use access::PreviewAccess;
use axum::extract::{DefaultBodyLimit, State, rejection::JsonRejection};
use axum::http::StatusCode;
use axum::response::Response;
use axum::routing::{post, put};
use axum::{Json, Router};
use bi_store::StoreError;
use bi_store::repos::arrangement::{
    self, Placement,
    snapshot::{self, CARD_LIMIT, Snapshot},
};
use futures_util::{StreamExt, stream};
use metabase_import::fetch::{
    FetchError,
    layouts::{BOARD_LIMIT, Board, Source},
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;

use crate::auth::{AdminUser, hex};
use crate::error::AppError;
use crate::routes::input::{JsonBody, require};
use crate::state::AppState;

pub(super) fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/metabase-layouts/file",
            post(file::preview).layer(DefaultBodyLimit::max(8 * 1024 * 1024)),
        )
        .route(
            "/metabase-layouts/preview",
            post(preview).layer(DefaultBodyLimit::max(8192)),
        )
        .route(
            "/metabase-layouts/manual",
            post(manual::preview).layer(DefaultBodyLimit::max(1024 * 1024)),
        )
        .route(
            "/metabase-layouts",
            put(apply).layer(DefaultBodyLimit::max(4 * 1024 * 1024)),
        )
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    url: String,
    api_key: String,
    dashboard_id: Option<i64>,
}

#[derive(Serialize)]
#[serde(untagged)]
enum Preview {
    List { items: Vec<Review> },
    Failed { error: &'static str },
}

#[derive(Serialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
enum Status {
    Ready,
    Unchanged,
    Missing,
    Ambiguous,
    Tabs,
    Cards,
    Collision,
    Unsupported,
    Unavailable,
    Empty,
}

#[derive(Serialize)]
struct Review {
    id: i64,
    title: String,
    status: Status,
    coverage: partial::Coverage,
    plan: Option<Plan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    manual: Option<manual::Choices>,
    labels: Vec<Label>,
    tab_names: Vec<(i64, String)>,
}

#[derive(Serialize)]
struct Label {
    id: i64,
    name: String,
    col: Option<i64>,
    row: Option<i64>,
    width: i64,
    height: i64,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Plan {
    id: i64,
    fingerprint: String,
    tabs: Vec<Tab>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Tab {
    tab_id: Option<i64>,
    widgets: Vec<Placement>,
}

impl Review {
    fn size(&self) -> usize {
        self.labels.len()
            + self.tab_names.len()
            + self.coverage.omitted()
            + self.manual.as_ref().map_or(0, manual::Choices::size)
    }

    fn skipped(id: i64, title: String, status: Status) -> Self {
        Self {
            id,
            title,
            status,
            coverage: partial::Coverage::default(),
            plan: None,
            manual: None,
            labels: vec![],
            tab_names: vec![],
        }
    }
}

fn fingerprint<T: Serialize + ?Sized>(board: &Snapshot, tabs: &T) -> Result<String, AppError> {
    let input =
        serde_json::to_vec(&(board, tabs)).map_err(|_| AppError::Internal("layout encoding"))?;
    Ok(hex::encode(&Sha256::digest(input)))
}

fn failed(error: FetchError) -> Preview {
    let error = match error {
        FetchError::Address | FetchError::Secret => "input",
        FetchError::Unauthorized | FetchError::Status { status: 403, .. } => "access",
        FetchError::TooLarge | FetchError::TooMany { .. } => "limit",
        _ => "connection",
    };
    Preview::Failed { error }
}

async fn preview(
    access: PreviewAccess,
    State(state): State<AppState>,
    // Do not log a deserialization rejection from a credential-bearing body.
    body: Result<Json<Request>, JsonRejection>,
) -> Result<Response, AppError> {
    let result = live(&access, &state.pool, body).await?;
    access.deliver(&state.pool, result).await
}

async fn live(
    access: &PreviewAccess,
    pool: &SqlitePool,
    body: Result<Json<Request>, JsonRejection>,
) -> Result<Json<Preview>, AppError> {
    let Json(request) = body.map_err(|_| AppError::InvalidInput)?;
    let source = match Source::new(&request.url, request.api_key) {
        Ok(source) => source,
        Err(err) => return Ok(Json(failed(err))),
    };
    if let Some(id) = request.dashboard_id {
        access.check(id)?;
        let Some(remote) = source.dashboard_id() else {
            return Ok(Json(Preview::Failed { error: "link" }));
        };
        let board = match source.read(remote).await {
            Ok(board) => board,
            Err(err) => return Ok(Json(failed(err))),
        };
        let snapshot = access.read(pool, id).await?;
        let review = matching::review(snapshot, board)?;
        return Ok(Json(Preview::List {
            items: vec![review],
        }));
    }
    let local = access.list(pool).await?;
    if local.len() > BOARD_LIMIT {
        return Ok(Json(Preview::Failed { error: "limit" }));
    }
    if local.is_empty() {
        return Ok(Json(Preview::List { items: vec![] }));
    }
    let remote = match source.list().await {
        Ok(list) => list,
        Err(err) => return Ok(Json(failed(err))),
    };
    all(access, pool, &source, local, remote).await.map(Json)
}

async fn read(pool: &SqlitePool, id: i64) -> Result<Snapshot, AppError> {
    let mut tx = pool.begin().await.map_err(StoreError::from)?;
    let board = snapshot::get(&mut tx, id).await?;
    tx.commit().await.map_err(StoreError::from)?;
    Ok(board)
}

async fn all(
    access: &PreviewAccess,
    pool: &SqlitePool,
    source: &Source,
    local: Vec<(i64, String)>,
    remote: Vec<(i64, String)>,
) -> Result<Preview, AppError> {
    let pairs = matching::pair(local, &remote);
    // Do not hold a database connection across a network request.
    let mut pending = stream::iter(pairs)
        .map(|(id, title, target)| async move {
            let remote = match target {
                Ok(remote) => remote,
                Err(reason) => return Ok(Review::skipped(id, title, reason)),
            };
            let board: Board = match source.read(remote).await {
                Ok(board) if board.name.trim() == title.trim() => board,
                _ => return Ok(Review::skipped(id, title, Status::Unavailable)),
            };
            matching::review(access.read(pool, id).await?, board)
        })
        .buffered(2);
    let mut items = Vec::new();
    let mut count = 0;
    while let Some(item) = pending.next().await {
        let item = item?;
        count += item.size();
        if count > CARD_LIMIT {
            return Ok(Preview::Failed { error: "limit" });
        }
        items.push(item);
    }
    Ok(Preview::List { items })
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Batch {
    boards: Vec<Plan>,
}

async fn apply(
    admin: AdminUser,
    State(state): State<AppState>,
    JsonBody(batch): JsonBody<Batch>,
) -> Result<StatusCode, AppError> {
    require((1..=BOARD_LIMIT).contains(&batch.boards.len()))?;
    let mut tx = snapshot::begin_batch(&state.pool).await?;
    let blocked = access::blocked(&mut tx, &admin).await?;
    let mut seen = HashSet::new();
    let mut count = 0;
    for plan in batch.boards {
        require(seen.insert(plan.id) && !plan.tabs.is_empty())?;
        if blocked.contains(&plan.id) {
            return Err(AppError::Conflict);
        }
        let board = snapshot::get(&mut tx, plan.id)
            .await
            .map_err(|err| match err {
                StoreError::NotFound => AppError::Conflict,
                other => other.into(),
            })?;
        if plan.fingerprint != fingerprint(&board, &plan.tabs)? {
            return Err(AppError::Conflict);
        }
        count += board.cards.len();
        require(count <= CARD_LIMIT)?;
        let mut tabs: HashSet<_> = board.cards.iter().map(|card| card.tab_id).collect();
        for tab in plan.tabs {
            require(tabs.remove(&tab.tab_id))?;
            arrangement::save_in(&mut tx, plan.id, tab.tab_id, &tab.widgets)
                .await
                .map_err(super::tabs::refused)?;
        }
        require(tabs.is_empty())?;
    }
    tx.commit().await.map_err(StoreError::from)?;
    Ok(StatusCode::NO_CONTENT)
}
