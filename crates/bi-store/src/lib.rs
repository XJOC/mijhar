//! Application storage: the SQLite database, its migrations and repositories.

pub mod db;
pub mod error;

pub use error::StoreError;
