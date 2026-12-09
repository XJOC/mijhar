//! `GET /workspace/tree`: the projects, folders and dashboards the user may
//! see, in display order. What is visible is decided in `rbac.rs`. The data
//! for all of them is read in a fixed number of queries, not one per folder
//! or dashboard.

use std::collections::{HashMap, HashSet};

use axum::Json;
use axum::extract::State;
use bi_store::models::{ChartType, Folder, Project, User, UserPermissions};
use bi_store::repos::tree::{self, OutlineCard, TreeDashboard as StoredDashboard};
use bi_store::repos::{favorites, folders, permissions, projects};
use serde::Serialize;

use crate::auth::CurrentUser;
use crate::dates::timestamp;
use crate::error::AppError;
use crate::rbac;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct Tree {
    projects: Vec<TreeProject>,
}

#[derive(Debug, Serialize)]
struct TreeProject {
    id: i64,
    name: String,
    slug: String,
    can_browse_tables: bool,
    folders: Vec<TreeFolder>,
}

#[derive(Debug, Serialize)]
struct TreeFolder {
    id: i64,
    name: String,
    dashboards: Vec<TreeDashboard>,
}

#[derive(Debug, Serialize)]
struct TreeDashboard {
    id: i64,
    title: String,
    card_count: i64,
    updated_at: String,
    favorite: bool,
    /// `[width, height, chart_type]` for each of the first cards.
    outline: Vec<(i64, i64, ChartType)>,
}

/// What the tree shows of the dashboards, read once for every folder.
struct Dashboards {
    by_folder: HashMap<i64, Vec<StoredDashboard>>,
    outlines: HashMap<i64, Vec<OutlineCard>>,
    favorites: HashSet<i64>,
}

impl Dashboards {
    async fn read(state: &AppState, user: &User, folder_ids: &[i64]) -> Result<Self, AppError> {
        let pool = &state.pool;
        let mut by_folder: HashMap<i64, Vec<StoredDashboard>> = HashMap::new();
        for dashboard in tree::dashboards_in(pool, folder_ids).await? {
            by_folder
                .entry(dashboard.folder_id)
                .or_default()
                .push(dashboard);
        }
        Ok(Self {
            by_folder,
            outlines: tree::outlines_in(pool, folder_ids).await?,
            favorites: favorites::ids(pool, user.id).await?,
        })
    }

    fn of(&mut self, folder_id: i64) -> Vec<TreeDashboard> {
        let stored = self.by_folder.remove(&folder_id).unwrap_or_default();
        stored
            .into_iter()
            .map(|dashboard| TreeDashboard {
                favorite: self.favorites.contains(&dashboard.id),
                outline: self
                    .outlines
                    .remove(&dashboard.id)
                    .unwrap_or_default()
                    .into_iter()
                    .map(|card| (card.width, card.height, card.chart_type))
                    .collect(),
                id: dashboard.id,
                title: dashboard.title,
                card_count: dashboard.card_count,
                updated_at: timestamp(dashboard.updated_at),
            })
            .collect()
    }
}

pub async fn tree(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
) -> Result<Json<Tree>, AppError> {
    let pool = &state.pool;
    let perms = permissions::for_user(pool, user.id).await?;
    let shown: Vec<Project> = projects::list(pool)
        .await?
        .into_iter()
        .filter(|project| rbac::can_see_project(user.role, &perms, project))
        .collect();
    let mut by_project = visible_folders(&user, &perms, &shown, folders::list_all(pool).await?);
    let folder_ids: Vec<i64> = by_project.values().flatten().map(|f| f.id).collect();
    let mut dashboards = Dashboards::read(&state, &user, &folder_ids).await?;

    let nodes = shown
        .into_iter()
        .map(|project| TreeProject {
            can_browse_tables: rbac::can_browse_tables(user.role, &perms, project.id),
            folders: by_project
                .remove(&project.id)
                .unwrap_or_default()
                .into_iter()
                .map(|folder| TreeFolder {
                    dashboards: dashboards.of(folder.id),
                    id: folder.id,
                    name: folder.name,
                })
                .collect(),
            id: project.id,
            name: project.name,
            slug: project.slug,
        })
        .collect();
    Ok(Json(Tree { projects: nodes }))
}

