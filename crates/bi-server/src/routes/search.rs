//! `GET /search/index`: every name the signed-in user may find, for the search
//! box, which filters it in the browser. Folders, dashboards, cards and saved
//! questions show as they do in the workspace tree, and the tables of the
//! databases the user browses that are on. Names only: no SQL and no value.

mod tables;

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::models::{ChartType, Folder};
use bi_store::repos::search::{self, NamedCard, NamedDashboard, NamedQuestion};
use bi_store::repos::{folders, permissions};
use serde::Serialize;

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::FolderAccess;
use crate::rbac::content::ContentAccess;
use crate::routes::access;
use crate::state::AppState;

use self::tables::IndexDatabase;

/// Cards one answer holds; the rest are left out and `truncated` says so.
const MAX_CARDS: usize = 20_000;

#[derive(Debug, Serialize)]
pub struct Index {
    folders: Vec<IndexFolder>,
    dashboards: Vec<IndexDashboard>,
    cards: Vec<IndexCard>,
    /// The saved questions of the visible folders. Their cards are not listed
    /// again under `cards`.
    questions: Vec<IndexQuestion>,
    databases: Vec<IndexDatabase>,
    truncated: bool,
}

#[derive(Debug, Serialize)]
struct IndexFolder {
    id: i64,
    parent_id: Option<i64>,
    name: String,
}

#[derive(Debug, Serialize)]
struct IndexDashboard {
    id: i64,
    folder_id: i64,
    title: String,
}

#[derive(Debug, Serialize)]
struct IndexQuestion {
    id: i64,
    folder_id: i64,
    title: String,
    chart_type: ChartType,
}

impl From<NamedQuestion> for IndexQuestion {
    fn from(question: NamedQuestion) -> Self {
        Self {
            id: question.id,
            folder_id: question.folder_id,
            title: question.title,
            chart_type: question.chart_type,
        }
    }
}

#[derive(Debug, Serialize)]
struct IndexCard {
    id: i64,
    dashboard_id: i64,
    title: String,
    chart_type: ChartType,
}

impl From<&Folder> for IndexFolder {
    fn from(folder: &Folder) -> Self {
        Self {
            id: folder.id,
            parent_id: folder.parent_id,
            name: folder.name.clone(),
        }
    }
}

impl From<NamedDashboard> for IndexDashboard {
    fn from(dashboard: NamedDashboard) -> Self {
        Self {
            id: dashboard.id,
            folder_id: dashboard.folder_id,
            title: dashboard.title,
        }
    }
}

impl From<NamedCard> for IndexCard {
    fn from(card: NamedCard) -> Self {
        Self {
            id: card.id,
            dashboard_id: card.dashboard_id,
            title: card.title,
            chart_type: card.chart_type,
        }
    }
}

pub async fn index(
    browser: BrowserAccess,
    State(state): State<AppState>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let pool = &state.pool;
    let perms = permissions::for_user(pool, user.id).await?;
    let content = ContentAccess::load(pool, user.role, &perms).await?;
    let tree = folders::tree(pool).await?;
    let access = FolderAccess::new(user.role, &perms, &tree);
    let listed = access::listed_folders(&tree, &access);
    let seen: Vec<i64> = listed
        .iter()
        .map(|folder| folder.id)
        .filter(|&id| access.sees(id))
        .collect();
    let mut dashboards = search::dashboards_in(pool, &seen).await?;
    dashboards.retain(|d| content.dashboard(d.id));
    let ids: Vec<_> = dashboards.iter().map(|d| d.id).collect();
    // One more than fits, to tell a full answer from a cut one.
    let mut cards = search::cards_for_dashboards(pool, &seen, Some(&ids), MAX_CARDS + 1).await?;
    let truncated = cards.len() > MAX_CARDS;
    cards.truncate(MAX_CARDS);
    // At most `questions::MAX_SAVED` exist, so none is left out.
    let mut questions = search::questions_in(pool, &seen).await?;
    questions.retain(|q| content.question(q.id));
    let mut databases = access::discovery_databases(pool, user, &perms).await?;
    // Browsing needs the database on, for an admin too.
    databases.retain(|(database, _)| database.is_active);
    let response = Json(Index {
        folders: listed.into_iter().map(IndexFolder::from).collect(),
        dashboards: dashboards.into_iter().map(IndexDashboard::from).collect(),
        cards: cards.into_iter().map(IndexCard::from).collect(),
        questions: questions.into_iter().map(IndexQuestion::from).collect(),
        databases: tables::read_all(&state, &browser, databases).await?,
        truncated,
    })
    .into_response();
    browser.deliver(pool, response).await
}

#[cfg(test)]
mod database_tests;
#[cfg(test)]
mod limit_tests;
/// Needs `just test-db`.
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;
#[cfg(test)]
mod selection_tests;
#[cfg(test)]
mod tests;
