//! A card with everything needed to say who may run it and what runs it: the
//! one place that loads a widget with its dashboard and its database, so the
//! run routes and the jobs that run a card for someone else ask the same
//! question the same way.

use bi_store::models::{Dashboard, Project, Role, WidgetInFolder};
use bi_store::repos::{dashboards, projects, widgets};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::rbac::{self, FolderAccess};

#[derive(Debug, Clone)]
pub(crate) struct Card {
    pub found: WidgetInFolder,
    pub dashboard: Dashboard,
    /// The database the card reads from; `None` for a text card.
    pub database: Option<Project>,
}

impl Card {
    /// A missing card or database is `NotFound`.
    pub async fn load(pool: &SqlitePool, id: i64) -> Result<Self, AppError> {
        let found = widgets::get(pool, id).await?;
        let dashboard = dashboards::get(pool, found.widget.dashboard_id).await?;
        let database = match found.widget.project_id {
            Some(project_id) => Some(projects::get(pool, project_id).await?),
            None => None,
        };
        Ok(Self {
            found,
            dashboard,
            database,
        })
    }

    /// The database of a card that runs a query. Every one names one: the
    /// routes require it, and so did the move to this shape.
    pub fn database(&self) -> Result<&Project, AppError> {
        self.database
            .as_ref()
            .ok_or(AppError::Internal("a query card names no database"))
    }

    /// `rbac`'s run rule for this card.
    pub fn check_run(&self, role: Role, access: &FolderAccess) -> Result<(), AppError> {
        rbac::run_check(role, access, self.found.folder_id, self.database.as_ref())
    }
}
