//! Validation for dashboard defaults and the relative dates a run can resolve.

use sqlx::types::chrono::NaiveDate;

use crate::decimal::Decimal;
use crate::json_fields::{DashboardFilter, FilterKind};

// The template accepts at most 100 binds for a list variable. Bound the
// additional payload of imported defaults even for open text filters.
pub const MAX_DEFAULT_VALUES: usize = 100;
const MAX_DEFAULT_BYTES: usize = 4096;

pub const MAX_RELATIVE_DAYS: i64 = 366;
pub const MAX_RELATIVE_MONTHS: i64 = 24;

pub enum RelativeUnit {
    Day,
    Month,
    MonthEnd,
}

#[derive(Debug, PartialEq, Eq)]
pub struct BadRelative;

/// A leading `@` reserves the value for relative dates, even when malformed.
pub fn parse_relative(value: &str) -> Result<Option<(RelativeUnit, i64)>, BadRelative> {
    let Some(rest) = value.strip_prefix('@') else {
        return Ok(None);
    };
    let (unit, count) = rest.split_once(':').ok_or(BadRelative)?;
    if count.is_empty() || !count.bytes().all(|b| b.is_ascii_digit()) {
        return Err(BadRelative);
    }
    let count: i64 = count.parse().map_err(|_| BadRelative)?;
    let unit = match unit {
        "day" if count <= MAX_RELATIVE_DAYS => RelativeUnit::Day,
        "month" if count <= MAX_RELATIVE_MONTHS => RelativeUnit::Month,
        "month_end" if (1..=MAX_RELATIVE_MONTHS).contains(&count) => RelativeUnit::MonthEnd,
        _ => return Err(BadRelative),
    };
    Ok(Some((unit, count)))
}

impl DashboardFilter {
    pub fn accepts_defaults(&self, values: &[String]) -> bool {
        values.len() <= MAX_DEFAULT_VALUES
            && (self.multiple || values.len() <= 1)
            && values.iter().map(String::len).sum::<usize>() <= MAX_DEFAULT_BYTES
            && values.iter().enumerate().all(|(index, value)| {
                !values[..index].contains(value)
                    && (self.allowed_values.is_empty() || self.allowed_values.contains(value))
                    && self.accepts_default(value)
            })
    }

    fn accepts_default(&self, value: &str) -> bool {
        if value.is_empty() || value.trim() != value || value.contains(char::is_control) {
            return false;
        }
        if value.starts_with('@') {
            // A moving day cannot be checked against the same allowed list
            // after each run has turned it into a concrete day.
            return self.kind == FilterKind::Date
                && !self.multiple
                && self.allowed_values.is_empty()
                && self.values_query.is_none()
                && parse_relative(value).is_ok();
        }
        match self.kind {
            FilterKind::Text => {
                // On a typed list the box splits on either comma.
                !self.multiple
                    || self.values_query.is_some()
                    || !self.allowed_values.is_empty()
                    || !value.contains([',', '،'])
            }
            FilterKind::Number => {
                Decimal::parse(value).is_some() && value.parse::<f64>().is_ok_and(f64::is_finite)
            }
            FilterKind::Date => {
                value.len() == 10
                    && !value.starts_with("0000")
                    && NaiveDate::parse_from_str(value, "%Y-%m-%d")
                        .is_ok_and(|day| day.to_string() == value)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn filter(kind: FilterKind) -> DashboardFilter {
        DashboardFilter {
            kind,
            multiple: false,
            name: "status".into(),
            label: "Status".into(),
            allowed_values: vec![],
            default_values: vec![],
            range_to: None,
            values_query: None,
            depends_on: None,
        }
    }

    #[test]
    fn a_dashboard_filter_round_trips_with_or_without_a_parent() {
        use serde::Deserialize;

        let mut city = serde_json::json!({
            "name": "city",
            "label": "City",
            "kind": "text",
            "multiple": false,
            "allowed_values": [],
            "values_query": {"project_id": 1, "sql": "SELECT DISTINCT city FROM places"}
        });
        let independent = DashboardFilter::deserialize(&city).unwrap();
        assert_eq!(independent.depends_on, None);
        assert_eq!(serde_json::to_value(&independent).unwrap(), city);

        city["depends_on"] = "region".into();
        let linked = DashboardFilter::deserialize(&city).unwrap();
        assert_eq!(linked.depends_on.as_deref(), Some("region"));
        assert_eq!(serde_json::to_value(linked).unwrap(), city);

        city["depends_on"] = serde_json::Value::Null;
        assert_eq!(DashboardFilter::deserialize(&city).unwrap(), independent);

        city["depends_on"] = 1.into();
        assert!(DashboardFilter::deserialize(&city).is_err());
    }

    #[test]
    fn moving_defaults_require_an_unrestricted_single_date() {
        let mut date = filter(FilterKind::Date);
        for valid in [
            "@day:0",
            "@day:366",
            "@month:0",
            "@month:24",
            "@month_end:1",
            "@month_end:24",
        ] {
            assert!(date.accepts_defaults(&[valid.into()]), "{valid}");
        }
        for invalid in [
            "@day:367",
            "@day:-1",
            "@month:25",
            "@month_end:0",
            "@week:1",
            "@day:",
            "@day:1~",
        ] {
            assert!(!date.accepts_defaults(&[invalid.into()]), "{invalid}");
        }
        let moving = ["@day:1".into()];
        date.allowed_values = moving.to_vec();
        assert!(!date.accepts_defaults(&moving));
        date.allowed_values.clear();
        date.multiple = true;
        assert!(!date.accepts_defaults(&moving));
        assert!(!filter(FilterKind::Number).accepts_defaults(&moving));
        assert!(!filter(FilterKind::Text).accepts_defaults(&moving));
    }

    #[test]
    fn initial_values_must_fit_the_kind_source_and_selection_size() {
        let date = filter(FilterKind::Date);
        assert!(date.accepts_defaults(&["2024-02-29".into()]));
        for day in ["2025-02-29", "2024-2-01", "today", "0000-01-01"] {
            assert!(!date.accepts_defaults(&[day.into()]));
        }
        let number = filter(FilterKind::Number);
        assert!(number.accepts_defaults(&["-1.25".into()]));
        assert!(!number.accepts_defaults(&["NaN".into()]));
        let mut text = filter(FilterKind::Text);
        let pair = ["a".to_owned(), "b".to_owned()];
        assert!(!text.accepts_defaults(&pair));
        text.multiple = true;
        assert!(text.accepts_defaults(&pair));
        for bad in [" ", " bad", "@month:1", "a,b", "a،b"] {
            assert!(!text.accepts_defaults(&[bad.into()]));
        }
        assert!(!text.accepts_defaults(&["a".repeat(MAX_DEFAULT_BYTES + 1)]));
        assert!(!text.accepts_defaults(&["x".into(), "x".into()]));
        text.allowed_values = vec!["a".into()];
        assert!(!text.accepts_defaults(&pair));
    }
}
