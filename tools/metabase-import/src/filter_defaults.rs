//! Initial dashboard selections travel separately from the SQL. Keep one
//! Metabase parameter atomic even when it fills both ends of a period.

use bi_store::filter_defaults::{MAX_DEFAULT_VALUES, MAX_RELATIVE_DAYS, MAX_RELATIVE_MONTHS};
use bi_store::json_fields::{DashboardFilter, FilterKind};
use serde_json::Value;

use crate::classify::RangeEnd;
use crate::export::Parameter;
use crate::filter_values::{ValueNotes, text};

pub(crate) struct Binding<'a> {
    pub(crate) parameter: Option<&'a Parameter>,
    end: Option<RangeEnd>,
    mixed: bool,
}

impl<'a> Binding<'a> {
    pub(crate) fn new(parameter: Option<&'a Parameter>, end: Option<RangeEnd>) -> Self {
        Self {
            parameter,
            end,
            mixed: false,
        }
    }

    pub(crate) fn join(
        &mut self,
        other: Option<&'a Parameter>,
        end: Option<RangeEnd>,
        clash: bool,
    ) {
        // The established importer takes the first label and list. Applying
        // its default to a differently mapped card would change the answer.
        self.mixed |=
            clash || self.end != end || self.parameter.map(|p| &p.id) != other.map(|p| &p.id);
        self.parameter = self.parameter.or(other);
    }
}

