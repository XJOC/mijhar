//! The visibility rule from section 6 of the plan, and the only place it is
//! written. Pure functions over what `bi-store` returns:
//!
//! * `admin` sees everything.
//! * Otherwise a folder is visible with a `project_permissions` row for its
//!   project that has `all_folders = 1`, or with a `folder_permissions` row
//!   for the folder together with a `project_permissions` row for its project.
//! * The table explorer follows `can_browse_tables` alone.

// The routes that call these checks (`/workspace/tree`, dashboards, the
// explorer) belong to later tracks. `expect` turns into a warning the moment
// the first caller lands, so this line cannot outlive its reason. Tests use
// the functions, hence `not(test)`.
#![cfg_attr(
    not(test),
    expect(dead_code, reason = "callers arrive with the server-admin track")
)]

use bi_store::models::{Folder, ProjectPermission, Role, UserPermissions};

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

pub fn can_see_folder(role: Role, perms: &UserPermissions, folder: &Folder) -> bool {
    if is_admin(role) {
        return true;
    }
    let Some(grant) = project_grant(perms, folder.project_id) else {
        return false;
    };
    grant.all_folders
        || perms
            .folders
            .iter()
            .any(|f| f.folder_id == folder.id && f.project_id == folder.project_id)
}

/// A folder grant only counts next to a grant on the folder's project, so one
/// is refused without the other.
pub fn has_project_grant(perms: &UserPermissions, project_id: i64) -> bool {
    project_grant(perms, project_id).is_some()
}

pub fn can_browse_tables(role: Role, perms: &UserPermissions, project_id: i64) -> bool {
    is_admin(role) || project_grant(perms, project_id).is_some_and(|grant| grant.can_browse_tables)
}

fn project_grant(perms: &UserPermissions, project_id: i64) -> Option<&ProjectPermission> {
    perms
        .projects
        .iter()
        .find(|grant| grant.project_id == project_id)
}

#[cfg(test)]
mod tests {
    use bi_store::models::FolderPermission;
    use sqlx::types::chrono::NaiveDateTime;

    use super::*;

    const USER: i64 = 7;
    const PROJECT_A: i64 = 1;
    const PROJECT_B: i64 = 2;

    fn folder(id: i64, project_id: i64) -> Folder {
        Folder {
            id,
            project_id,
            name: format!("folder {id}"),
            sort_order: 0,
            created_at: NaiveDateTime::default(),
        }
    }

    fn project(project_id: i64, all_folders: bool, can_browse_tables: bool) -> ProjectPermission {
        ProjectPermission {
            user_id: USER,
            project_id,
            all_folders,
            can_browse_tables,
        }
    }

    fn folder_grant(folder_id: i64, project_id: i64) -> FolderPermission {
        FolderPermission {
            user_id: USER,
            folder_id,
            project_id,
        }
    }

    fn perms(projects: Vec<ProjectPermission>, folders: Vec<FolderPermission>) -> UserPermissions {
        UserPermissions { projects, folders }
    }

    #[test]
    fn all_folders_sees_every_folder_of_the_project() {
        let perms = perms(vec![project(PROJECT_A, true, false)], vec![]);
        for id in [10, 11, 12] {
            assert!(can_see_folder(Role::Viewer, &perms, &folder(id, PROJECT_A)));
        }
    }

    #[test]
    fn folder_grant_without_project_row_is_not_enough() {
        let perms = perms(vec![], vec![folder_grant(10, PROJECT_A)]);
        assert!(!can_see_folder(
            Role::Viewer,
            &perms,
            &folder(10, PROJECT_A)
        ));
    }

    #[test]
    fn folder_grant_with_project_row_sees_only_that_folder() {
        let perms = perms(
            vec![project(PROJECT_A, false, false)],
            vec![folder_grant(10, PROJECT_A)],
        );
        assert!(can_see_folder(Role::Viewer, &perms, &folder(10, PROJECT_A)));
        assert!(!can_see_folder(
            Role::Viewer,
            &perms,
            &folder(11, PROJECT_A)
        ));
    }

    #[test]
    fn another_project_is_not_visible() {
        let perms = perms(
            vec![project(PROJECT_A, true, true)],
            vec![folder_grant(10, PROJECT_A)],
        );
        assert!(!can_see_folder(
            Role::Viewer,
            &perms,
            &folder(20, PROJECT_B)
        ));
        assert!(!can_browse_tables(Role::Viewer, &perms, PROJECT_B));
    }

    #[test]
    fn explorer_follows_can_browse_tables_only() {
        let closed = perms(vec![project(PROJECT_A, true, false)], vec![]);
        assert!(!can_browse_tables(Role::Viewer, &closed, PROJECT_A));

        let open = perms(vec![project(PROJECT_A, false, true)], vec![]);
        assert!(can_browse_tables(Role::Viewer, &open, PROJECT_A));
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

    #[test]
    fn admin_sees_everything_without_grants() {
        let none = perms(vec![], vec![]);
        assert!(can_see_folder(Role::Admin, &none, &folder(20, PROJECT_B)));
        assert!(can_browse_tables(Role::Admin, &none, PROJECT_B));
    }
}
