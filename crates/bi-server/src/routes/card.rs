//! A card with everything needed to say who may run it and what runs it: the
//! one place that loads a widget with its folder and its projects, so the
//! run routes and the jobs that run a card for someone else ask the same
//! question the same way.

use bi_store::models::{Dashboard, Folder, Project, Role, UserPermissions, WidgetInProject};
use bi_store::repos::{dashboards, folders, projects, widgets};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::rbac;

#[derive(Debug, Clone)]
pub(crate) struct Card {
    pub found: WidgetInProject,
    pub folder: Folder,
    pub dashboard: Dashboard,
    /// The project the card reads from.
    pub project: Project,
    /// The project of the dashboard's folder, when it is not `project`.
    other_home: Option<Project>,
}

impl Card {
    /// A missing card, folder or project is `NotFound`.
    pub async fn load(pool: &SqlitePool, id: i64) -> Result<Self, AppError> {
        let found = widgets::get(pool, id).await?;
        let folder = folders::get(pool, found.folder_id).await?;
        let dashboard = dashboards::get(pool, found.widget.dashboard_id).await?;
        let project = projects::get(pool, found.project_id).await?;
        let other_home = if found.project_id == found.dashboard_project_id {
            None
        } else {
            Some(projects::get(pool, found.dashboard_project_id).await?)
        };
        Ok(Self {
            found,
            folder,
            dashboard,
            project,
            other_home,
        })
    }

    /// The project of the dashboard that holds the card.
    pub fn home(&self) -> &Project {
        self.other_home.as_ref().unwrap_or(&self.project)
    }

    /// Whether a user with these permissions may run the card.
    pub fn can_run(&self, role: Role, perms: &UserPermissions) -> bool {
        rbac::can_run_widget(role, perms, self.home(), &self.folder, &self.project)
    }
}
