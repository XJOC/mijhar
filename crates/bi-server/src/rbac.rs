//! Rule 17 of section 7 of the plan, and the only place it is written. Pure
//! functions over what `bi-store` returns:
//!
//! * An `admin` sees, runs and browses everything.
//! * A grant on a folder shows it and everything under it, dashboards
//!   included. The folders above a granted one show their names only, as the
//!   way to it.
//! * A card runs when its dashboard shows and its database is on. No grant on
//!   the database is needed.
//! * Browsing a database's tables takes a grant on it, and the database on.

use std::collections::HashSet;

use bi_store::folder_tree::FolderTree;
use bi_store::models::{Project, Role, UserPermissions};

use crate::error::AppError;

pub fn is_admin(role: Role) -> bool {
    role == Role::Admin
}

/// For routes that only an admin may use.
pub fn require_admin(role: Role) -> Result<(), AppError> {
    if is_admin(role) {
        Ok(())
    } else {
        Err(AppError::Forbidden)
    }
}

/// What of the folder tree one user sees: worked out once for a request from
/// one tree, then asked about any folder.
#[derive(Debug, Default)]
pub struct FolderAccess {
    everything: bool,
    seen: HashSet<i64>,
    above: HashSet<i64>,
}

impl FolderAccess {
    pub fn new(role: Role, perms: &UserPermissions, tree: &FolderTree) -> Self {
        if is_admin(role) {
            return Self {
                everything: true,
                ..Self::default()
            };
        }
        let granted: Vec<i64> = perms.folders.iter().map(|g| g.folder_id).collect();
        let above = granted
            .iter()
            .flat_map(|id| tree.path(*id).skip(1))
            .map(|folder| folder.id)
            .collect();
        let mut seen = HashSet::new();
        let mut next = granted;
        while let Some(id) = next.pop() {
            // A folder met twice has had what is under it added already.
            if seen.insert(id) {
                next.extend(tree.children(id).map(|folder| folder.id));
            }
        }
        Self {
            everything: false,
            seen,
            above,
        }
    }

    /// The folder's dashboards and folders show.
    pub fn sees(&self, folder_id: i64) -> bool {
        self.everything || self.seen.contains(&folder_id)
    }

    /// Only the folder's name shows: a granted folder is somewhere under it.
    pub fn path_only(&self, folder_id: i64) -> bool {
        !self.sees(folder_id) && self.above.contains(&folder_id)
    }

    /// The folder has a place in the user's tree.
    pub fn lists(&self, folder_id: i64) -> bool {
        self.sees(folder_id) || self.above.contains(&folder_id)
    }
}

/// Whether a card on a dashboard in `folder_id`, reading `database`, may run:
/// `forbidden` when the dashboard does not show, `project_inactive` when the
/// database is off. `database` is `None` for a card that reads none, and for
/// a question about the dashboard alone. An admin is left to the source, which
/// refuses a database that is off with the same code.
pub fn run_check(
    role: Role,
    access: &FolderAccess,
    folder_id: i64,
    database: Option<&Project>,
) -> Result<(), AppError> {
    if !access.sees(folder_id) {
        return Err(AppError::Forbidden);
    }
    match database {
        Some(database) if !database.is_active && !is_admin(role) => Err(AppError::ProjectInactive),
        _ => Ok(()),
    }
}

/// What every explorer route asks, and the search of a database's tables.
pub fn can_browse(role: Role, perms: &UserPermissions, database: &Project) -> bool {
    is_admin(role)
        || (database.is_active
            && perms
                .databases
                .iter()
                .any(|grant| grant.project_id == database.id))
}

#[cfg(test)]
mod tests {
    use bi_store::models::{DatabasePermission, Folder, FolderPermission};
    use sqlx::types::chrono::NaiveDateTime;

    use super::*;

    const USER: i64 = 7;

    fn folder(id: i64, parent_id: Option<i64>) -> Folder {
        Folder {
            id,
            parent_id,
            name: format!("folder {id}"),
            sort_order: 0,
            created_at: NaiveDateTime::default(),
        }
    }

    /// Project 1 holds 2 and 3; 2 holds 4, which holds 5. Project 6 holds 7.
    fn tree() -> FolderTree {
        let shape = [
            (1, None),
            (2, Some(1)),
            (3, Some(1)),
            (4, Some(2)),
            (5, Some(4)),
            (6, None),
            (7, Some(6)),
        ];
        FolderTree::new(shape.map(|(id, parent)| folder(id, parent)).to_vec())
    }

