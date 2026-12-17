//! Access decisions over the permission snapshot returned by `bi-store`.
//!
//! * A blocked source denies database use and SQL access even to admins.
//! * A grant on a folder shows it and everything under it, dashboards
//!   included. The folders above a granted one show their names only, as the
//!   way to it.
//! * A card runs when its dashboard shows and its database is on. Protected sources also
//!   require full field access through `content`.
//! * Using a database takes a grant on it, and the database on. Its tables
//!   are browsed and used in the builder. Writing SQL takes the full grant.
//! * A build grant of a role holds for its folder and everything under it.
//!   SQL is read and written by admins and builders with the full database grant.

pub(crate) mod browse;
pub(crate) mod content;
pub(crate) mod locks;

use std::collections::HashSet;

use bi_store::builder::BuilderDef;
use bi_store::folder_tree::FolderTree;
use bi_store::models::{FieldSourceState, Project, Role, UserPermissions};

use crate::error::AppError;

pub fn is_admin(role: Role) -> bool {
    role == Role::Admin
}

/// Who a dashboard's answer is for: the admin reads everything, a builder of
/// its folder also the questions of its cards, anyone else what is shown.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reader {
    Admin,
    Builder,
    Viewer,
}

pub fn reader(role: Role, access: &FolderAccess, folder_id: i64) -> Reader {
    if is_admin(role) {
        Reader::Admin
    } else if access.builds(folder_id) {
        Reader::Builder
    } else {
        Reader::Viewer
    }
}

/// Whether the SQL written on `database` is part of what `reader` is
/// answered: the admin's unless blocked, a builder's of the dashboard when they use
/// the database. `database` is `None` for a card that reads none.
pub fn reads_sql(
    role: Role,
    perms: &UserPermissions,
    reader: Reader,
    database: Option<i64>,
) -> bool {
    match reader {
        Reader::Admin => database.is_none_or(|id| !source_blocked(perms, id)),
        Reader::Builder => database.is_some_and(|id| writes_sql(role, perms, id)),
        Reader::Viewer => false,
    }
}

/// For routes that only an admin may use.
pub fn require_admin(role: Role) -> Result<(), AppError> {
    if is_admin(role) {
        Ok(())
    } else {
        Err(AppError::Forbidden)
    }
}

/// What of the folder tree one user sees, and where they build: worked out
/// once for a request from one tree, then asked about any folder.
#[derive(Debug, Default)]
pub struct FolderAccess {
    everything: bool,
    seen: HashSet<i64>,
    above: HashSet<i64>,
    built: HashSet<i64>,
}