pub(crate) fn apply(
    parameters: &[Parameter],
    bindings: &[Binding<'_>],
    filters: &mut [DashboardFilter],
    notes: &mut ValueNotes,
) {
    for p in parameters {
        let items = match &p.default {
            Value::Null => continue,
            Value::Array(items) if items.is_empty() => continue,
            Value::Array(items) => items.as_slice(),
            value => std::slice::from_ref(value),
        };
        let linked: Vec<_> = bindings
            .iter()
            .enumerate()
            .filter(|(_, binding)| binding.parameter.is_some_and(|b| b.id == p.id))
            .collect();
        let Some(first) = linked.first().and_then(|(i, _)| filters.get(*i)) else {
            notes
                .defaults
                .push(p.name.as_ref().unwrap_or(&p.id).clone());
            continue;
        };
        let title = p.name.as_ref().unwrap_or(&first.label).clone();
        let selected = selections(p, items, &linked, filters);
        if let Some(values) = selected {
            for ((i, _), initial) in linked.iter().zip(values) {
                filters[*i].default_values = initial;
            }
            notes.applied.push(title);
        } else {
            notes.defaults.push(title);
        }
    }
}

fn selections(
    parameter: &Parameter,
    items: &[Value],
    linked: &[(usize, &Binding<'_>)],
    filters: &[DashboardFilter],
) -> Option<Vec<Vec<String>>> {
    if items.len() > MAX_DEFAULT_VALUES || linked.iter().any(|(_, b)| b.mixed) {
        return None;
    }
    let kind = parameter.kind.as_deref()?;
    let source = parameter.values_source_type.as_deref();
    if !matches!(source, None | Some("static-list")) {
        return None;
    }
    let raw: Vec<_> = items.iter().map(text).collect::<Option<_>>()?;
    let both = |end| linked.iter().any(|(_, b)| b.end == Some(end));
    if kind == "date/range" && !(both(RangeEnd::From) && both(RangeEnd::To)) {
        return None;
    }
    linked
        .iter()
        .map(|&(i, binding)| {
            let filter = filters.get(i)?;
            if source.is_some() && filter.allowed_values.is_empty() {
                return None;
            }
            let values = convert(filter.kind, kind, binding.end, &raw)?;
            filter.accepts_defaults(&values).then_some(values)
        })
        .collect()
}

fn convert(
    kind: FilterKind,
    source: &str,
    end: Option<RangeEnd>,
    raw: &[String],
) -> Option<Vec<String>> {
    match (kind, source, end) {
        (FilterKind::Date, "date/range", Some(side)) => {
            let [period] = raw else { return None };
            range_end(period, side).map(|date| vec![date])
        }
        (FilterKind::Date, "date/month-year", None) => {
            let [month] = raw else { return None };
            Some(vec![format!("{month}-01")])
        }
        (FilterKind::Date, "date/single", None) if !raw.iter().any(|day| day.starts_with('@')) => {
            Some(raw.to_vec())
        }
        (FilterKind::Text, "category" | "string/=" | "id", None)
        | (FilterKind::Number, "category" | "number/=" | "id", None) => Some(raw.to_vec()),
        _ => None,
    }
}

fn range_end(period: &str, side: RangeEnd) -> Option<String> {
    let relative = match period {
        "today" | "thisday" => Some(("@day:0".to_owned(), "@day:0")),
        "yesterday" | "lastday" => Some(("@day:1".to_owned(), "@day:1")),
        "lastmonth" => Some(("@month:1".to_owned(), "@month_end:1")),
        // In Metabase the current month ends on its last day, which may
        // still be in the future. Mijhar cannot express that bound.
        value if !value.ends_with("months~") => value.strip_prefix("past").and_then(rolling),
        _ => None,
    };
    if let Some((from, to)) = relative {
        return Some(if side == RangeEnd::From {
            from
        } else {
            to.to_owned()
        });
    }

    let (from, to) = period.split_once('~').unwrap_or((period, period));
    if from > to || from.starts_with('@') || to.starts_with('@') {
        return None;
    }
    Some(if side == RangeEnd::From { from } else { to }.to_owned())
}

/// The two date values for a supported `past` period. Subscriptions have
/// historically used today for the end of a month in progress.
pub(crate) fn rolling(past: &str) -> Option<(String, &'static str)> {
    let (past, current) = past
        .strip_suffix('~')
        .map_or((past, false), |rest| (rest, true));
    let digits = past.find(|c: char| !c.is_ascii_digit())?;
    let (count, unit) = past.split_at(digits);
    let count: i64 = count.parse().ok().filter(|n| *n > 0)?;
    let (from, to) = match unit {
        "days" if count <= MAX_RELATIVE_DAYS => (format!("@day:{count}"), "@day:1"),
        "months" if count <= MAX_RELATIVE_MONTHS => (format!("@month:{count}"), "@month_end:1"),
        _ => return None,
    };
    Some((from, if current { "@day:0" } else { to }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn filter(kind: FilterKind) -> DashboardFilter {
        DashboardFilter {
            name: "state".into(),
            label: "State".into(),
            kind,
            multiple: kind == FilterKind::Text,
            allowed_values: vec![],
            default_values: vec![],
            range_to: None,
            values_query: None,
            depends_on: None,
        }
    }

    fn parameter(kind: &str, initial: Value) -> Parameter {
        serde_json::from_value(json!({"id":"p","name":"Selection","type":kind,"default":initial}))
            .unwrap()
    }

    #[test]
    fn a_period_is_imported_in_full_or_reported_once_without_either_end() {
        for (period, expected) in [
            ("2024-02-29~2024-03-03", Some(("2024-02-29", "2024-03-03"))),
            ("past30days", Some(("@day:30", "@day:1"))),
            ("past30days~", Some(("@day:30", "@day:0"))),
            ("past3months", Some(("@month:3", "@month_end:1"))),
            ("today", Some(("@day:0", "@day:0"))),
            ("yesterday", Some(("@day:1", "@day:1"))),
            ("lastmonth", Some(("@month:1", "@month_end:1"))),
            ("2023-02-29~2024-03-03", None),
            ("2025-02-10~2025-02-09", None),
            ("past3months~", None),
            ("thismonth", None),
            ("past2weeks", None),
            ("past367days", None),
            ("past25months", None),
            ("past0days", None),
            ("past30days-from-2years", None),
            ("next7days", None),
            ("@day:30~@day:1", None),
        ] {
            let p = parameter("date/range", json!(period));
            let bindings =
                [RangeEnd::From, RangeEnd::To].map(|end| Binding::new(Some(&p), Some(end)));
            let mut days = [filter(FilterKind::Date), filter(FilterKind::Date)];
            let mut notes = ValueNotes::default();
            apply(std::slice::from_ref(&p), &bindings, &mut days, &mut notes);
            if let Some((from, to)) = expected {
                assert_eq!(days[0].default_values, [from], "{period}");
                assert_eq!(days[1].default_values, [to], "{period}");
                assert_eq!(notes.applied, ["Selection"]);
            } else {
                assert!(days.iter().all(|d| d.default_values.is_empty()));
                assert_eq!(notes.defaults, ["Selection"]);
            }
        }
    }

    #[test]
    fn a_moving_period_requires_both_unrestricted_ends_with_matching_bindings() {
        let p = parameter("date/range", json!("past30days"));
        let ends = [RangeEnd::From, RangeEnd::To];
        for failure in ["missing", "different", "restricted"] {
            let mut bindings = ends.map(|end| Binding::new(Some(&p), Some(end)));
            let mut days = [filter(FilterKind::Date), filter(FilterKind::Date)];
            match failure {
                "missing" => bindings[1] = Binding::new(None, Some(RangeEnd::To)),
                "different" => bindings[1].join(None, Some(RangeEnd::To), false),
                _ => days[1].allowed_values = vec!["@day:1".into()],
            }
            let mut notes = ValueNotes::default();
            apply(std::slice::from_ref(&p), &bindings, &mut days, &mut notes);
            assert!(
                days.iter().all(|d| d.default_values.is_empty()),
                "{failure}"
            );
            assert_eq!(notes.defaults, ["Selection"]);
            assert!(notes.applied.is_empty());
        }
    }

    #[test]
    fn scalar_and_list_values_have_to_match_their_destination() {
        for (kind, source, value, expected) in [
            (FilterKind::Number, "number/=", json!(0), vec!["0"]),
            (
                FilterKind::Text,
                "category",
                json!(["a", "b"]),
                vec!["a", "b"],
            ),
            (FilterKind::Text, "string/=", json!(["a", null]), vec![]),
            (
                FilterKind::Date,
                "date/month-year",
                json!("2025-02"),
                vec!["2025-02-01"],
            ),
            (FilterKind::Date, "date/single", json!("today"), vec![]),
            (FilterKind::Date, "date/single", json!("@day:1"), vec![]),
        ] {
            let p = parameter(source, value);
            let bindings = [Binding::new(Some(&p), None)];
            let mut target = [filter(kind)];
            let mut notes = ValueNotes::default();
            apply(std::slice::from_ref(&p), &bindings, &mut target, &mut notes);
            assert_eq!(target[0].default_values, expected);
            assert_eq!(notes.defaults.is_empty(), !expected.is_empty());
        }
    }

    #[test]
    fn an_unmapped_default_is_still_reported() {
        let p = parameter("category", json!("x"));
        let mut notes = ValueNotes::default();
        apply(&[p], &[], &mut [], &mut notes);
        assert_eq!(notes.defaults, ["Selection"]);
    }

    #[test]
    fn a_variable_mapped_on_only_one_card_never_gets_a_default_on_both() {
        let p = parameter("string/=", json!(["a"]));
        let mut binding = Binding::new(Some(&p), None);
        binding.join(None, None, false);
        let mut target = [filter(FilterKind::Text)];
        let mut notes = ValueNotes::default();
        apply(
            std::slice::from_ref(&p),
            &[binding],
            &mut target,
            &mut notes,
        );
        assert!(target[0].default_values.is_empty());
        assert_eq!(notes.defaults, ["Selection"]);
    }
}