    fn perms(folders: &[i64], databases: &[i64]) -> UserPermissions {
        UserPermissions {
            folders: folders
                .iter()
                .map(|&folder_id| FolderPermission {
                    user_id: USER,
                    folder_id,
                })
                .collect(),
            databases: databases
                .iter()
                .map(|&project_id| DatabasePermission {
                    user_id: USER,
                    project_id,
                })
                .collect(),
            build_folders: Vec::new(),
        }
    }

    fn database(id: i64, is_active: bool) -> Project {
        Project {
            id,
            name: format!("database {id}"),
            slug: format!("d{id}"),
            kind: "mysql".to_owned(),
            env_url_key: Some(format!("D{id}_URL")),
            db_host: None,
            db_port: None,
            db_user: None,
            db_password_enc: None,
            db_name: "db".to_owned(),
            max_connections: 3,
            max_rows: 5000,
            max_bytes: 8_388_608,
            query_timeout_ms: 10_000,
            is_active,
            created_at: NaiveDateTime::default(),
        }
    }

    /// Which folders of 1 to 7 show whole, and which show their name only.
    fn view(role: Role, granted: &[i64]) -> (Vec<i64>, Vec<i64>) {
        let access = FolderAccess::new(role, &perms(granted, &[]), &tree());
        let whole: Vec<i64> = (1..=7).filter(|&id| access.sees(id)).collect();
        let named: Vec<i64> = (1..=7).filter(|&id| access.path_only(id)).collect();
        for id in 1..=7 {
            assert_eq!(access.lists(id), access.sees(id) || access.path_only(id));
        }
        (whole, named)
    }

    #[test]
    fn a_grant_shows_the_folder_what_is_under_it_and_the_way_to_it() {
        // Granted, seen whole, named only.
        type Case<'a> = (&'a [i64], &'a [i64], &'a [i64]);
        let cases: [Case; 7] = [
            (&[], &[], &[]),
            (&[1], &[1, 2, 3, 4, 5], &[]),
            (&[2], &[2, 4, 5], &[1]),
            (&[5], &[5], &[1, 2, 4]),
            // A grant under a grant adds nothing.
            (&[2, 4], &[2, 4, 5], &[1]),
            // A folder above a deep grant is named, not opened.
            (&[3, 5], &[3, 5], &[1, 2, 4]),
            (&[4, 7], &[4, 5, 7], &[1, 2, 6]),
        ];
        for (granted, seen, named) in cases {
            assert_eq!(
                view(Role::Viewer, granted),
                (seen.to_vec(), named.to_vec()),
                "granted {granted:?}"
            );
        }
        assert_eq!(view(Role::Admin, &[]), ((1..=7).collect(), vec![]));
    }

    #[test]
    fn running_takes_the_dashboard_and_a_database_that_is_on() {
        let access = FolderAccess::new(Role::Viewer, &perms(&[2], &[]), &tree());
        let (on, off) = (database(1, true), database(2, false));
        let run = |folder, database| run_check(Role::Viewer, &access, folder, database);
        // No grant on the database is asked.
        assert!(run(4, Some(&on)).is_ok());
        assert!(run(4, None).is_ok());
        assert!(matches!(run(4, Some(&off)), Err(AppError::ProjectInactive)));
        // The folder comes first: a stranger learns nothing about the database.
        assert!(matches!(run(3, Some(&off)), Err(AppError::Forbidden)));
        // A folder named only as the way is not a folder seen.
        assert!(matches!(run(1, Some(&on)), Err(AppError::Forbidden)));

        let admin = FolderAccess::new(Role::Admin, &perms(&[], &[]), &tree());
        assert!(run_check(Role::Admin, &admin, 3, Some(&off)).is_ok());
    }

    #[test]
    fn browsing_takes_a_grant_on_the_database_and_nothing_of_folders() {
        let (on, off) = (database(1, true), database(2, false));
        let folders_only = perms(&[1, 6], &[]);
        assert!(!can_browse(Role::Viewer, &folders_only, &on));
        let browser = perms(&[], &[1, 2]);
        assert!(can_browse(Role::Viewer, &browser, &on));
        assert!(!can_browse(Role::Viewer, &browser, &off));
        assert!(!can_browse(Role::Viewer, &browser, &database(3, true)));
        assert!(can_browse(Role::Admin, &folders_only, &off));
    }

    #[test]
    fn viewer_is_not_admin() {
        assert!(!is_admin(Role::Viewer));
        assert!(matches!(
            require_admin(Role::Viewer),
            Err(AppError::Forbidden)
        ));
        assert!(require_admin(Role::Admin).is_ok());
    }
}
