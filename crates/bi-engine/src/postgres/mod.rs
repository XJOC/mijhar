//! Everything specific to PostgreSQL. Nothing outside this folder should know
//! which engine it is talking to, except the `match` on `SourceKind` in
//! `source.rs`, the bind markers in `template.rs`, the guard's dialect and the
//! explorer's SQL.

pub(crate) mod catalog;
pub(crate) mod dialect;
pub(crate) mod read;
pub(crate) mod session;
pub(crate) mod temporal;
pub(crate) mod types;
