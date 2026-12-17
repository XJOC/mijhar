//! Offline preview accepts layout metadata only. No remote client or file
//! storage is involved, and apply uses the same transaction as a live preview.

use std::collections::HashMap;

use axum::Json;
use axum::extract::{State, rejection::JsonRejection};
use bi_store::repos::arrangement::snapshot::CARD_LIMIT;
use metabase_import::fetch::layouts::{BOARD_LIMIT, Board};
use serde::Deserialize;

use super::{
    AppError, AppState, Preview, PreviewAccess, Response, Review, SqlitePool, matching, require,
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Upload {
    dashboard_id: Option<i64>,
    dashboards: Vec<Board>,
}

pub(super) async fn preview(
    access: PreviewAccess,
    State(state): State<AppState>,
    body: Result<Json<Upload>, JsonRejection>,
) -> Result<Response, AppError> {
    let result = uploaded(&access, &state.pool, body).await?;
    access.deliver(&state.pool, result).await
}

async fn uploaded(
    access: &PreviewAccess,
    pool: &SqlitePool,
    body: Result<Json<Upload>, JsonRejection>,
) -> Result<Json<Preview>, AppError> {
    let Json(upload) = body.map_err(|_| AppError::InvalidInput)?;
    require(!upload.dashboards.is_empty())?;
    if upload.dashboards.len() > BOARD_LIMIT {
        return Ok(Json(Preview::Failed { error: "limit" }));
    }
    let mut index = HashMap::new();
    let mut names = Vec::new();
    let mut count = 0;
    for board in upload.dashboards {
        require(!board.archived && board.id > 0 && !board.name.trim().is_empty())?;
        count += board.dashcards.len() + board.tabs.len();
        if count > CARD_LIMIT {
            return Ok(Json(Preview::Failed { error: "limit" }));
        }
        names.push((board.id, board.name.clone()));
        require(index.insert(board.id, board).is_none())?;
    }
    let local = if let Some(id) = upload.dashboard_id {
        let board = access.read(pool, id).await?;
        vec![(id, board.title)]
    } else {
        access.list(pool).await?
    };
    if local.len() > BOARD_LIMIT {
        return Ok(Json(Preview::Failed { error: "limit" }));
    }
    let mut items = Vec::with_capacity(local.len());
    let mut size = 0;
    for (id, title, target) in matching::pair(local, &names) {
        let item = match target {
            Err(status) => Review::skipped(id, title, status),
            Ok(remote) => {
                let source = index.remove(&remote).ok_or(AppError::InvalidInput)?;
                matching::review(access.read(pool, id).await?, source)?
            }
        };
        size += item.size();
        if size > CARD_LIMIT {
            return Ok(Json(Preview::Failed { error: "limit" }));
        }
        items.push(item);
    }
    Ok(Json(Preview::List { items }))
}
