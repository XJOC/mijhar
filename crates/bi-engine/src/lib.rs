//! Query engine: templates, the SQL guard, read limits and execution against
//! project databases. This crate knows nothing about HTTP.

pub mod csv;
mod dialect;
pub mod drill;
pub mod error;
pub mod executor;
pub mod explorer;
pub mod guard;
pub mod json;
pub mod limits;
#[cfg(all(test, any(feature = "live-db", feature = "live-postgres")))]
mod log_probe;
mod mysql;
mod postgres;
pub mod source;
mod sqlite;
pub mod template;
pub mod xlsx;

pub use error::EngineError;
