//! Helpers the role tests share: a role's input, written briefly.
#![allow(dead_code)]

use bi_store::repos::roles::{RoleFolder, RoleInput, RoleProject};

pub fn role(name: &str, projects: Vec<RoleProject>, folders: Vec<RoleFolder>) -> RoleInput {
    RoleInput {
        name: name.to_owned(),
        projects,
        folders,
    }
}

/// A project row that shows the project and nothing more.
pub fn on(project_id: i64) -> RoleProject {
    RoleProject {
        project_id,
        all_folders: false,
        can_browse_tables: false,
        can_build: false,
    }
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
