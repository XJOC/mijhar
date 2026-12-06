//! Query engine: templates, the SQL guard, read limits and execution against
//! project databases. This crate knows nothing about HTTP.

pub mod error;

pub use error::EngineError;
