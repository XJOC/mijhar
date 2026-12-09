//! The visibility rule from section 6 of the plan, and the only place it is
//! written. Pure functions over what `bi-store` returns:
//!
//! * `admin` sees everything.
//! * Otherwise a folder is visible with a `project_permissions` row for its
//!   project that has `all_folders = 1`, or with a `folder_permissions` row
//!   for the folder together with a `project_permissions` row for its project.
//! * A deactivated project is hidden from everyone but admins.
//! * A widget that reads from another project than its dashboard's also
//!   needs that project to show: any `project_permissions` row for it.
//! * The table explorer follows `can_browse_tables` alone.

use bi_store::models::{Folder, Project, ProjectPermission, Role, UserPermissions};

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

/// Whether the project shows at all. Its folders still need `can_see_folder`.
pub fn can_see_project(role: Role, perms: &UserPermissions, project: &Project) -> bool {
    is_admin(role) || (project.is_active && has_project_grant(perms, project.id))
}

/// What every folder-scoped route asks: the project shows, and so does the
/// folder inside it.
pub fn can_open_folder(
    role: Role,
    perms: &UserPermissions,
    project: &Project,
    folder: &Folder,
) -> bool {
    can_see_project(role, perms, project) && can_see_folder(role, perms, folder)
}

/// What running a widget asks: its dashboard's folder opens, and so does the
/// project it reads from when that is not the dashboard's (`home`). A row for
/// that project is enough, since the widget sits in none of its folders.
pub fn can_run_widget(
    role: Role,
    perms: &UserPermissions,
    home: &Project,
    folder: &Folder,
    project: &Project,
) -> bool {
    can_open_folder(role, perms, home, folder)
        && (project.id == home.id || can_see_project(role, perms, project))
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

/// What every explorer route asks: the project shows, and the user's grant
/// on it allows browsing its tables.
pub fn can_browse_project(role: Role, perms: &UserPermissions, project: &Project) -> bool {
    can_see_project(role, perms, project) && can_browse_tables(role, perms, project.id)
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
        UserPermissions {
            projects,
            folders,
            build_projects: Vec::new(),
            build_folders: Vec::new(),
        }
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

    fn project_row(id: i64, is_active: bool) -> Project {
        Project {
            id,
            name: format!("project {id}"),
            slug: format!("p{id}"),
            kind: "mysql".to_owned(),
            env_url_key: Some(format!("P{id}_URL")),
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

    #[test]
    fn project_needs_a_grant_and_to_be_active() {
        let granted = perms(vec![project(PROJECT_A, false, false)], vec![]);
        assert!(can_see_project(
            Role::Viewer,
            &granted,
            &project_row(PROJECT_A, true)
        ));
        assert!(!can_see_project(
            Role::Viewer,
            &granted,
            &project_row(PROJECT_A, false)
        ));
        assert!(!can_see_project(
            Role::Viewer,
            &granted,
            &project_row(PROJECT_B, true)
        ));
        let none = perms(vec![], vec![]);
        assert!(can_see_project(
            Role::Admin,
            &none,
            &project_row(PROJECT_B, false)
        ));
    }

    #[test]
    fn browsing_a_project_needs_it_shown_and_can_browse_tables() {
        let dashboards_only = perms(vec![project(PROJECT_A, true, false)], vec![]);
        let active = project_row(PROJECT_A, true);
        assert!(!can_browse_project(Role::Viewer, &dashboards_only, &active));

        let browser = perms(vec![project(PROJECT_A, false, true)], vec![]);
        assert!(can_browse_project(Role::Viewer, &browser, &active));
        let inactive = project_row(PROJECT_A, false);
        assert!(!can_browse_project(Role::Viewer, &browser, &inactive));
        let other = project_row(PROJECT_B, true);
        assert!(!can_browse_project(Role::Viewer, &browser, &other));

        let none = perms(vec![], vec![]);
        assert!(can_browse_project(Role::Admin, &none, &inactive));
    }

    #[test]
    fn a_widget_of_another_project_needs_a_grant_on_it_too() {
        let home = project_row(PROJECT_A, true);
        let away = project_row(PROJECT_B, true);
        let folder = folder(10, PROJECT_A);
        let run = |perms: &UserPermissions, project: &Project| {
            can_run_widget(Role::Viewer, perms, &home, &folder, project)
        };

        let folder_only = perms(vec![project(PROJECT_A, true, false)], vec![]);
        assert!(run(&folder_only, &home));
        assert!(!run(&folder_only, &away));

        let both = perms(
            vec![
                project(PROJECT_A, true, false),
                project(PROJECT_B, false, false),
            ],
            vec![],
        );
        assert!(run(&both, &away));
        assert!(!run(&both, &project_row(PROJECT_B, false)));

        // The widget's project alone does not open the dashboard's folder.
        let away_only = perms(vec![project(PROJECT_B, true, true)], vec![]);
        assert!(!run(&away_only, &away));

        let none = perms(vec![], vec![]);
        let inactive = project_row(PROJECT_B, false);
        assert!(can_run_widget(
            Role::Admin,
            &none,
            &home,
            &folder,
            &inactive
        ));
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
