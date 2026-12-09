//! Application storage: the SQLite database, its migrations and repositories.

pub mod builder;
pub mod db;
mod decimal;
pub mod error;
pub mod json_fields;
pub mod models;
pub mod repos;
pub mod widget_rules;

pub use error::StoreError;
