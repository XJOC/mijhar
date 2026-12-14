//! A dashboard's initial selection. Only concrete values that the filter can
//! represent on a round trip through the address bar may be stored here.

use sqlx::types::chrono::NaiveDate;

use crate::decimal::Decimal;
use crate::json_fields::{DashboardFilter, FilterKind};

// The template accepts at most 100 binds for a list variable. Bound the
// additional payload of imported defaults even for open text filters.
pub const MAX_DEFAULT_VALUES: usize = 100;
const MAX_DEFAULT_BYTES: usize = 4096;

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
        if value.is_empty()
            || value.trim() != value
            || value.starts_with('@')
            || value.contains(char::is_control)
        {
            return false;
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
        }
    }

    #[test]
    fn initial_values_must_fit_the_kind_source_and_selection_size() {
        let date = filter(FilterKind::Date);
        assert!(date.accepts_defaults(&["2024-02-29".into()]));
        for day in ["2025-02-29", "2024-2-01", "today", "@day:1", "0000-01-01"] {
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
