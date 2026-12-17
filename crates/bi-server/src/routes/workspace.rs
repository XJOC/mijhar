//! `GET /workspace/tree`: the projects and what is in them, folder by folder,
//! and the databases the user uses. A project is a folder without a
//! parent. What is visible is decided in `rbac.rs`. Everything is read in a
//! fixed number of queries, however many folders and dashboards there are.

use std::collections::{HashMap, HashSet};

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::folder_tree::FolderTree;
use bi_store::models::{ChartType, Folder, User};
use bi_store::repos::tree::{self, OutlineCard, TreeDashboard as StoredDashboard};
use bi_store::repos::{favorites, folders, permissions};
use serde::Serialize;

use crate::auth::BrowserAccess;
use crate::dates::timestamp;
use crate::error::AppError;
use crate::rbac::FolderAccess;
use crate::rbac::content::ContentAccess;
use crate::routes::access;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct Tree {
    projects: Vec<TreeFolder>,
    databases: Vec<TreeDatabase>,
}

#[derive(Debug, Serialize)]
struct TreeFolder {
    id: i64,
    name: String,
    /// Named only, as the way to a granted folder: no dashboards, and no
    /// folders but those on the way.
    path_only: bool,
    /// The user makes and changes dashboards here.
    can_build: bool,
    /// Saved questions directly in the folder; none counted for a folder only
    /// named.
    question_count: i64,
    folders: Vec<TreeFolder>,
    dashboards: Vec<TreeDashboard>,
}

#[derive(Debug, Serialize)]
struct TreeDatabase {
    #[serde(skip_serializing_if = "Option::is_none")]
    field_scope: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    builder_only: Option<bool>,
    id: i64,
    name: String,
    kind: String,
    is_active: bool,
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
    question_counts: HashMap<i64, i64>,
}

impl Dashboards {
    async fn read(
        state: &AppState,
        user: &User,
        folder_ids: &[i64],
        content: &ContentAccess,
    ) -> Result<Self, AppError> {
        let pool = &state.pool;
        let mut by_folder: HashMap<i64, Vec<StoredDashboard>> = HashMap::new();
        let ids = tree::dashboard_ids_in(pool, folder_ids, |id| content.dashboard(id)).await?;
        for dashboard in tree::dashboards_for(pool, folder_ids, Some(&ids)).await? {
            by_folder
                .entry(dashboard.folder_id)
                .or_default()
                .push(dashboard);
        }
        Ok(Self {
            by_folder,
            outlines: tree::outlines_for(pool, folder_ids, Some(&ids)).await?,
            favorites: favorites::ids(pool, user.id).await?,
            question_counts: tree::question_counts_matching(pool, folder_ids, |id| {
                content.question(id)
            })
            .await?,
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
    browser: BrowserAccess,
    State(state): State<AppState>,
) -> Result<Response, AppError> {
    let user = &browser.user;
    let pool = &state.pool;
    let perms = permissions::for_user(pool, user.id).await?;
    let content = ContentAccess::load(pool, user.role, &perms).await?;
    let databases = access::discovery_databases(pool, user, &perms)
        .await?
        .into_iter()
        .map(|(database, selected)| {
            let protected = perms.field_sources.contains_key(&database.id);
            let builder_only = selected || !crate::rbac::writes_sql(user.role, &perms, database.id);
            TreeDatabase {
                field_scope: protected.then_some(if selected { "selected" } else { "all" }),
                builder_only: (protected || builder_only).then_some(builder_only),
                id: database.id,
                name: database.name,
                kind: database.kind,
                is_active: database.is_active,
            }
        })
        .collect();
    let folders = folders::tree(pool).await?;
    let access = FolderAccess::new(user.role, &perms, &folders);
    let seen: Vec<i64> = access::listed_folders(&folders, &access)
        .into_iter()
        .map(|folder| folder.id)
        .filter(|&id| access.sees(id))
        .collect();
    let mut walk = Walk {
        tree: &folders,
        access: &access,
        dashboards: Dashboards::read(&state, user, &seen, &content).await?,
    };
    let projects = folders
        .roots()
        .filter(|project| access.lists(project.id))
        .map(|project| walk.node(project))
        .collect();
    let response = Json(Tree {
        projects,
        databases,
    })
    .into_response();
    browser.deliver(pool, response).await
}

struct Walk<'a> {
    tree: &'a FolderTree,
    access: &'a FolderAccess,
    dashboards: Dashboards,
}

impl Walk<'_> {
    /// A folder and what the user sees in it. The store keeps the tree at
    /// most `MAX_DEPTH` deep, so this recursion is as deep at most.
    fn node(&mut self, folder: &Folder) -> TreeFolder {
        let (tree, access) = (self.tree, self.access);
        TreeFolder {
            id: folder.id,
            name: folder.name.clone(),
            path_only: access.path_only(folder.id),
            can_build: access.builds(folder.id),
            question_count: self
                .dashboards
                .question_counts
                .get(&folder.id)
                .copied()
                .unwrap_or(0),
            folders: tree
                .children(folder.id)
                .filter(|inner| access.lists(inner.id))
                .map(|inner| self.node(inner))
                .collect(),
            // A folder not seen has none read.
            dashboards: self.dashboards.of(folder.id),
        }
    }
}

#[cfg(test)]
mod nav_tests;

#[cfg(test)]
mod selection_tests;

#[cfg(test)]
mod upgrade_tests;

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::{Value, json};
    use sqlx::SqlitePool;

