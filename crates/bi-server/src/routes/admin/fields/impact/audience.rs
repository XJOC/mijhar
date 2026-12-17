use super::*;
use bi_store::{
    folder_tree::FolderTree,
    models::{Role, UserPermissions},
    repos::folders,
};
use futures_util::TryStreamExt;
use std::collections::{BTreeMap, BTreeSet};

pub(super) struct Audience {
    pub tree: FolderTree,
    pub roles: BTreeMap<i64, Viewers>,
}

pub(super) struct Viewers {
    pub role: Role,
    pub count: i64,
    pub permissions: UserPermissions,
    pub allowed: BTreeSet<i64>,
    pub proposed: bool,
}

impl Viewers {
    pub fn sees(&self, sources: Option<&BTreeSet<i64>>, project: i64, after: bool) -> bool {
        sources.is_none_or(|ids| {
            !ids.is_empty()
                && ids.iter().all(|id| {
                    if after && *id == project {
                        self.proposed
                    } else {
                        self.allowed.contains(id)
                    }
                })
        })
    }
}

const RIGHTS: &str = "
    SELECT r.id AS role_id, f.project_id
    FROM roles r JOIN field_sources f ON r.is_admin=1
    WHERE f.suspended=0 AND f.source_revision>0
    UNION ALL
    SELECT g.role_id, f.project_id FROM role_projects g
    JOIN roles r ON r.id=g.role_id AND r.is_admin=0
    JOIN field_sources f ON f.project_id=g.project_id
    JOIN projects p ON p.id=f.project_id
    JOIN role_field_scopes s ON s.role_id=r.id AND s.project_id=p.id
    WHERE f.suspended=0 AND f.source_revision>0 AND
      p.is_active=1 AND g.builder_only IN (0,1)
      AND s.mode='all' AND s.selection_json IS NULL
    ORDER BY 1,2";

pub(super) async fn load(conn: &mut SqliteConnection, plan: &Plan) -> Result<Audience, AppError> {
    let tree = folders::tree(&mut *conn).await?;
    let mut roles = read_roles(&mut *conn, plan).await?;
    let mut budget = 262_144usize;
    let mut rows = sqlx::query_as::<_, (i64, i64, bool)>(
        "SELECT role_id,folder_id,can_build FROM role_folders",
    )
    .fetch(&mut *conn);
    while let Some((id, folder, build)) = rows.try_next().await.map_err(StoreError::from)? {
        budget = budget.checked_sub(1).ok_or(AppError::InvalidInput)?;
        let perms = &mut roles.get_mut(&id).ok_or(AppError::Conflict)?.permissions;
        perms.folders.push(folder);
        if build {
            perms.build_folders.push(folder);
        }
    }
    drop(rows);
    let mut rows = sqlx::query_as::<_, (i64, i64)>(RIGHTS).fetch(conn);
    while let Some((id, project)) = rows.try_next().await.map_err(StoreError::from)? {
        budget = budget.checked_sub(1).ok_or(AppError::InvalidInput)?;
        roles
            .get_mut(&id)
            .ok_or(AppError::Conflict)?
            .allowed
            .insert(project);
    }
    Ok(Audience { tree, roles })
}

async fn read_roles(
    conn: &mut SqliteConnection,
    plan: &Plan,
) -> Result<BTreeMap<i64, Viewers>, AppError> {
    let mut roles = BTreeMap::new();
    let mut rows=sqlx::query_as::<_,(i64,bool,i64)>(
        "SELECT r.id,r.is_admin,count(u.id) FROM roles r
         LEFT JOIN user_roles a ON a.role_id=r.id LEFT JOIN users u ON u.id=a.user_id AND u.is_active=1
         GROUP BY r.id ORDER BY r.id").fetch(&mut *conn);
    while let Some((id, admin, count)) = rows.try_next().await.map_err(StoreError::from)? {
        if roles.len() > plan.after.len() {
            return Err(AppError::Conflict);
        }
        let proposed = if admin {
            true
        } else {
            let index = plan
                .after
                .binary_search_by_key(&id, |g| g.role_id)
                .map_err(|_| AppError::Conflict)?;
            plan.before.project.is_active && plan.after[index].mode == Mode::All
        };
        roles.insert(
            id,
            Viewers {
                role: if admin { Role::Admin } else { Role::Viewer },
                count,
                permissions: UserPermissions::default(),
                allowed: BTreeSet::new(),
                proposed,
            },
        );
    }
    Ok(roles)
}
