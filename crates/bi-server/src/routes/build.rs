//! What the build routes share (rule 16 of section 7): who may use them,
//! where, and on which database. `rbac` decides; this reads what it asks
//! about. Each route checks in one order: the session, the permission, the
//! lock, the SQL, and only then the rest of the body.

use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use bi_engine::EngineError;
use bi_engine::source::SourceKind;
use bi_store::StoreError;
use bi_store::builder::{BuilderDef, generate_sql};
use bi_store::folder_tree::FolderTree;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::{Dashboard, Folder, Project, User, UserPermissions};
use bi_store::repos::locks::{self, DashboardLocks};
use bi_store::repos::{dashboards, folders, permissions, widgets};
use futures_util::TryStreamExt;
use sqlx::{Connection, SqliteConnection, SqlitePool};
use tokio::sync::OnceCell;

use crate::auth::CurrentUser;
use crate::error::AppError;
use crate::rbac::content::ContentAccess;
use crate::rbac::{self, FolderAccess, Reader};
use crate::routes::access::permitted_project;
use crate::state::AppState;

/// A signed-in user who builds somewhere: an admin, or the holder of a role
/// with a build grant. A build route takes it first, so anyone else is refused
/// with `403 forbidden` before the path or body is read.
#[derive(Debug)]
pub struct BuildUser {
    pub user: User,
    revision: i64,
    perms: UserPermissions,
    tree: FolderTree,
    access: FolderAccess,
    content: OnceCell<ContentAccess>,
}

impl FromRequestParts<AppState> for BuildUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let CurrentUser(user) = CurrentUser::from_request_parts(parts, state).await?;
        let mut conn = state.pool.acquire().await.map_err(StoreError::from)?;
        Self::load(&mut conn, user).await
    }
}

impl BuildUser {
    pub(crate) async fn load(conn: &mut SqliteConnection, user: User) -> Result<Self, AppError> {
        // SQLx uses a savepoint when a review already owns the transaction.
        let mut tx = conn.begin().await.map_err(StoreError::from)?;
        let revision = sqlx::query_scalar(
            "SELECT s.write_revision FROM field_state s JOIN user_accounts u ON u.id = ?
             WHERE s.id = 1 AND u.is_active AND u.role_id = ? AND u.role = ?",
        )
        .bind(user.id)
        .bind(user.role_id)
        .bind(user.role)
        .fetch_optional(&mut *tx)
        .await
        .map_err(StoreError::from)?
        .ok_or(AppError::Forbidden)?;
        let perms = permissions::for_user_in(&mut tx, user.id).await?;
        let tree = folders::tree(&mut *tx).await?;
        tx.commit().await.map_err(StoreError::from)?;
        let access = FolderAccess::new(user.role, &perms, &tree);
        if !access.builds_somewhere() {
            return Err(AppError::Forbidden);
        }
        Ok(Self {
            user,
            revision,
            perms,
            tree,
            access,
            content: OnceCell::new(),
        })
    }

    pub(crate) fn revision(&self) -> i64 {
        self.revision
    }

    pub fn is_admin(&self) -> bool {
        rbac::is_admin(self.user.role)
    }

    pub fn perms(&self) -> &UserPermissions {
        &self.perms
    }

    pub(crate) fn writes_sql(&self, project_id: i64) -> bool {
        rbac::writes_sql(self.user.role, &self.perms, project_id)
    }

    /// Whether this builder can author structured questions on the database.
    pub fn uses(&self, project_id: i64) -> bool {
        rbac::authors_questions(self.user.role, &self.perms, project_id)
    }

    /// Who an answer is for, once the user has been found to build there.
    pub fn reader(&self) -> Reader {
        if self.is_admin() {
            Reader::Admin
        } else {
            Reader::Builder
        }
    }

    /// Whether an answer carries the SQL written on `database`.
    pub fn reads_sql(&self, database: Option<i64>) -> bool {
        rbac::reads_sql(self.user.role, &self.perms, self.reader(), database)
    }

    /// Every folder the user builds in.
    pub fn built_folders(&self) -> Vec<i64> {
        let roots = self.tree.roots().map(|folder| folder.id).collect();
        rbac::with_all_under(&self.tree, roots)
            .into_iter()
            .filter(|&id| self.access.builds(id))
            .collect()
    }

    /// What the user sees of the folder tree, and where they build.
    pub fn access(&self) -> &FolderAccess {
        &self.access
    }

    /// Copying or keeping a values query of a filter takes using its database,
    /// as writing it would.
    pub fn require_values_databases(&self, filters: &[DashboardFilter]) -> Result<(), AppError> {
        let mut queries = filters.iter().filter_map(|f| f.values_query.as_ref());
        if queries.all(|query| self.writes_sql(query.project_id)) {
            Ok(())
        } else {
            Err(AppError::Forbidden)
        }
    }

    pub fn require_folder(&self, folder_id: i64) -> Result<(), AppError> {
        if self.access.builds(folder_id) {
            Ok(())
        } else {
            Err(AppError::Forbidden)
        }
    }

    /// The folder to put a folder in: one they build in, or none, which makes
    /// it a project and is the admin's.
    pub fn require_parent(&self, parent_id: Option<i64>) -> Result<(), AppError> {
        match parent_id {
            Some(id) => self.require_folder(id),
            None => rbac::require_admin(self.user.role),
        }
    }

