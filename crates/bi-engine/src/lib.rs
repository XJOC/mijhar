//! Query engine: templates, the SQL guard, read limits and execution against
//! project databases. This crate knows nothing about HTTP.

pub mod error;
pub mod guard;
mod mysql;
pub mod template;

pub use error::EngineError;