impl FolderAccess {
    pub fn new(role: Role, perms: &UserPermissions, tree: &FolderTree) -> Self {
        if is_admin(role) {
            return Self {
                everything: true,
                ..Self::default()
            };
        }
        let granted = perms.folders.clone();
        let above = granted
            .iter()
            .flat_map(|id| tree.path(*id).skip(1))
            .map(|folder| folder.id)
            .collect();
        Self {
            everything: false,
            seen: with_all_under(tree, granted),
            above,
            built: with_all_under(tree, perms.build_folders.clone()),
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

    /// The user makes and changes what is in the folder.
    pub fn builds(&self, folder_id: i64) -> bool {
        self.everything || self.built.contains(&folder_id)
    }

    /// There is a folder the user builds in; an admin does wherever it is.
    pub fn builds_somewhere(&self) -> bool {
        self.everything || !self.built.is_empty()
    }
}

/// A grant holds for its folder and everything under it, and a folder that
/// moves takes the same with it.
pub fn with_all_under(tree: &FolderTree, granted: Vec<i64>) -> HashSet<i64> {
    let mut found = HashSet::new();
    let mut next = granted;
    while let Some(id) = next.pop() {
        // A folder met twice has had what is under it added already.
        if found.insert(id) {
            next.extend(tree.children(id).map(|folder| folder.id));
        }
    }
    found
}

/// The folders a grant on which shows `folder_id`: itself and each folder
/// above it. For asking who, of many users, sees one folder.
pub fn grants_that_show(tree: &FolderTree, folder_id: i64) -> Vec<i64> {
    tree.path(folder_id).map(|folder| folder.id).collect()
}

/// Whether a user sees a folder, given whether they hold one of its
/// `grants_that_show`.
pub fn sees_holding(role: Role, holds_one: bool) -> bool {
    is_admin(role) || holds_one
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

fn source_blocked(perms: &UserPermissions, id: i64) -> bool {
    perms.field_sources.get(&id) == Some(&FieldSourceState::Blocked)
}

enum DatabaseAction {
    Browse,
    Author,
    WriteSql,
}

fn permits_database(role: Role, perms: &UserPermissions, id: i64, action: DatabaseAction) -> bool {
    if source_blocked(perms, id) {
        return false;
    }
    // On protected sources the store includes only reviewed all-field grants.
    is_admin(role)
        || perms.databases.iter().any(|grant| {
            grant.project_id == id
                && grant.is_active
                && match action {
                    DatabaseAction::Browse | DatabaseAction::Author => true,
                    DatabaseAction::WriteSql => !grant.builder_only,
                }
        })
}

/// Structured questions require an authoring grant even if browsing expands.
pub(crate) fn authors_questions(role: Role, perms: &UserPermissions, id: i64) -> bool {
    permits_database(role, perms, id, DatabaseAction::Author)
}

/// Includes row sources, filter queries and free-form calculated columns.
pub(crate) fn writes_sql(role: Role, perms: &UserPermissions, id: i64) -> bool {
    permits_database(role, perms, id, DatabaseAction::WriteSql)
}

/// A saved stage can contain an expression even when the outer stage has none.
pub(crate) fn structured(def: &BuilderDef) -> bool {
    std::iter::successors(Some(def), |stage| stage.source.as_deref())
        .all(|stage| stage.computed.is_empty())
}

/// A builder card with an additional SQL source is edited as a whole.
/// Keep its definition with the stored query during appearance-only saves.
pub(crate) fn structured_card(def: Option<&BuilderDef>, has_rows: bool) -> bool {
    !has_rows && def.is_some_and(structured)
}

/// Whether the user uses the database `id`: what every explorer route and the
/// search of a database's tables ask.
pub fn uses_database(role: Role, perms: &UserPermissions, id: i64) -> bool {
    permits_database(role, perms, id, DatabaseAction::Browse)
}

#[cfg(test)]
mod tests {
    use bi_store::models::{DatabaseGrant, Folder};
    use sqlx::types::chrono::NaiveDateTime;

    use super::*;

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

    /// Grants on `folders`, and on `databases` that are on.
    fn perms(folders: &[i64], databases: &[i64]) -> UserPermissions {
        UserPermissions {
            folders: folders.to_vec(),
            field_sources: Default::default(),
            databases: databases
                .iter()
                .map(|&project_id| DatabaseGrant {
                    builder_only: false,
                    project_id,
                    is_active: true,
                })
                .collect(),
            build_folders: Vec::new(),
        }
    }

    #[test]
    fn blocked_source_overrides_admin_and_full_grants_until_reviewed() {
        use bi_store::models::FieldSourceState::{Blocked, Ready};

        let mut user = perms(&[], &[1, 2]);
        for (state, allowed) in [(Ready, true), (Blocked, false), (Ready, true)] {
            user.field_sources.insert(1, state);
            for (role, reader) in [
                (Role::Admin, Reader::Admin),
                (Role::Viewer, Reader::Builder),
            ] {
                assert_eq!(uses_database(role, &user, 1), allowed);
                assert_eq!(authors_questions(role, &user, 1), allowed);
                assert_eq!(writes_sql(role, &user, 1), allowed);
                assert_eq!(reads_sql(role, &user, reader, Some(1)), allowed);
                assert!(reads_sql(role, &user, reader, Some(2)));
            }
        }
        user.databases[0].builder_only = true;
        assert!(uses_database(Role::Viewer, &user, 1));
        assert!(!writes_sql(Role::Viewer, &user, 1));
        assert!(!reads_sql(Role::Viewer, &user, Reader::Builder, Some(1)));
        user.databases.clear();
        for (state, allowed) in [(Ready, true), (Blocked, false)] {
            user.field_sources.insert(1, state);
            assert_eq!(uses_database(Role::Admin, &user, 1), allowed);
            assert_eq!(writes_sql(Role::Admin, &user, 1), allowed);
            assert_eq!(
                reads_sql(Role::Admin, &user, Reader::Admin, Some(1)),
                allowed
            );
            assert!(reads_sql(Role::Admin, &user, Reader::Admin, None));
            assert!(!uses_database(Role::Viewer, &user, 1));
            assert!(!writes_sql(Role::Viewer, &user, 1));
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
    fn using_a_database_takes_a_grant_on_it_and_nothing_of_folders() {
        let folders_only = perms(&[1, 6], &[]);
        assert!(!uses_database(Role::Viewer, &folders_only, 1));
        let mut user = perms(&[], &[1, 2]);
        user.databases[1].is_active = false;
        assert!(uses_database(Role::Viewer, &user, 1));
        assert!(!uses_database(Role::Viewer, &user, 2));
        assert!(!uses_database(Role::Viewer, &user, 3));
        assert!(uses_database(Role::Admin, &folders_only, 2));
    }

    /// What a role's grants give: folders seen, and of those the ones built in.
    fn building(folders: &[i64], build: &[i64]) -> UserPermissions {
        UserPermissions {
            build_folders: build.to_vec(),
            ..perms(folders, &[])
        }
    }

    #[test]
    fn building_is_inherited_as_seeing_is() {
        // Granted folders, build grants, folders built in.
        type Case<'a> = (&'a [i64], &'a [i64], &'a [i64]);
        let cases: [Case; 6] = [
            (&[], &[], &[]),
            // Seeing alone builds nowhere.
            (&[1], &[], &[]),
            (&[2], &[2], &[2, 4, 5]),
            // View on the whole project, build on a branch of it.
            (&[1, 4], &[4], &[4, 5]),
            (&[3, 5], &[3, 5], &[3, 5]),
            (&[1, 6], &[1, 7], &[1, 2, 3, 4, 5, 7]),
        ];
        for (granted, build, built) in cases {
            let access = FolderAccess::new(Role::Viewer, &building(granted, build), &tree());
            let found: Vec<i64> = (1..=7).filter(|&id| access.builds(id)).collect();
            assert_eq!(found, built, "build {build:?}");
            assert_eq!(access.builds_somewhere(), !built.is_empty());
        }
        let admin = FolderAccess::new(Role::Admin, &perms(&[], &[]), &tree());
        assert!((1..=7).all(|id| admin.builds(id)) && admin.builds_somewhere());
    }

    #[test]
    fn a_builder_reads_as_one_only_where_they_build() {
        let access = FolderAccess::new(Role::Viewer, &building(&[1], &[2]), &tree());
        assert_eq!(reader(Role::Viewer, &access, 4), Reader::Builder);
        assert_eq!(reader(Role::Viewer, &access, 3), Reader::Viewer);
        let admin = FolderAccess::new(Role::Admin, &perms(&[], &[]), &tree());
        assert_eq!(reader(Role::Admin, &admin, 3), Reader::Admin);
    }

    #[test]
    fn sql_is_read_by_the_admin_and_by_a_builder_who_uses_its_database() {
        let mut user = perms(&[], &[1, 2]);
        user.databases[1].is_active = false;
        for (reader, database, read) in [
            (Reader::Admin, Some(9), true),
            (Reader::Admin, None, true),
            (Reader::Builder, Some(1), true),
            (Reader::Builder, Some(2), false),
            (Reader::Builder, Some(3), false),
            (Reader::Builder, None, false),
            (Reader::Viewer, Some(1), false),
        ] {
            let role = if reader == Reader::Admin {
                Role::Admin
            } else {
                Role::Viewer
            };
            assert_eq!(
                reads_sql(role, &user, reader, database),
                read,
                "{reader:?} {database:?}"
            );
        }
    }

    /// Listing who sees a folder agrees with each user's own view of it.
    #[test]
    fn the_viewers_of_a_folder_are_those_whose_view_has_it() {
        let tree = tree();
        for folder in 1..=7 {
            let showing = grants_that_show(&tree, folder);
            for granted in (1..=7).map(|id| [id]) {
                let access = FolderAccess::new(Role::Viewer, &perms(&granted, &[]), &tree);
                let holds = showing.contains(&granted[0]);
                assert_eq!(
                    sees_holding(Role::Viewer, holds),
                    access.sees(folder),
                    "folder {folder}, granted {granted:?}"
                );
            }
        }
        assert!(sees_holding(Role::Admin, false));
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
