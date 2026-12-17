//! Everything specific to MySQL and MariaDB. Nothing outside this folder
//! should know which engine it is talking to.

pub(crate) mod catalog;
pub(crate) mod dialect;
pub(crate) mod projection;
pub(crate) mod read;
pub(crate) mod session;
pub(crate) mod types;
