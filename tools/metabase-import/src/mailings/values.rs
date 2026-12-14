//! The filter values a subscription sends with, as a report keeps them: by
//! mijhar filter name, with Metabase's rolling dates as relative ones.

use bi_store::decimal::Decimal;
use bi_store::json_fields::{DashboardFilter, FilterKind, PublicFilters};
use serde_json::Value;

use crate::classify::RangeEnd;
use crate::export::Parameter;

use super::board::Link;
use super::export::ParameterValue;

/// The furthest back a relative date may reach: `@day:N` and `@month:N`.
const MAX_DAYS: u32 = 366;
const MAX_MONTHS: u32 = 24;

/// The values of every Metabase filter the subscription sets, or that has a
/// default Metabase would send with it, and the names of those that cannot
/// be carried over.
pub(super) fn apply(
    parameters: &[Parameter],
    chosen: &[ParameterValue],
    links: &[Link],
    filters: &[DashboardFilter],
) -> (PublicFilters, Vec<String>) {
    let mut values = PublicFilters::default();
    let mut lost = Vec::new();
    for parameter in parameters {
        let value = chosen
            .iter()
            .find(|c| c.id == parameter.id && !c.value.is_null())
            .map_or(&parameter.default, |c| &c.value);
        let texts = texts(value);
        if texts.is_empty() {
            continue;
        }
        let linked: Vec<(&Link, &DashboardFilter)> = links
            .iter()
            .filter(|link| link.parameter == parameter.id)
            .filter_map(|link| Some((link, filters.iter().find(|f| f.name == link.filter)?)))
            .collect();
        let kind = parameter.kind.as_deref().unwrap_or_default();
        let set = set_values(kind, &texts, &linked);
        match set {
            Some(set) => values.0.extend(set),
            None => lost.push(
                parameter
                    .name
                    .clone()
                    .unwrap_or_else(|| parameter.id.clone()),
            ),
        }
    }
    (values, lost)
}

/// A value as texts; an empty one sets nothing.
fn texts(value: &Value) -> Vec<String> {
    let one = |value: &Value| match value {
        Value::String(text) => Some(text.clone()),
        Value::Number(number) => Some(number.to_string()),
        Value::Bool(flag) => Some(flag.to_string()),
        _ => None,
    };
    let list = match value {
        Value::Array(items) => items.iter().filter_map(one).collect(),
        other => one(other).into_iter().collect::<Vec<_>>(),
    };
    list.into_iter().filter(|text| !text.is_empty()).collect()
}

/// What one Metabase filter sets, or `None` when some part of it cannot be
/// said: half a range would show other numbers than Metabase did.
fn set_values(
    kind: &str,
    texts: &[String],
    linked: &[(&Link, &DashboardFilter)],
) -> Option<Vec<(String, Vec<String>)>> {
    if linked.is_empty() {
        return None;
    }
    if linked.iter().any(|(link, _)| link.end.is_some()) {
        let [text] = texts else { return None };
        let (from, to) = range(text)?;
        let mut out = Vec::new();
        for (link, filter) in linked {
            let end = match link.end {
                Some(RangeEnd::From) => &from,
                Some(RangeEnd::To) => &to,
                None => return None,
            };
            if let Some(date) = end {
                out.push((filter.name.clone(), vec![date.clone()]));
            }
        }
        return Some(out);
    }
    linked
        .iter()
        .map(|(_, filter)| Some((filter.name.clone(), fit(kind, texts, filter)?)))
        .collect()
}

/// The values as `filter` takes them, by the rules a run applies.
fn fit(kind: &str, texts: &[String], filter: &DashboardFilter) -> Option<Vec<String>> {
    if !filter.multiple && texts.len() > 1 {
        return None;
    }
    let one = |text: &String| match filter.kind {
        FilterKind::Date => date(kind, text),
        FilterKind::Number => Decimal::parse(text).map(|_| text.clone()),
        FilterKind::Text => Some(text.clone()),
    };
    let fitted: Vec<String> = texts.iter().map(one).collect::<Option<_>>()?;
    let allowed =
        |v: &String| filter.allowed_values.is_empty() || filter.allowed_values.contains(v);
    fitted.iter().all(allowed).then_some(fitted)
}

/// One date for a filter that takes one. A month filter takes any day of
/// its month.
fn date(kind: &str, text: &str) -> Option<String> {
    if kind == "date/month-year" {
        return match text {
            "thismonth" => Some("@month:0".to_owned()),
            "lastmonth" | "past1months" => Some("@month:1".to_owned()),
            month => Some(format!("{month}-01")).filter(|day| is_date(day)),
        };
    }
    match text {
        "today" | "thisday" => Some("@day:0".to_owned()),
        "yesterday" | "past1days" => Some("@day:1".to_owned()),
        day => is_date(day).then(|| day.to_owned()),
    }
}

type Ends = (Option<String>, Option<String>);

/// A Metabase period as its first and last day. Weeks, quarters, years and
/// periods ahead have no relative date in mijhar.
fn range(text: &str) -> Option<Ends> {
    let both = |from: &str, to: &str| Some((Some(from.to_owned()), Some(to.to_owned())));
    match text {
        "today" | "thisday" => return both("@day:0", "@day:0"),
        "yesterday" => return both("@day:1", "@day:1"),
        "thismonth" => return both("@month:0", "@day:0"),
        "lastmonth" => return both("@month:1", "@month_end:1"),
        _ => {}
    }
    if let Some((from, to)) = text.split_once('~')
        && !text.starts_with("past")
    {
        let end = |day: &str| match day {
            "" => Some(None),
            day => is_date(day).then(|| Some(day.to_owned())),
        };
        return Some((end(from)?, end(to)?)).filter(|ends| *ends != (None, None));
    }
    if let Some(past) = text.strip_prefix("past") {
        return rolling(past);
    }
    is_date(text).then(|| (Some(text.to_owned()), Some(text.to_owned())))
}

