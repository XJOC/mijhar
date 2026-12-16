//! Keep a table unless Metabase explicitly specifies every axis. In
//! particular, builder::axes can infer names but cannot infer their roles.

#[cfg(test)]
mod pivot_tests;
#[cfg(test)]
mod tests;

use bi_store::builder::MeasureFn;
use bi_store::json_fields::{PivotTotals, VisualConfig};
use bi_store::models::ChartType;
use bi_store::widget_rules::visual_config_fits;
use serde_json::Value;

use crate::builder::Output;
use crate::export::{Card, OMITTED, VisualizationSettings};

pub(super) fn chart(
    card: &Card,
    output: Option<&Output>,
) -> Option<(ChartType, VisualConfig, bool)> {
    let settings = &card.visualization_settings;
    let options = &settings.extra;
    let mut omitted_totals = false;
    let (kind, config) = match card.display.as_str() {
        "pivot" => {
            let native = output.is_none() && is_native(card);
            let (mut config, omitted) = pivot(settings, native)?;
            omitted_totals = omitted || hide_incorrect_totals(&mut config, output);
            (ChartType::Pivot, config)
        }
        "sankey" => (
            ChartType::Sankey,
            VisualConfig {
                x: Some(column(options.get("sankey.source")?)?),
                target: Some(column(options.get("sankey.target")?)?),
                y: vec![column(options.get("sankey.value")?)?],
                ..Default::default()
            },
        ),
        "waterfall" => (ChartType::Waterfall, waterfall(settings)?),
        "map"
            if options.get("map.type")?.as_str()? == "region"
                && matches!(
                    options.get("map.region")?.as_str()?,
                    "saudi_arabia" | "saudi-arabia"
                ) =>
        {
            (
                ChartType::Map,
                VisualConfig {
                    x: Some(column(options.get("map.dimension")?)?),
                    y: vec![column(options.get("map.metric")?)?],
                    ..Default::default()
                },
            )
        }
        _ => return None,
    };
    if !visual_config_fits(kind, &config) || output.is_some_and(|o| !fits_output(&config, o)) {
        return None;
    }
    Some((kind, config, omitted_totals || has_omissions(card)))
}

// Unlike export::columns, never filter out an unrecognised list member.
fn column(value: &Value) -> Option<String> {
    let name = match value {
        Value::String(name) => name,
        Value::Array(items) => match items.as_slice() {
            [Value::String(name)] => name,
            _ => return None,
        },
        _ => return None,
    };
    Some(name.to_owned())
}

fn pivot(settings: &VisualizationSettings, native: bool) -> Option<(VisualConfig, bool)> {
    let options = &settings.extra;
    let split = options.get("pivot_table.column_split")?.as_object()?;
    if split.len() != 3 {
        return None;
    }
    let rows = options.get("pivot_table.show_row_totals");
    let cols = options.get("pivot_table.show_column_totals");
    let totals = match (rows, cols) {
        (None, None) if !native => None,
        _ => Some(PivotTotals {
            rows: rows.map_or(Some(!native), Value::as_bool)?,
            cols: cols.map_or(Some(!native), Value::as_bool)?,
        }),
    };
    let config = VisualConfig {
        x: Some(column(split.get("rows")?)?),
        col_col: Some(column(split.get("columns")?)?),
        y: vec![column(
            split.get("values").or_else(|| split.get("measures"))?,
        )?],
        totals,
        ..Default::default()
    };
    Some((config, native && (rows.is_none() || cols.is_none())))
}

fn non_additive_alias(output: &Output) -> Option<&String> {
    let Ok(definition) = &output.definition else {
        return output.non_additive_alias.as_ref();
    };
    let [measure] = definition.measures.as_slice() else {
        return None;
    };
    matches!(
        measure.func,
        MeasureFn::Avg | MeasureFn::Distinct | MeasureFn::Min | MeasureFn::Max
    )
    .then_some(&measure.alias)
}

fn is_native(card: &Card) -> bool {
    let Some(query) = &card.dataset_query else {
        return false;
    };
    match (query.kind.as_deref(), query.stages.as_slice()) {
        (Some("native"), []) => query.native.as_ref().is_some_and(|n| n.query.is_some()),
        (None | Some("native"), [stage]) => {
            stage.kind.as_deref() == Some("mbql.stage/native") && stage.native.is_some()
        }
        _ => false,
    }
}

fn hide_incorrect_totals(config: &mut VisualConfig, output: Option<&Output>) -> bool {
    let Some(alias) = output.and_then(non_additive_alias) else {
        return false;
    };
    // The reader sums cells, which cannot reproduce these aggregates over a margin.
    if config.y.first() == Some(alias)
        && config
            .totals
            .is_none_or(|totals| totals.rows || totals.cols)
    {
        config.totals = Some(PivotTotals {
            rows: false,
            cols: false,
        });
        return true;
    }
    false
}

fn waterfall(settings: &VisualizationSettings) -> Option<VisualConfig> {
    let options = &settings.extra;
    let axes = (
        options.get("waterfall.dimension"),
        options.get("waterfall.metric"),
    );
    let graph = (
        settings.graph_dimensions.as_ref(),
        settings.graph_metrics.as_ref(),
    );
    let (x, y) = match (axes, graph) {
        ((Some(x), Some(y)), (None, None)) | ((None, None), (Some(x), Some(y))) => (x, y),
        _ => return None,
    };
    let end_total = match options.get("waterfall.show_total") {
        Some(value) => Some(value.as_bool()?),
        None => None,
    };
    Some(VisualConfig {
        x: Some(column(x)?),
        y: vec![column(y)?],
        end_total,
        ..Default::default()
    })
}

fn fits_output(config: &VisualConfig, output: &Output) -> bool {
    let columns = &output.columns;
    let unique = |name: &String| columns.iter().filter(|c| *c == name).count() == 1;
    if let Some(col) = &config.col_col {
        let [a, b, value] = columns.as_slice() else {
            return false;
        };
        return output.breakouts == 2
            && output.aggregations == 1
            && config
                .x
                .as_ref()
                .is_some_and(|row| (a == row && b == col) || (b == row && a == col))
            && config.y.first() == Some(value);
    }
    config
        .x
        .iter()
        .chain(&config.y)
        .chain(&config.target)
        .all(unique)
}

fn has_omissions(card: &Card) -> bool {
    let settings = &card.visualization_settings;
    let prefix = if card.display == "pivot" {
        "pivot_table"
    } else {
        &card.display
    };
    settings
        .extra
        .keys()
        .any(|key| key == OMITTED || !key.starts_with(prefix))
        || settings.series_settings.is_some()
        || settings.pie_dimension.is_some()
        || settings.pie_metric.is_some()
        || settings.scalar_field.is_some()
        || settings.funnel_dimension.is_some()
        || settings.funnel_metric.is_some()
        || settings.gauge_segments.is_some()
        || settings.progress_goal.is_some()
        || settings.graph_goal_value.is_some()
        || settings.scalar_comparisons.is_some()
        || settings.scalar_switch.is_some()
        || (card.display != "waterfall"
            && (settings.graph_dimensions.is_some() || settings.graph_metrics.is_some()))
}
