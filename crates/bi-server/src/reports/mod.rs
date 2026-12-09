//! Scheduled reports: a dashboard's cards read one row at a time into small
//! fixed shapes, written once into a message, and sent to each recipient who
//! may still see them.

mod blocks;
mod compose;
mod draft;
mod email;
mod gather;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;
mod load;
mod rows;
mod run;
#[cfg(test)]
mod tests;

pub use draft::{how_it_arrived, preview_draft, send_test};
pub(crate) use load::{Loaded, load};
pub(crate) use run::{begin, execute};