/// `7days` or `7days~` and the same in months: the whole units before this
/// one, and with `~` this one too.
fn rolling(past: &str) -> Option<Ends> {
    let (past, current) = match past.strip_suffix('~') {
        Some(rest) => (rest, true),
        None => (past, false),
    };
    let digits = past.find(|c: char| !c.is_ascii_digit())?;
    let (count, unit) = past.split_at(digits);
    let count: u32 = count.parse().ok().filter(|n| *n > 0)?;
    let (from, to) = match unit {
        "days" if count <= MAX_DAYS => (format!("@day:{count}"), "@day:1"),
        "months" if count <= MAX_MONTHS => (format!("@month:{count}"), "@month_end:1"),
        _ => return None,
    };
    let to = if current { "@day:0" } else { to };
    Some((Some(from), Some(to.to_owned())))
}

/// `YYYY-MM-DD` with a month and a day that could exist.
fn is_date(text: &str) -> bool {
    let mut parts = text.split('-');
    let mut part = |length: usize, most: u32| {
        parts.next().is_some_and(|p| {
            p.len() == length
                && p.bytes().all(|b| b.is_ascii_digit())
                && p.parse::<u32>().is_ok_and(|n| (1..=most).contains(&n))
        })
    };
    part(4, 9999) && part(2, 12) && part(2, 31) && parts.next().is_none()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn periods_become_two_days() {
        let cases = [
            ("past7days", Some(("@day:7", "@day:1"))),
            ("past30days~", Some(("@day:30", "@day:0"))),
            ("past1months", Some(("@month:1", "@month_end:1"))),
            ("past3months~", Some(("@month:3", "@day:0"))),
            ("thismonth", Some(("@month:0", "@day:0"))),
            ("yesterday", Some(("@day:1", "@day:1"))),
            ("2026-01-01~2026-01-31", Some(("2026-01-01", "2026-01-31"))),
            ("2026-02-03", Some(("2026-02-03", "2026-02-03"))),
            ("past2weeks", None),
            ("past400days", None),
            ("next7days", None),
            ("thisyear", None),
            ("Q1-2026", None),
            ("~", None),
            ("2026-13-01~", None),
        ];
        for (text, expected) in cases {
            let ends = expected.map(|(a, b)| (Some(a.to_owned()), Some(b.to_owned())));
            assert_eq!(range(text), ends, "{text}");
        }
        assert_eq!(
            range("~2026-01-31"),
            Some((None, Some("2026-01-31".to_owned())))
        );
    }

    fn filter(name: &str, kind: FilterKind) -> DashboardFilter {
        DashboardFilter {
            name: name.to_owned(),
            label: name.to_owned(),
            kind,
            multiple: false,
            allowed_values: Vec::new(),
            default_values: Vec::new(),
            values_query: None,
            range_to: None,
        }
    }

    fn link(parameter: &str, filter: &str, end: Option<RangeEnd>) -> Link {
        Link {
            filter: filter.to_owned(),
            parameter: parameter.to_owned(),
            end,
        }
    }

    #[test]
    fn chosen_values_win_over_defaults_and_what_does_not_fit_is_named() {
        let parameters: Vec<Parameter> = serde_json::from_value(json!([
            {"id": "d", "name": "Period", "type": "date/range", "default": "past7days"},
            {"id": "m", "name": "Month", "type": "date/month-year"},
            {"id": "c", "name": "City", "type": "string/=", "default": ["Jeddah"]},
            {"id": "n", "name": "Count", "type": "number/="},
            {"id": "x", "name": "Unbound", "type": "string/="},
            {"id": "e", "name": "Empty", "type": "string/="}
        ]))
        .unwrap();
        let chosen: Vec<ParameterValue> = serde_json::from_value(json!([
            {"id": "m", "value": "2026-03"},
            {"id": "c", "value": ["Riyadh"]},
            {"id": "n", "value": ["1", "2"]},
            {"id": "x", "value": "y"},
            {"id": "e", "value": []}
        ]))
        .unwrap();
        let links = [
            link("d", "from", Some(RangeEnd::From)),
            link("d", "to", Some(RangeEnd::To)),
            link("m", "month", None),
            link("c", "city", None),
            link("n", "count", None),
        ];
        let filters = [
            filter("from", FilterKind::Date),
            filter("to", FilterKind::Date),
            filter("month", FilterKind::Date),
            filter("city", FilterKind::Text),
            filter("count", FilterKind::Number),
        ];
        let (values, lost) = apply(&parameters, &chosen, &links, &filters);
        let expected = [
            ("city", "Riyadh"),
            ("from", "@day:7"),
            ("month", "2026-03-01"),
            ("to", "@day:1"),
        ]
        .map(|(name, value)| (name.to_owned(), vec![value.to_owned()]));
        assert_eq!(values.0, expected.into());
        assert_eq!(lost, ["Count", "Unbound"]);
    }

    #[test]
    fn a_value_outside_the_allowed_list_is_not_sent() {
        let city = DashboardFilter {
            allowed_values: vec!["Riyadh".to_owned()],
            ..filter("city", FilterKind::Text)
        };
        assert_eq!(
            fit("string/=", &["Riyadh".to_owned()], &city),
            Some(vec!["Riyadh".to_owned()])
        );
        assert_eq!(fit("string/=", &["Tabuk".to_owned()], &city), None);
    }
}
