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
    /// Where the filter's list of values comes from when a query supplies it.
    /// A filter saved before plan 2.17 has none, and is written back without
    /// the key.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub values_query: Option<ValuesQuery>,
}

/// The SQL behind a filter's list of values, and the project it runs on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ValuesQuery {
    pub project_id: i64,
    pub sql: String,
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

#[cfg(test)]
mod tests {
    use super::*;

    const OLD: &str =
        r#"{"name":"city","label":"City","kind":"text","multiple":false,"allowed_values":[]}"#;

    fn query(project_id: i64, sql: &str) -> ValuesQuery {
        ValuesQuery {
            project_id,
            sql: sql.to_owned(),
        }
    }

    #[test]
    fn a_filter_saved_before_the_query_existed_reads_without_one_and_is_written_as_it_was() {
        let filter: DashboardFilter = serde_json::from_str(OLD).unwrap();
        assert_eq!(filter.values_query, None);
        assert_eq!(serde_json::to_string(&filter).unwrap(), OLD);
    }

    #[test]
    fn a_values_query_round_trips_and_null_means_none() {
        let with = OLD.replace(
            "\"allowed_values\":[]",
            "\"allowed_values\":[],\"values_query\":{\"project_id\":2,\"sql\":\"SELECT 1\"}",
        );
        let filter: DashboardFilter = serde_json::from_str(&with).unwrap();
        assert_eq!(filter.values_query, Some(query(2, "SELECT 1")));
        assert_eq!(serde_json::to_string(&filter).unwrap(), with);

        let null = OLD.replace(
            "\"allowed_values\":[]",
            "\"allowed_values\":[],\"values_query\":null",
        );
        let filter: DashboardFilter = serde_json::from_str(&null).unwrap();
        assert_eq!(filter.values_query, None);
    }

    #[test]
    fn a_values_query_takes_exactly_a_project_and_sql() {
        for inner in [
            r#"{"project_id":2,"sql":"SELECT 1","limit":5}"#,
            r#"{"project_id":2}"#,
            r#"{"sql":"SELECT 1"}"#,
            r#"{"project_id":"2","sql":"SELECT 1"}"#,
        ] {
            assert!(
                serde_json::from_str::<ValuesQuery>(inner).is_err(),
                "{inner}"
            );
        }
    }
}
