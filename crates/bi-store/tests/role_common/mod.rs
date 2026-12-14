//! Helpers the role tests share: a role's input, written briefly.
// Each test binary compiles this module but uses only some of its helpers.
#![allow(dead_code)]

use bi_store::repos::roles::{RoleDatabase, RoleFolder, RoleGrants, RoleInput};

pub fn role(name: &str, folders: Vec<RoleFolder>, databases: &[i64]) -> RoleInput {
    RoleInput {
        name: name.to_owned(),
        grants: grants(folders, databases),
    }
}

pub fn grants(folders: Vec<RoleFolder>, databases: &[i64]) -> RoleGrants {
    let databases = databases
        .iter()
        .map(|&project_id| RoleDatabase {
            builder_only: false,
            project_id,
        })
        .collect();
    RoleGrants { folders, databases }
}

pub fn see(folder_id: i64) -> RoleFolder {
    RoleFolder {
        folder_id,
        can_build: false,
    }
}

pub fn build(folder_id: i64) -> RoleFolder {
    RoleFolder {
        folder_id,
        can_build: true,
    }
}
