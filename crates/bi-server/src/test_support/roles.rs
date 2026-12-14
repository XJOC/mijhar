//! Roles and the people who hold them, stored straight through `bi-store`.

use bi_store::models::{Role, User};
use bi_store::repos::roles::{self, RoleDatabase, RoleFolder, RoleGrants, RoleInput};
use bi_store::repos::users;
use sqlx::SqlitePool;

use super::signed_in;

/// A role that grants `folders`, each as `(id, can_build)`, and the browsing
/// of `databases`. Returns its id.
pub async fn role(
    pool: &SqlitePool,
    name: &str,
    folders: &[(i64, bool)],
    databases: &[i64],
) -> i64 {
    let input = RoleInput {
        name: name.to_owned(),
        grants: grants(folders, databases),
    };
    roles::create(pool, &input).await.unwrap().id
}

fn grants(folders: &[(i64, bool)], databases: &[i64]) -> RoleGrants {
    RoleGrants {
        folders: folders
            .iter()
            .map(|&(folder_id, can_build)| RoleFolder {
                folder_id,
                can_build,
            })
            .collect(),
        databases: databases
            .iter()
            .map(|&project_id| RoleDatabase {
                builder_only: false,
                project_id,
            })
            .collect(),
    }
}

/// A signed-in viewer who holds `role_id`, and their `Cookie` header.
pub async fn holder(pool: &SqlitePool, email: &str, role_id: i64) -> (User, String) {
    let (user, cookie) = signed_in(pool, email, Role::Viewer, 3600).await.unwrap();
    let user = users::update(pool, user.id, role_id, true).await.unwrap();
    (user, cookie)
}
