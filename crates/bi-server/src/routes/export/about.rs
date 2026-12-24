//! The first sheet of a dashboard workbook, "عن الملف".

use bi_engine::xlsx::{Overview, OverviewRow};
use bi_store::json_fields::DashboardFilter;
use bi_store::models::User;
use sqlx::types::chrono::Utc;

use super::cards::{Done, Line};
use super::words;
use crate::query::filters::FilterValues;

pub(super) fn overview(
    title: &str,
    user: &User,
    defined: &[DashboardFilter],
    values: &FilterValues,
    lines: &[Line],
    left_out: usize,
) -> Overview {
    Overview {
        title: title.to_owned(),
        facts: vec![
            (
                words::EXPORTED_AT.to_owned(),
                Utc::now().format("%Y-%m-%d %H:%M UTC").to_string(),
            ),
            (
                words::EXPORTED_BY.to_owned(),
                who(&user.name, &user.email).to_owned(),
            ),
            (words::FILTERS.to_owned(), filter_text(defined, values)),
        ],
        head: words::HEAD.map(str::to_owned),
        rows: lines.iter().map(row).collect(),
        footnote: words::left_out(left_out),
    }
}

/// A user's name, or their email when the account has no name.
fn who<'a>(name: &'a str, email: &'a str) -> &'a str {
    if name.trim().is_empty() { email } else { name }
}

/// One line per card, in sheet order: the sheet it has, or why it has none.
fn row(line: &Line) -> OverviewRow {
    let tab = line
        .card
        .tab
        .clone()
        .unwrap_or_else(|| words::NO_TAB.to_owned());
    match &line.done {
        Done::Sheet {
            name,
            rows,
            truncated,
        } => OverviewRow {
            sheet: name.clone(),
            tab,
            rows: Some(*rows),
            note: if *truncated {
                words::cut_note(*rows)
            } else {
                String::new()
            },
        },
        Done::Failed { code } => OverviewRow {
            sheet: line.card.title.clone(),
            tab,
            rows: None,
            note: words::failure_note(code).to_owned(),
        },
    }
}

/// "المدينة: الرياض، جدة؛ الحالة: مدفوع", in the order the dashboard defines
/// its filters; a filter with no value is not named.
fn filter_text(defined: &[DashboardFilter], values: &FilterValues) -> String {
    let parts: Vec<String> = defined
        .iter()
        .filter_map(|filter| {
            let chosen: Vec<&str> = values
                .get(&filter.name)?
                .iter()
                .map(String::as_str)
                .filter(|value| !value.is_empty())
                .collect();
            (!chosen.is_empty()).then(|| format!("{}: {}", filter.label, chosen.join("، ")))
        })
        .collect();
    if parts.is_empty() {
        words::NO_FILTERS.to_owned()
    } else {
        parts.join("؛ ")
    }
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::FilterKind;

    use super::*;

    fn filter(name: &str, label: &str) -> DashboardFilter {
        DashboardFilter {
            name: name.to_owned(),
            label: label.to_owned(),
            kind: FilterKind::Text,
            multiple: true,
            allowed_values: Vec::new(),
            default_values: Vec::new(),
            values_query: None,
            range_to: None,
            depends_on: None,
        }
    }

    #[test]
    fn a_user_without_a_name_is_named_by_email() {
        assert_eq!(who("بدر", "b@x.com"), "بدر");
        assert_eq!(who("  ", "b@x.com"), "b@x.com");
    }

    #[test]
    fn filters_read_as_label_and_values_in_the_dashboards_order() {
        let defined = [
            filter("city", "المدينة"),
            filter("status", "الحالة"),
            filter("x", "س"),
        ];
        let mut values = FilterValues::new();
        values.insert("status".into(), vec!["paid".into()]);
        values.insert("city".into(), vec!["الرياض".into(), "جدة".into()]);
        values.insert("x".into(), vec![String::new()]);
        assert_eq!(
            filter_text(&defined, &values),
            "المدينة: الرياض، جدة؛ الحالة: paid"
        );
        assert_eq!(filter_text(&defined, &FilterValues::new()), "بلا فلاتر");
    }
}
