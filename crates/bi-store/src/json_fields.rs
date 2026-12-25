//! Structs behind the JSON columns. Unknown fields are rejected, so a stored
//! value that drifted from its struct surfaces as an error instead of being
//! read back as a silent default.

use std::collections::BTreeMap;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

use crate::error::StoreError;
use crate::models::ChartType;
pub use crate::table_columns::{TableColumn, shown_columns};

mod analytics;

pub use analytics::{
    BoardLink, BoardLinkFilter, PeriodComparison, PeriodConfig, PivotLevels, PivotMeasure,
};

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
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub default_values: Vec<String>,
    /// Where the filter's list of values comes from when a query supplies it.
    /// A filter saved before plan 2.17 has none, and is written back without
    /// the key.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub values_query: Option<ValuesQuery>,
    /// On a `date` filter: the name of the other `date` filter that ends the
    /// period this one starts. The two show as one period chip. A filter
    /// saved before plan 2.26 has none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub range_to: Option<String>,
    /// Unique name of the parent filter on the same dashboard.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub depends_on: Option<String>,
}

/// The SQL behind a filter's list of values, and the project it runs on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ValuesQuery {
    pub project_id: i64,
    pub sql: String,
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
    /// Required in `progress`. In `bar`, `line`, `area` and `combo` an
    /// optional line at a fixed value.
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
    /// Every type but `text` and `heading`. Absent means `Auto`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub click: Option<Click>,
    /// A second dimension, beside `x` and one `y`. Required in `pivot`, whose
    /// column labels are its values. In `bar`, `line` and `area` each of its
    /// values is a series.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub col_col: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub totals: Option<PivotTotals>,
    /// A flow starts at x and ends at target.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first_is_total: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_total: Option<bool>,
    /// Display only, for the page and for what pictures it: a message and a PDF. SQL, sorting,
    /// data files and drill keys keep the original names.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub table_columns: Vec<TableColumn>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub board_link: Option<BoardLink>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pivot_levels: Option<PivotLevels>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub period: Option<PeriodConfig>,
    /// `bar`, `area` and the columns of `combo`. Absent means side by side.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stack: Option<Stack>,
}

/// How the series of one category pile up.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Stack {
    Stacked,
    /// Each category as shares of its own total.
    Percent,
}

impl VisualConfig {
    /// What a card of `kind` does to the columns of its result: only a table
    /// shows these settings, and a card keeps them when its type changes.
    pub fn column_settings(&self, kind: ChartType) -> &[TableColumn] {
        if kind == ChartType::Table {
            &self.table_columns
        } else {
            &[]
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PivotTotals {
    pub rows: bool,
    pub cols: bool,
}

/// What clicking a mark does. `Off` turns both the board filter and the rows
/// page off for the card.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Click {
    Auto,
    Off,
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

/// `public_links.filters_json`: the filter values a public link runs its
/// cards with, by filter name, in the shape of `filters` in a run request.
/// Anything but an object of string lists fails to read.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct PublicFilters(pub BTreeMap<String, Vec<String>>);

/// `alerts.value_json`: which number of a card an alert watches. A card that
/// is itself a number (`kpi`, `progress`, `gauge`) has none to choose.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum AlertValue {
    Column(ColumnPick),
    Card(NoColumn),
}

/// A column of the card's result and how its rows become one number.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ColumnPick {
    pub column: String,
    pub pick: Pick,
}

/// The empty object `{}`: the card's own number is the value.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NoColumn {}

/// How the rows of a column become one number.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Pick {
    Last,
    Sum,
    Max,
    Min,
}

/// One entry of `report_runs.failed_widgets_json`: a card the report went
/// out without, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FailedWidget {
    pub widget_id: i64,
    pub code: String,
}

