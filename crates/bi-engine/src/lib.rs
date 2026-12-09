//! Query engine: templates, the SQL guard, read limits and execution against
//! project databases. This crate knows nothing about HTTP.

pub mod csv;
pub mod error;
pub mod executor;
pub mod explorer;
pub mod guard;
pub mod json;
pub mod limits;
#[cfg(all(test, feature = "live-db"))]
mod log_probe;
mod mysql;
pub mod source;
pub mod template;

pub use error::EngineError;
