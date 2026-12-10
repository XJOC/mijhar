//! What the build routes share (rule 16 of section 7): who may use them,
//! where, and what they may not send. `rbac` decides; this reads what it asks
//! about. Each route checks in one order: the session, the permission, the
//! lock, the SQL, and only then the rest of the body.

use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use bi_engine::EngineError;
use bi_engine::source::SourceKind;
use bi_store::builder::{BuilderDef, generate_sql};
use bi_store::models::{Dashboard, Project, User, UserPermissions, Widget};
use bi_store::repos::locks::{self, DashboardLocks};
use bi_store::repos::{dashboards, folders, permissions, widgets};
use sqlx::SqlitePool;

use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::rbac::{self, FolderAccess};
use crate::routes::access::browsable_project;
use crate::state::AppState;

/// A signed-in user who builds somewhere: an admin, or the holder of a role
/// with a build grant. A build route takes it first, so anyone else is refused
/// with `403 forbidden` before the path or body is read.
#[derive(Debug)]
pub struct BuildUser {
    pub user: User,
    perms: UserPermissions,
    access: FolderAccess,
}

impl FromRequestParts<AppState> for BuildUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let CurrentUser(user) = CurrentUser::from_request_parts(parts, state).await?;
        let perms = permissions::for_user(&state.pool, user.id).await?;
        let tree = folders::tree(&state.pool).await?;
        let access = FolderAccess::new(user.role, &perms, &tree);
        if !access.builds_somewhere() {
            return Err(AppError::Forbidden);
        }
        Ok(Self {
            user,
            perms,
            access,
        })
    }
}

impl BuildUser {
    pub fn writes_sql(&self) -> bool {
        rbac::writes_sql(self.user.role)
    }

    pub fn require_folder(&self, folder_id: i64) -> Result<(), AppError> {
        if self.access.builds(folder_id) {
            Ok(())
        } else {
            Err(AppError::Forbidden)
        }
    }

    /// A dashboard in a folder the user builds in. A missing one is `404`.
    pub async fn dashboard(&self, pool: &SqlitePool, id: i64) -> Result<Dashboard, AppError> {
        let dashboard = dashboards::get(pool, id).await?;
        self.require_folder(dashboard.folder_id)?;
        Ok(dashboard)
    }

    /// A database the user browses, and so may ask a new question of.
    pub async fn browsable(&self, pool: &SqlitePool, project_id: i64) -> Result<Project, AppError> {
        browsable_project(pool, self.user.role, &self.perms, project_id).await
    }

    /// What an admin set on the dashboard, to ask `rbac::locks` about. Nothing
    /// is read for an admin, whom nothing locks.
    pub async fn locks(
        &self,
        pool: &SqlitePool,
        dashboard_id: i64,
    ) -> Result<DashboardLocks, AppError> {
        if rbac::is_admin(self.user.role) {
            return Ok(DashboardLocks::default());
        }
        Ok(locks::of_dashboard(pool, dashboard_id).await?)
    }

    /// `locks` of a dashboard the user may change something on.
    pub async fn require_editable(
        &self,
        pool: &SqlitePool,
        dashboard_id: i64,
    ) -> Result<DashboardLocks, AppError> {
        let set = self.locks(pool, dashboard_id).await?;
        rbac::locks::require_unlocked(rbac::locks::edit_lock(self.user.role, &set).is_some())?;
        Ok(set)
    }
}

/// The SQL on the cards of a dashboard whose `set` says some is the admin's,
/// which the names of new filters are judged by. Nothing is read otherwise,
/// and so nothing for an admin, whose `set` is empty.
pub async fn sql_on(
    pool: &SqlitePool,
    dashboard_id: i64,
    set: &DashboardLocks,
) -> Result<Vec<String>, AppError> {
    if !set.admin_sql {
        return Ok(Vec::new());
    }
    let cards = widgets::list(pool, dashboard_id).await?;
    let written = cards
        .into_iter()
        .flat_map(|card| [Some(card.sql_query), card.rows_sql]);
    Ok(written.flatten().collect())
}

/// For whoever may not write SQL: `sent` says that they did.
pub fn require_no_sql(sent: bool) -> Result<(), AppError> {
    if sent {
        Err(AppError::SqlNotAllowed)
    } else {
        Ok(())
    }
}

/// A computed column is free SQL, so someone who may not write SQL keeps only
/// those the saved card has, each exactly as it was, and only on the database
/// (`database`) and table the card reads: elsewhere the same text reads what
/// the admin never wrote it for. It must be asked before `written`, which
/// puts every expression into the SQL as it stands.
pub fn require_saved_expressions(
    sent: Option<&BuilderDef>,
    database: Option<i64>,
    saved: Option<&Widget>,
) -> Result<(), AppError> {
    let lent = saved
        .filter(|card| card.project_id == database)
        .and_then(|card| card.builder.as_ref())
        .filter(|def| sent.is_some_and(|new| new.table == def.table));
    let kept = lent.map_or(&[][..], |def| &def.computed);
    let new = sent.is_some_and(|def| def.computed.iter().any(|column| !kept.contains(column)));
    require_no_sql(new)
}

/// The SQL the server writes for a question of `database`. The generator
/// quotes names as MySQL and MariaDB read them; elsewhere a name would be
/// read as SQL, so no other kind gets any.
pub fn written(def: &BuilderDef, database: &Project) -> Result<String, AppError> {
    if SourceKind::from_name(&database.kind)? != SourceKind::MySql {
        return Err(EngineError::SourceKindUnsupported.into());
    }
    generate_sql(def).map_err(|issue| {
        tracing::debug!(%issue, "question refused");
        AppError::InvalidInput
    })
}