    /// A folder the user may rename, move or delete, which takes building in
    /// the folder it is in. A missing one is `404`.
    pub fn managed_folder(&self, id: i64) -> Result<&Folder, AppError> {
        let folder = self.tree.get(id).ok_or(StoreError::NotFound)?;
        self.require_parent(folder.parent_id)?;
        Ok(folder)
    }

    /// Whether the folder has a place in the user's tree.
    pub fn lists(&self, folder_id: i64) -> bool {
        self.access.lists(folder_id)
    }

    /// A folder moves with all it holds, so one dashboard under it that does
    /// not move keeps it where it is.
    pub async fn require_movable(&self, pool: &SqlitePool, id: i64) -> Result<(), AppError> {
        let under: Vec<i64> = rbac::with_all_under(&self.tree, vec![id])
            .into_iter()
            .collect();
        self.require_movable_content(pool, &under).await?;
        if self.is_admin() {
            return Ok(());
        }
        let set = locks::in_folders(pool, &under).await?;
        let locked = rbac::locks::move_locked(self.user.role, &self.perms, &set);
        rbac::locks::require_unlocked(locked)
    }

    // A request can check the same dashboard first by id and then for locks.
    pub(crate) async fn content(&self, pool: &SqlitePool) -> Result<&ContentAccess, AppError> {
        self.content
            .get_or_try_init(|| ContentAccess::load(pool, self.user.role, &self.perms))
            .await
    }

    // Include trash and placements outside the subtree of questions moving with it.
    async fn require_movable_content(
        &self,
        pool: &SqlitePool,
        under: &[i64],
    ) -> Result<(), AppError> {
        let access = self.content(pool).await?;
        let folders = serde_json::to_string(under).map_err(|_| AppError::InvalidInput)?;
        let mut items = sqlx::query_as::<_, (bool, i64)>(
            "WITH moved AS (SELECT value FROM json_each(?)),
                  saved AS (SELECT id FROM questions_all WHERE folder_id IN moved)
             SELECT 0, id FROM dashboards_all WHERE folder_id IN moved
             UNION ALL SELECT 1, id FROM saved
             UNION ALL SELECT 0, dashboard_id FROM widgets WHERE question_id IN saved",
        )
        .bind(folders)
        .fetch(pool);
        while let Some((question, id)) = items.try_next().await.map_err(StoreError::from)? {
            let allowed = if question {
                access.question(id)
            } else {
                access.dashboard(id)
            };
            if !allowed {
                return Err(AppError::Forbidden);
            }
        }
        Ok(())
    }

    async fn require_dashboard_content(&self, pool: &SqlitePool, id: i64) -> Result<(), AppError> {
        if !self.content(pool).await?.dashboard(id) {
            return Err(AppError::Forbidden);
        }
        Ok(())
    }

    /// A dashboard in a folder the user builds in. A missing one is `404`.
    pub async fn dashboard(&self, pool: &SqlitePool, id: i64) -> Result<Dashboard, AppError> {
        self.require_dashboard_content(pool, id).await?;
        let dashboard = dashboards::get(pool, id).await?;
        self.require_folder(dashboard.folder_id)?;
        Ok(dashboard)
    }

    /// Load the database under the same authoring check as edits.
    pub async fn used_database(
        &self,
        pool: &SqlitePool,
        project_id: i64,
    ) -> Result<Project, AppError> {
        permitted_project(pool, self.user.role, project_id, |id| self.uses(id)).await
    }

    /// What an admin set on the dashboard, to ask `rbac::locks` about. Nothing
    /// is read for an admin, whom nothing locks.
    pub async fn locks(
        &self,
        pool: &SqlitePool,
        dashboard_id: i64,
    ) -> Result<DashboardLocks, AppError> {
        if self.is_admin() {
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
        self.require_dashboard_content(pool, dashboard_id).await?;
        let set = self.locks(pool, dashboard_id).await?;
        rbac::locks::require_unlocked(rbac::locks::edit_lock(self.user.role, &set).is_some())?;
        Ok(set)
    }

    /// The SQL on the cards of a dashboard that was written on databases the
    /// user does not use, which the names of new filters are judged by.
    /// Nothing is read when `set` says there is none.
    pub async fn foreign_sql(
        &self,
        pool: &SqlitePool,
        dashboard_id: i64,
        set: &DashboardLocks,
    ) -> Result<Vec<String>, AppError> {
        if !rbac::locks::foreign_sql(self.user.role, &self.perms, set) {
            return Ok(Vec::new());
        }
        let cards = widgets::list(pool, dashboard_id).await?;
        let written = cards
            .into_iter()
            .filter(|card| card.project_id.is_none_or(|id| !self.writes_sql(id)))
            .flat_map(|card| [Some(card.sql_query), card.rows_sql]);
        Ok(written.flatten().collect())
    }
}

/// For SQL the user may not write: `sent` says that they did.
pub fn require_no_sql(sent: bool) -> Result<(), AppError> {
    if sent {
        Err(AppError::SqlNotAllowed)
    } else {
        Ok(())
    }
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
