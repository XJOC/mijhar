//! Structs behind the JSON columns. Unknown fields are rejected, so a stored
//! value that drifted from its struct surfaces as an error instead of being
//! read back as a silent default.

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::error::StoreError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FilterKind {
    Text,
    Number,
    Date,
}

/// One entry of `dashboards.filters_json`. `name` is unique within its dashboard.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DashboardFilter {
    pub name: String,
    pub label: String,
    pub kind: FilterKind,
    pub multiple: bool,
    pub allowed_values: Vec<String>,
}

/// `widgets.visual_config_json`: the columns on each axis, the columns shown
/// as riyal amounts, and the settings only some chart types read.
///
/// The settings from `kpi_mode` on are written only for the types that read
/// them (`chart_type` decides in the admin routes), and an absent one means
/// its default. They are left out of the JSON when absent, so a card saved
/// before they existed reads and writes back unchanged.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VisualConfig {
    pub x: Option<String>,
    pub y: Vec<String>,
    /// Widgets saved before plan 2.8 have no `money`, and read as none.
    #[serde(default)]
    pub money: Vec<String>,
    /// `kpi` only. Absent means `Single`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kpi_mode: Option<KpiMode>,
    /// `kpi`, `progress` and `gauge`. Absent means `Up`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub better: Option<Better>,
    /// `progress` only, and required there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub goal: Option<Goal>,
    /// `gauge` only, and required there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub range: Option<Range>,
    /// `combo` only, and required there: the `y` columns drawn as lines.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lines: Option<Vec<String>>,
    /// `combo` only. Absent means automatic: a second axis when the largest
    /// values of the series differ by more than ten times.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub second_axis: Option<bool>,
}

/// How a `kpi` card reads its rows: the first one, or a time series whose
/// last row is compared with the one before it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum KpiMode {
    Single,
    Series,
}

/// Which direction of change is good news.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Better {
    Up,
    Down,
}

/// What a `progress` card measures against: a fixed number, or a column of
/// the same row. Numbers are decimal text, as DECIMAL is everywhere in the
/// API, so a goal keeps its digits. Both forms at once match neither variant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged, deny_unknown_fields)]
pub enum Goal {
    Value { value: String },
    Column { column: String },
}

/// The scale of a `gauge`: its ends and the two cuts between its three bands.
/// Decimal text, like `Goal::Value`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Range {
    pub min: String,
    pub max: String,
    pub cuts: Vec<String>,
}

// Reported the way sqlx reports its own `Json<T>` columns, so a mismatch is
// an internal error and never the caller's fault.
pub(crate) fn encode<T: Serialize>(value: &T) -> Result<String, StoreError> {
    serde_json::to_string(value)
        .map_err(|err| StoreError::Database(sqlx::Error::Encode(err.into())))
}

pub(crate) fn decode<T: DeserializeOwned>(text: &str) -> Result<T, StoreError> {
    serde_json::from_str(text).map_err(|err| StoreError::Database(sqlx::Error::Decode(err.into())))
}
