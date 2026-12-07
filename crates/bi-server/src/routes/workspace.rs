//! `GET /workspace/tree`: the projects, folders and dashboards the user may
//! see, in display order. What is visible is decided in `rbac.rs`.

use axum::Json;
use axum::extract::State;
use bi_store::models::{DashboardSummary, Project, User, UserPermissions};
use bi_store::repos::{dashboards, folders, permissions, projects};
use serde::Serialize;
use sqlx::SqlitePool;

use crate::auth::CurrentUser;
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
}

impl From<DashboardSummary> for TreeDashboard {
    fn from(summary: DashboardSummary) -> Self {
        Self {
            id: summary.id,
            title: summary.title,
        }
    }
}

pub async fn tree(
    CurrentUser(user): CurrentUser,
    State(state): State<AppState>,
) -> Result<Json<Tree>, AppError> {
    let perms = permissions::for_user(&state.pool, user.id).await?;
    let mut nodes = Vec::new();
    for project in projects::list(&state.pool).await? {
        if rbac::can_see_project(user.role, &perms, &project) {
            nodes.push(project_node(&state.pool, &user, &perms, project).await?);
        }
    }
    Ok(Json(Tree { projects: nodes }))
}

async fn project_node(
    pool: &SqlitePool,
    user: &User,
    perms: &UserPermissions,
    project: Project,
) -> Result<TreeProject, AppError> {
    let mut nodes = Vec::new();
    for folder in folders::list(pool, project.id).await? {
        if !rbac::can_see_folder(user.role, perms, &folder) {
            continue;
        }
        let dashboards = dashboards::list(pool, folder.id).await?;
        nodes.push(TreeFolder {
            id: folder.id,
            name: folder.name,
            dashboards: dashboards.into_iter().map(TreeDashboard::from).collect(),
        });
    }
    Ok(TreeProject {
        can_browse_tables: rbac::can_browse_tables(user.role, perms, project.id),
        id: project.id,
        name: project.name,
        slug: project.slug,
        folders: nodes,
    })
}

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
        assert_eq!(
            sent.body,
            json!({ "projects": [ {
                "id": alpha, "name": "alpha", "slug": "alpha", "can_browse_tables": false,
                "folders": [ { "id": a, "name": "A", "dashboards": [ { "id": revenue, "title": "Revenue" } ] } ]
            } ] })
        );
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
