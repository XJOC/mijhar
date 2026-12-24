use serde::{Deserialize, Serialize};

use crate::builder::MeasureFn;

/// The mark supplies the value of `target`. Only explicitly mapped filters accompany it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BoardLink {
    pub dashboard_id: i64,
    pub column: String,
    pub target: String,
    pub filters: Vec<BoardLinkFilter>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BoardLinkFilter {
    pub source: String,
    pub target: String,
}

/// Row levels follow `x` in builder order. The selected measure stays in `y[0]`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PivotLevels {
    pub children: Vec<String>,
    pub measures: Vec<PivotMeasure>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PivotMeasure {
    #[serde(rename = "as")]
    pub alias: String,
    #[serde(rename = "fn")]
    pub func: MeasureFn,
}

/// `from` and `to` name dashboard filters. Stored coverage includes both civil dates.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PeriodConfig {
    pub from: String,
    pub to: String,
    pub time_zone: String,
    pub coverage_start: String,
    pub coverage_end: String,
    pub comparison: PeriodComparison,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom_start: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PeriodComparison {
    Previous,
    Year,
    Custom,
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use crate::builder::MeasureFn;
    use crate::json_fields::{PeriodComparison, VisualConfig, decode, encode};

    fn round_trip(raw: &Value) -> VisualConfig {
        let visual: VisualConfig = decode(&raw.to_string()).unwrap();
        let saved = encode(&visual).unwrap();
        assert_eq!(serde_json::from_str::<Value>(&saved).unwrap(), *raw);
        visual
    }

    fn rejects_extra(raw: &Value, path: &str, key: &str) {
        let mut changed = raw.clone();
        changed.pointer_mut(path).unwrap()[key] = "unexpected".into();
        let result = decode::<VisualConfig>(&changed.to_string());
        assert!(result.is_err(), "{changed}");
    }

    #[test]
    fn legacy_visuals_do_not_acquire_analytics_keys() {
        let flat = r#"{"x":"city","y":["sales"],"money":[],"col_col":"channel"}"#;
        let visual: VisualConfig = decode(flat).unwrap();
        assert_eq!(encode(&visual).unwrap(), flat);
        let mut nullable: Value = serde_json::from_str(flat).unwrap();
        rejects_extra(&nullable, "", "boardLink");
        for key in ["board_link", "pivot_levels", "period"] {
            nullable[key] = Value::Null;
        }
        let restored: VisualConfig = decode(&nullable.to_string()).unwrap();
        assert_eq!(restored, visual);
    }

    #[test]
    fn board_links_preserve_explicit_mappings_only() {
        let mut raw = json!({
            "x": "city", "y": ["sales"], "money": [],
            "board_link": {
                "dashboard_id": 7, "column": "city", "target": "delivery_city",
                "filters": [{"source": "month", "target": "order_month"}]
            }
        });
        let link = round_trip(&raw).board_link.unwrap();
        assert_eq!(link.filters[0].target, "order_month");
        rejects_extra(&raw, "/board_link", "url");
        rejects_extra(&raw, "/board_link/filters/0", "value");
        raw["board_link"]["filters"] = json!([]);
        assert!(round_trip(&raw).board_link.unwrap().filters.is_empty());
        raw["board_link"]["filters"] = Value::Null;
        assert!(decode::<VisualConfig>(&raw.to_string()).is_err());
    }

    #[test]
    fn pivot_levels_keep_the_builder_keys_and_order() {
        let mut raw = json!({
            "x": "region", "y": ["sales"], "money": ["sales"], "click": "off",
            "col_col": "channel", "pivot_levels": {
                "children": ["city", "store"],
                "measures": [
                    {"as": "orders", "fn": "count"}, {"as": "buyers", "fn": "distinct"},
                    {"as": "sales", "fn": "sum"}, {"as": "mean", "fn": "avg"}
                ]
            }
        });
        let levels = round_trip(&raw).pivot_levels.unwrap();
        assert_eq!(levels.children, ["city", "store"]);
        assert_eq!(levels.measures[1].func, MeasureFn::Distinct);
        assert_eq!(levels.measures[2].alias, "sales");
        rejects_extra(&raw, "/pivot_levels", "total");
        rejects_extra(&raw, "/pivot_levels/measures/0", "column");
        raw["pivot_levels"]["measures"][0]["fn"] = "median".into();
        assert!(decode::<VisualConfig>(&raw.to_string()).is_err());
    }

    #[test]
    fn saved_periods_keep_filter_names_and_inclusive_coverage() {
        let mut raw = json!({
            "x": "day", "y": ["sales"], "money": [], "kpi_mode": "series",
            "period": {
                "from": "first", "to": "last", "time_zone": "Asia/Riyadh",
                "coverage_start": "2023-01-01", "coverage_end": "2024-02-29",
                "comparison": "previous"
            }
        });
        for (name, comparison) in [
            ("previous", PeriodComparison::Previous),
            ("year", PeriodComparison::Year),
            ("custom", PeriodComparison::Custom),
        ] {
            raw["period"]["comparison"] = name.into();
            if comparison == PeriodComparison::Custom {
                raw["period"]["custom_start"] = "2023-01-01".into();
            }
            assert_eq!(round_trip(&raw).period.unwrap().comparison, comparison);
        }
        rejects_extra(&raw, "/period", "executedAt");
        raw["period"]["comparison"] = "Year".into();
        assert!(decode::<VisualConfig>(&raw.to_string()).is_err());
    }
}
