//! `alerts.json` and `subscriptions.json`. `scripts/metabase-export.jq`
//! builds both in one shape from whichever API the Metabase has, so nothing
//! here knows the two apart. `deny_unknown_fields` makes a file that carries
//! anything else, a webhook address included, fail to read.

use std::path::Path;

use serde::Deserialize;
use serde_json::Value;

use crate::export::{ExportError, read_optional};

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Alert {
    pub(crate) id: i64,
    pub(crate) card_id: i64,
    /// `has_result`, `goal_above` or `goal_below`.
    pub(crate) condition: Option<String>,
    pub(crate) send_once: bool,
    pub(crate) channels: Vec<Channel>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Subscription {
    pub(crate) id: i64,
    pub(crate) name: Option<String>,
    /// `None` for an old pulse of questions that no dashboard holds.
    pub(crate) dashboard_id: Option<i64>,
    pub(crate) parameters: Vec<ParameterValue>,
    pub(crate) channels: Vec<Channel>,
    /// Metabase held the mail back when the results were empty.
    #[serde(default)]
    pub(crate) skip_if_empty: bool,
    /// A card of it came attached as CSV, or as Excel.
    #[serde(default)]
    pub(crate) csv: bool,
    #[serde(default)]
    pub(crate) xlsx: bool,
}

/// What the subscription sets one dashboard filter to.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct ParameterValue {
    pub(crate) id: String,
    #[serde(default)]
    pub(crate) value: Value,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Channel {
    /// `email`, `slack`, `http` and whatever Metabase adds.
    #[serde(rename = "type")]
    pub(crate) kind: String,
    /// Addresses, for an email channel only.
    pub(crate) recipients: Vec<String>,
    /// Recipients Metabase listed without an address.
    pub(crate) unresolved: usize,
    pub(crate) schedules: Vec<Schedule>,
}

/// A Quartz cron string from the newer API, or the four fields of the older.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Schedule {
    pub(crate) cron: Option<String>,
    pub(crate) every: Option<String>,
    pub(crate) hour: Option<i64>,
    pub(crate) day: Option<String>,
    pub(crate) frame: Option<String>,
}

/// The two files of an export; `None` for one made before the script saved
/// them.
#[derive(Debug, Default)]
pub(crate) struct Mailings {
    pub(crate) alerts: Vec<Alert>,
    pub(crate) subscriptions: Vec<Subscription>,
}

pub(crate) fn read(dir: &Path) -> Result<Option<Mailings>, ExportError> {
    let alerts: Option<Vec<Alert>> = read_optional(&dir.join("alerts.json"))?;
    let subscriptions: Option<Vec<Subscription>> = read_optional(&dir.join("subscriptions.json"))?;
    if alerts.is_none() && subscriptions.is_none() {
        return Ok(None);
    }
    Ok(Some(Mailings {
        alerts: alerts.unwrap_or_default(),
        subscriptions: subscriptions.unwrap_or_default(),
    }))
}
