//! Run unchanged against both readers provisioned by scripts/test-db.sh.
#![cfg(test)]
#![cfg(feature = "live-db")]

mod live_projection {
    mod common;
    mod format;
    mod types;
}
