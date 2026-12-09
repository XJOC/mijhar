//! Alerts: the number a card gives, the rules that turn it into a state, and
//! the checks that run on a schedule and by hand.

mod draft;
mod email;
mod format;
#[cfg(test)]
#[cfg(feature = "live-db")]
mod live_tests;
mod machine;
mod measure;
mod notify;
mod run;
mod scan;
#[cfg(test)]
mod tests;
mod value;

pub use draft::{Preview, preview_draft, send_test};
pub use run::{Trigger, check};
pub use value::ValueError;

use bi_store::json_fields::{AlertValue, PublicFilters};
use bi_store::repos::alerts::{Alert, Op};

/// Why a check did not give a number or a message: the code written on the
/// alert and its event, and whether trying again later can help.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Failure {
    pub code: &'static str,
    pub retryable: bool,
}

/// What a check needs of an alert, so a saved one and a draft being tried
/// read the number the same way.
#[derive(Debug, Clone, Copy)]
pub struct Rule<'a> {
    pub op: Op,
    pub value: &'a AlertValue,
    pub filters: &'a PublicFilters,
}

impl<'a> Rule<'a> {
    pub fn of(alert: &'a Alert) -> Self {
        Self {
            op: alert.op,
            value: &alert.value,
            filters: &alert.filters,
        }
    }
}
