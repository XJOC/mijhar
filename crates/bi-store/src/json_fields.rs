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

/// `widgets.visual_config_json`: the columns on each axis, and the columns
/// shown as riyal amounts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct VisualConfig {
    pub x: Option<String>,
    pub y: Vec<String>,
    /// Widgets saved before plan 2.8 have no `money`, and read as none.
    #[serde(default)]
    pub money: Vec<String>,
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
