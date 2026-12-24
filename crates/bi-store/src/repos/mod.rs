//! Repositories return stored data as-is. Whether a user may see a record is
//! decided by the caller (`rbac.rs` in `bi-server`), not here.

pub mod alerts;
pub mod arrangement;
pub mod assistant;
pub mod catalog;
pub mod cleanup;
pub mod dashboards;
pub mod draft_import;
pub mod edit_reviews;
pub mod favorites;
pub mod folders;
pub mod locks;
pub mod logos;
pub mod permissions;
pub mod projects;
pub mod public_links;
pub mod query_logs;
pub mod questions;
pub mod recent_views;
pub mod reports;
pub mod roles;
pub mod schema_labels;
pub mod search;
pub mod sessions;
pub mod settings;
pub mod tabs;
pub mod trash;
pub mod tree;
pub mod users;
pub mod widgets;
