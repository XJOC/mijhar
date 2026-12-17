//! Run against each disposable projection_race database with live-db.
#![cfg(test)]
#![cfg(feature = "live-db")]

#[path = "projection_drift/changes.rs"]
mod changes;
#[path = "projection_drift/setup.rs"]
mod setup;
#[path = "projection_drift/special.rs"]
mod special;