/// A period is two `date` filters that the viewer sees as one chip. Only one
/// pair may exist on a dashboard, and both halves take one plain date: a list
/// of allowed values, a values query or several values would not fit a chip
/// of two dates. The second half is a plain filter, so a chain of three
/// cannot form.
pub fn pairing_is_valid(filters: &[DashboardFilter]) -> bool {
    let mut pairs = filters.iter().filter(|filter| filter.range_to.is_some());
    let Some(start) = pairs.next() else {
        return true;
    };
    if pairs.next().is_some() {
        return false;
    }
    let is_half = |filter: &DashboardFilter| {
        filter.kind == FilterKind::Date
            && !filter.multiple
            && filter.allowed_values.is_empty()
            && filter.values_query.is_none()
    };
    let end = filters
        .iter()
        .find(|filter| Some(&filter.name) == start.range_to.as_ref());
    end.is_some_and(|end| end.name != start.name && end.range_to.is_none() && is_half(end))
        && is_half(start)
}

/// `base` with each filter of `added` whose name it lacks, after its own: how
/// the filters of a question join a dashboard's, and how a card's are copied to
/// the question it is saved as (`base` empty). Where the added ones no longer
/// pair into a period (the other end was not added, or there is one already),
/// they come without their `range_to`.
pub fn with_filters(base: &[DashboardFilter], added: &[DashboardFilter]) -> Vec<DashboardFilter> {
    let mut all = base.to_vec();
    let new = added
        .iter()
        .filter(|filter| !base.iter().any(|own| own.name == filter.name));
    // A dashboard's initial selection belongs to this placement, not the
    // shared question or a different dashboard that later places it.
    all.extend(new.cloned().map(|mut filter| {
        filter.default_values.clear();
        filter
    }));
    if !pairing_is_valid(&all) {
        for filter in all.iter_mut().skip(base.len()) {
            filter.range_to = None;
        }
    }
    all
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

    fn date(name: &str) -> DashboardFilter {
        DashboardFilter {
            name: name.to_owned(),
            label: name.to_owned(),
            kind: FilterKind::Date,
            multiple: false,
            allowed_values: Vec::new(),
            default_values: Vec::new(),
            values_query: None,
            range_to: None,
            depends_on: None,
        }
    }

    fn text(name: &str) -> DashboardFilter {
        DashboardFilter {
            kind: FilterKind::Text,
            depends_on: None,
            ..date(name)
        }
    }

    fn paired(name: &str, to: &str) -> DashboardFilter {
        DashboardFilter {
            range_to: Some(to.to_owned()),
            depends_on: None,
            ..date(name)
        }
    }

    #[test]
    fn only_the_destination_keeps_its_initial_selection() {
        let mut source = text("city");
        source.default_values = vec!["north".into()];
        let mut existing = text("category");
        existing.default_values = vec!["all".into()];
        let copied = with_filters(&[existing], &[source]);
        assert_eq!(copied[0].default_values, ["all"]);
        assert!(copied[1].default_values.is_empty());
        assert!(
            !serde_json::to_value(&copied[1])
                .unwrap()
                .as_object()
                .unwrap()
                .contains_key("default_values")
        );
    }

    #[test]
    fn a_period_is_one_date_filter_ended_by_another() {
        let to = date("to");
        assert!(pairing_is_valid(&[]));
        assert!(pairing_is_valid(&[date("from"), to.clone()]));
        assert!(pairing_is_valid(&[paired("from", "to"), to.clone()]));
        // The order on the dashboard does not matter.
        assert!(pairing_is_valid(&[
            text("city"),
            to.clone(),
            paired("from", "to")
        ]));

        let many = DashboardFilter {
            multiple: true,
            depends_on: None,
            ..date("to")
        };
        let listed = DashboardFilter {
            allowed_values: vec!["2026-01-01".to_owned()],
            default_values: Vec::new(),
            depends_on: None,
            ..date("to")
        };
        let queried = DashboardFilter {
            values_query: Some(query(1, "SELECT 1")),
            depends_on: None,
            ..date("to")
        };
        for bad in [
            // A name that is not on the dashboard, itself, or not a date.
            vec![paired("from", "gone")],
            vec![paired("from", "from")],
            vec![paired("from", "city"), text("city")],
            // Either half with several values, a list or a query.
            vec![paired("from", "to"), many.clone()],
            vec![paired("from", "to"), listed.clone()],
            vec![paired("from", "to"), queried.clone()],
            vec![
                DashboardFilter {
                    multiple: true,
                    depends_on: None,
                    ..paired("from", "to")
                },
                to.clone(),
            ],
            vec![
                DashboardFilter {
                    allowed_values: vec!["2026-01-01".to_owned()],
                    default_values: Vec::new(),
                    depends_on: None,
                    ..paired("from", "to")
                },
                to.clone(),
            ],
            // A second pair, a chain, and a pair that ends in itself.
            vec![paired("a", "b"), paired("c", "d"), date("b"), date("d")],
            vec![paired("a", "b"), paired("b", "c"), date("c")],
            vec![paired("a", "b"), paired("b", "a")],
            vec![paired("a", "b"), paired("c", "b"), date("b")],
        ] {
            assert!(!pairing_is_valid(&bad), "{bad:?}");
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
    fn a_range_end_round_trips_and_an_unknown_key_is_still_refused() {
        let with = OLD.replace("\"text\"", "\"date\"").replace(
            "\"allowed_values\":[]",
            "\"allowed_values\":[],\"range_to\":\"to\"",
        );
        let filter: DashboardFilter = serde_json::from_str(&with).unwrap();
        assert_eq!(filter.range_to.as_deref(), Some("to"));
        assert_eq!(serde_json::to_string(&filter).unwrap(), with);

        let unknown = OLD.replace("\"allowed_values\":[]", "\"allowed_values\":[],\"range\":1");
        assert!(serde_json::from_str::<DashboardFilter>(&unknown).is_err());
    }

    #[test]
    fn an_alert_value_is_empty_or_a_column_with_a_rule() {
        let none: AlertValue = serde_json::from_str("{}").unwrap();
        assert_eq!(none, AlertValue::Card(NoColumn {}));
        let column: AlertValue =
            serde_json::from_str(r#"{"column":"revenue","pick":"last"}"#).unwrap();
        assert_eq!(
            column,
            AlertValue::Column(ColumnPick {
                column: "revenue".to_owned(),
                pick: Pick::Last
            })
        );
        assert_eq!(serde_json::to_string(&none).unwrap(), "{}");
        for bad in [
            r#"{"column":"revenue"}"#,
            r#"{"pick":"sum"}"#,
            r#"{"column":"a","pick":"avg"}"#,
            r#"{"column":"a","pick":"sum","extra":1}"#,
            r#"{"extra":1}"#,
        ] {
            assert!(serde_json::from_str::<AlertValue>(bad).is_err(), "{bad}");
        }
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

    #[test]
    fn added_filters_join_by_name_and_keep_a_period_that_still_holds() {
        let names = |filters: &[DashboardFilter]| -> Vec<(String, Option<String>)> {
            filters
                .iter()
                .map(|f| (f.name.clone(), f.range_to.clone()))
                .collect()
        };
        let named = |name: &str, to: Option<&str>| (name.to_owned(), to.map(str::to_owned));
        let period = [paired("from", "to"), date("to")];

        // A name the base has keeps the base's definition.
        let joined = with_filters(&[text("from")], &period);
        assert_eq!(names(&joined), [named("from", None), named("to", None)]);
        assert_eq!(joined[0].kind, FilterKind::Text);
        let whole = with_filters(&[text("city")], &period);
        assert_eq!(
            names(&whole),
            [
                named("city", None),
                named("from", Some("to")),
                named("to", None)
            ]
        );
        // The other end is not there, or is no plain date.
        assert_eq!(
            names(&with_filters(&[], &[paired("from", "to")])),
            [named("from", None)]
        );
        assert_eq!(
            names(&with_filters(&[text("to")], &period)),
            [named("to", None), named("from", None)]
        );
        // A dashboard has one period; the added one is not a second.
        let own = [paired("start", "end"), date("end")];
        assert_eq!(
            names(&with_filters(&own, &period))[0],
            named("start", Some("end"))
        );
        assert!(
            with_filters(&own, &period)[2..]
                .iter()
                .all(|f| f.range_to.is_none())
        );
    }
}