    use crate::test_support::{self, call, fixtures, signed_in};

    const URI: &str = "/api/v1/workspace/tree";

    /// Project "alpha" holds folder "A" (dashboard "Revenue"), which holds
    /// "A1", and folder "B"; project "beta" holds "C". The databases "sales"
    /// and "people", and "old", which is off.
    struct Seed {
        alpha: i64,
        a: i64,
        a1: i64,
        c: i64,
        revenue: i64,
        sales: i64,
        old: i64,
    }

    async fn seed(pool: &SqlitePool) -> Seed {
        let alpha = fixtures::folder(pool, "alpha", 0).await;
        let beta = fixtures::folder(pool, "beta", 1).await;
        let a = fixtures::subfolder(pool, alpha.id, "A", 0).await;
        let a1 = fixtures::subfolder(pool, a.id, "A1", 0).await;
        fixtures::subfolder(pool, alpha.id, "B", 1).await;
        let c = fixtures::subfolder(pool, beta.id, "C", 0).await;
        let revenue = fixtures::dashboard(pool, a.id, "Revenue").await;
        let sales = fixtures::project(pool, "sales", true).await;
        fixtures::project(pool, "people", true).await;
        let old = fixtures::project(pool, "old", false).await;
        Seed {
            alpha: alpha.id,
            a: a.id,
            a1: a1.id,
            c: c.id,
            revenue: revenue.id,
            sales: sales.id,
            old: old.id,
        }
    }

    /// Each folder as its name, with `~` for one that is only named, then what
    /// is in it: `alpha~[A[A1] *Revenue]`.
    fn shape(folders: &Value) -> String {
        let mut all = Vec::new();
        for folder in folders.as_array().unwrap() {
            let named = if folder["path_only"] == json!(true) {
                "~"
            } else {
                ""
            };
            let mut inside = Vec::new();
            let nested = shape(&folder["folders"]);
            if !nested.is_empty() {
                inside.push(nested);
            }
            for dashboard in folder["dashboards"].as_array().unwrap() {
                inside.push(format!("*{}", dashboard["title"].as_str().unwrap()));
            }
            let name = folder["name"].as_str().unwrap();
            if inside.is_empty() {
                all.push(format!("{name}{named}"));
            } else {
                all.push(format!("{name}{named}[{}]", inside.join(" ")));
            }
        }
        all.join(" ")
    }

    fn database_names(tree: &Value) -> Vec<String> {
        let databases = tree["databases"].as_array().unwrap();
        let name = |d: &Value| d["name"].as_str().unwrap().to_owned();
        databases.iter().map(name).collect()
    }

    #[tokio::test]
    async fn a_grant_on_a_folder_shows_it_and_the_way_to_it() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let seed = seed(&state.pool).await;
        fixtures::grant_folder(&state.pool, viewer.id, seed.a1).await;

        let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        // The dashboard of "A", above the grant, does not show.
        assert_eq!(shape(&sent.body["projects"]), "alpha~[A~[A1]]");
        assert_eq!(
            sent.body["projects"][0]["folders"][0],
            json!({ "id": seed.a, "name": "A", "path_only": true, "can_build": false, "question_count": 0, "dashboards": [], "folders": [
                { "id": seed.a1, "name": "A1", "path_only": false, "can_build": false, "question_count": 0, "folders": [], "dashboards": [] }
            ] })
        );
        assert_eq!(database_names(&sent.body), Vec::<String>::new());
    }

    #[tokio::test]
    async fn a_grant_on_a_project_shows_everything_in_it_and_nothing_else() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let seed = seed(&state.pool).await;
        fixtures::grant_folder(&state.pool, viewer.id, seed.alpha).await;
        fixtures::grant_database(&state.pool, viewer.id, seed.sales).await;
        // A database that is off is not one to browse, granted or not.
        fixtures::grant_database(&state.pool, viewer.id, seed.old).await;

        let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(shape(&sent.body["projects"]), "alpha[A[A1 *Revenue] B]");
        assert_eq!(
            sent.body["databases"],
            json!([{ "id": seed.sales, "name": "sales", "kind": "mysql", "is_active": true }])
        );
        let dashboard = &sent.body["projects"][0]["folders"][0]["dashboards"][0];
        assert_eq!(dashboard["id"], json!(seed.revenue));
    }

    #[tokio::test]
    async fn admin_sees_everything_including_databases_that_are_off() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        seed(&state.pool).await;
        let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(
            shape(&sent.body["projects"]),
            "alpha[A[A1 *Revenue] B] beta[C]"
        );
        assert_eq!(database_names(&sent.body), ["old", "people", "sales"]);
        assert_eq!(sent.body["databases"][0]["is_active"], json!(false));
    }

    #[tokio::test]
    async fn nothing_granted_is_an_empty_tree() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let seed = seed(&state.pool).await;
        assert!(seed.c > 0);
        let sent = call(&state, Method::GET, URI, &cookie, None).await.unwrap();
        assert_eq!(sent.body, json!({ "projects": [], "databases": [] }));
    }
}