/// The folders the user may see, by project. `all` is in display order, and
/// grouping keeps that order.
fn visible_folders(
    user: &User,
    perms: &UserPermissions,
    shown: &[Project],
    all: Vec<Folder>,
) -> HashMap<i64, Vec<Folder>> {
    let shown: HashSet<i64> = shown.iter().map(|project| project.id).collect();
    let mut by_project: HashMap<i64, Vec<Folder>> = HashMap::new();
    for folder in all {
        if shown.contains(&folder.project_id) && rbac::can_see_folder(user.role, perms, &folder) {
            by_project
                .entry(folder.project_id)
                .or_default()
                .push(folder);
        }
    }
    by_project
}

#[cfg(test)]
mod nav_tests;

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::{ProjectPermission, Role};
    use bi_store::repos::permissions;
    use serde_json::{Value, json};
    use sqlx::SqlitePool;

    use crate::test_support::{self, call, fixtures, signed_in};

    const URI: &str = "/api/v1/workspace/tree";

    async fn grant(pool: &SqlitePool, user_id: i64, project_id: i64, all_folders: bool) {
        let perm = ProjectPermission {
            user_id,
            project_id,
            all_folders,
            can_browse_tables: false,
        };
        permissions::grant_project(pool, &perm).await.unwrap();
    }

    /// Two projects: "alpha" with folders A (dashboard "Revenue") and B, and
    /// "beta" with folder C. Returns their ids as (alpha, beta, a, b, c, revenue).
    async fn seed(pool: &SqlitePool) -> (i64, i64, i64, i64, i64, i64) {
        let alpha = fixtures::project(pool, "alpha", true).await;
        let beta = fixtures::project(pool, "beta", true).await;
        let a = fixtures::folder(pool, alpha.id, "A", 0).await;
        let b = fixtures::folder(pool, alpha.id, "B", 1).await;
        let c = fixtures::folder(pool, beta.id, "C", 0).await;
        let revenue = fixtures::dashboard(pool, a.id, "Revenue").await;
        (alpha.id, beta.id, a.id, b.id, c.id, revenue.id)
    }

    fn folder_names(tree: &Value) -> Vec<Vec<String>> {
        tree["projects"]
            .as_array()
            .unwrap()
            .iter()
            .map(|p| {
                let folders = p["folders"].as_array().unwrap();
                folders
                    .iter()
                    .map(|f| f["name"].as_str().unwrap().to_owned())
                    .collect()
            })
            .collect()
    }

    #[tokio::test]
    async fn viewer_sees_only_granted_projects_and_folders() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (alpha, _beta, a, _b, _c, revenue) = seed(&state.pool).await;
        grant(&state.pool, viewer.id, alpha, false).await;
        permissions::grant_folder(&state.pool, viewer.id, a)
            .await
            .unwrap();

        let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        let dashboards = sent.body["projects"][0]["folders"][0]["dashboards"].clone();
        assert_eq!(
            sent.body,
            json!({ "projects": [ {
                "id": alpha, "name": "alpha", "slug": "alpha", "can_browse_tables": false,
                "folders": [ { "id": a, "name": "A", "dashboards": dashboards } ]
            } ] })
        );
        assert_eq!(dashboards.as_array().unwrap().len(), 1);
        assert_eq!(dashboards[0]["id"], json!(revenue));
        assert_eq!(dashboards[0]["title"], json!("Revenue"));
    }

    #[tokio::test]
    async fn all_folders_sees_every_folder_of_the_project() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (alpha, ..) = seed(&state.pool).await;
        grant(&state.pool, viewer.id, alpha, true).await;
        let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(folder_names(&sent.body), [vec!["A", "B"]]);
    }

    #[tokio::test]
    async fn admin_sees_everything_including_inactive_projects() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        seed(&state.pool).await;
        let off = fixtures::project(&state.pool, "gamma", false).await;
        let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(
            folder_names(&sent.body),
            [vec!["A", "B"], vec!["C"], vec![]]
        );
        let projects = sent.body["projects"].as_array().unwrap();
        assert_eq!(projects[2]["id"], json!(off.id));
        assert!(
            projects
                .iter()
                .all(|p| p["can_browse_tables"] == json!(true))
        );
    }

    #[tokio::test]
    async fn inactive_project_is_hidden_from_viewers() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let off = fixtures::project(&state.pool, "gamma", false).await;
        fixtures::folder(&state.pool, off.id, "G", 0).await;
        grant(&state.pool, viewer.id, off.id, true).await;
        let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(sent.body, json!({ "projects": [] }));
    }
}
