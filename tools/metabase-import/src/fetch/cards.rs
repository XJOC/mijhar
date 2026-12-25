//! Keep only explicit column names and switches. Unknown chart options
//! leave a flag for the report, never the original key or value.

use serde_json::Value;

use super::{Filtered, each_value, edit, keep, wrong};
use crate::export::{CHART_OPTIONS, OMITTED};

const COMMON: &[&str] = &[
    "graph.dimensions",
    "graph.metrics",
    "pie.dimension",
    "pie.metric",
    "scalar.field",
    "stackable.stack_type",
    "stackable.stacked",
    "graph.show_goal",
    "graph.goal_value",
    "funnel.dimension",
    "funnel.metric",
    "funnel.type",
    "gauge.segments",
    "progress.goal",
    "scalar.comparisons",
    "scalar.switch_positive_negative",
    "column_settings",
    "series_settings",
];

pub(super) fn settings(mut value: Value, rare: bool) -> Filtered {
    if value.is_array() {
        return Err(wrong("an object", &value));
    }
    if let Some(options) = value.as_object_mut() {
        let original = options.len();
        options.retain(|key, setting| {
            if rare && CHART_OPTIONS.contains(&key.as_str()) {
                // An invalid option cannot disappear: a missing switch
                // would read as its default when we build the chart.
                if !valid(key, setting) {
                    *setting = Value::Null;
                }
                true
            } else {
                COMMON.contains(&key.as_str())
            }
        });
        if rare && options.len() < original {
            options.insert(OMITTED.into(), Value::Bool(true));
        }
    }
    edit(&mut value, "series_settings", |series| {
        each_value(series, |one| keep(one, &["display", "axis"]))
    })?;
    Ok(value)
}

fn valid(key: &str, setting: &Value) -> bool {
    let names =
        |v: &Value| v.is_string() || v.as_array().is_some_and(|a| a.iter().all(Value::is_string));
    match key {
        "pivot_table.column_split" => setting.as_object().is_some_and(|split| {
            split.iter().all(|(field, value)| {
                matches!(field.as_str(), "rows" | "columns" | "values" | "measures") && names(value)
            })
        }),
        "pivot_table.show_row_totals"
        | "pivot_table.show_column_totals"
        | "waterfall.show_total" => setting.is_boolean(),
        "map.type" | "map.region" => setting.is_string(),
        _ => names(setting),
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;
    use std::process::Command;

    use serde_json::{Value, json};

    use super::super::card;

    fn via_jq(raw: &Value) -> Value {
        let dir = tempfile::tempdir().unwrap();
        let input = dir.path().join("cards.json");
        std::fs::write(&input, raw.to_string()).unwrap();
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../scripts/metabase-export.jq");
        let result = Command::new("jq")
            .args(["--arg", "kind", "cards", "--from-file"])
            .arg(script)
            .arg(input)
            .output()
            .unwrap();
        assert!(result.status.success());
        serde_json::from_slice(&result.stdout).unwrap()
    }

    #[test]
    fn fetch_and_jq_keep_the_same_axes_and_never_nested_metadata() {
        let raw = json!([
            {"display":"sankey","visualization_settings":{
                "sankey.source":"a","sankey.target":"b","sankey.value":"total",
                "sankey.edge_color":"PRIVATE"}},
            {"display":"map","visualization_settings":{
                "map.type":"region","map.region":"saudi_arabia","map.dimension":"area","map.metric":"sum"}},
            {"display":"pivot","visualization_settings":{
                "pivot_table.column_split":{"rows":["a"],"columns":["b"],"values":["sum"]},
                "pivot_table.show_row_totals":true,"pivot_table.show_column_totals":false}},
            {"display":"waterfall","visualization_settings":{
                "waterfall.dimension":"part","waterfall.metric":["value"],"waterfall.show_total":false}},
            {"display":"pivot","visualization_settings":{
                "pivot_table.column_split":{"rows":["a"],"columns":["b"],"values":[{"fingerprint":"PRIVATE"}]}}},
            {"display":"waterfall","visualization_settings":{
                "waterfall.show_total":{"result_metadata":"PRIVATE"},"waterfall.metric":[{"x":"PRIVATE"}]}},
            {"display":"table","visualization_settings":{"sankey.source":"PRIVATE"}},
            {"display":"bar","visualization_settings":{
                "stackable.stacked":true,"graph.x_axis.title_text":"PRIVATE"}},
        ]);
        let exported = via_jq(&raw);
        let fetched: Vec<_> = raw
            .as_array()
            .unwrap()
            .iter()
            .cloned()
            .map(|v| card(v).unwrap())
            .collect();
        assert!(!exported.to_string().contains("PRIVATE"));
        assert_eq!(
            exported[0]["visualization_settings"]["mijhar.chart_options_omitted"],
            true
        );
        for id in 0..4 {
            let mut original = raw[id]["visualization_settings"]
                .as_object()
                .unwrap()
                .clone();
            original.remove("sankey.edge_color");
            for (key, value) in original {
                assert_eq!(exported[id]["visualization_settings"][key], value);
            }
        }
        assert_eq!(
            exported[4]["visualization_settings"],
            json!({"pivot_table.column_split": null})
        );
        assert_eq!(
            exported[5]["visualization_settings"],
            json!({"waterfall.show_total": null, "waterfall.metric": null})
        );
        assert_eq!(
            exported[7]["visualization_settings"],
            json!({"stackable.stacked": true})
        );
        assert_eq!(exported, Value::Array(fetched));
    }
}
