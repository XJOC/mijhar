//! What a card must meet before it is saved. The admin routes and the
//! Metabase import both ask here, so the two cannot drift apart.

mod analytics;

use std::collections::HashSet;
use std::ops::RangeInclusive;

use crate::decimal::Decimal;
use crate::json_fields::{Goal, Range, Stack, VisualConfig};
use crate::models::ChartType;
use crate::repos::widgets::WidgetInput;

/// Lengths of a text card's and a heading's `body`, in characters, as the
/// schema's `CHECK` counts them.
const TEXT_CHARS: RangeInclusive<usize> = 1..=5000;
const HEADING_CHARS: RangeInclusive<usize> = 1..=120;
/// The grid has 24 columns and rows of one fixed height; a card spans one
/// to three of those rows (section 9 of the plan).
pub const COLUMNS: i64 = 24;
pub const WIDTHS: RangeInclusive<i64> = 1..=COLUMNS;
pub const HEIGHTS: RangeInclusive<i64> = 1..=3;
/// A heading spans the whole grid and one row.
pub(crate) const HEADING_WIDTH: i64 = COLUMNS;
pub(crate) const HEADING_HEIGHT: i64 = 1;

/// True when `text` has at least one character that is not whitespace.
pub fn not_blank(text: &str) -> bool {
    !text.trim().is_empty()
}

/// The `visual_config` of a card of this type: amount columns named once
/// each, and the settings only some types read accepted in their own types,
/// refused in the others, and present where the type needs them.
pub fn visual_config_fits(chart_type: ChartType, config: &VisualConfig) -> bool {
    analytics::visual_fits(chart_type, config)
        && money_is_valid(&config.money)
        && crate::table_columns::valid(&config.table_columns)
        && settings_fit(chart_type, config)
}

/// What the type says the card carries: a chart has a title, SQL and the
/// database it reads, maybe a rows source, no body, and a builder definition
/// that passes `builder::validate` when it has one; a text card or heading has
/// a body and nothing else. SQLite's `trim` strips spaces only, so blank rows SQL is
/// judged here and not by the column's `CHECK`.
pub fn content_fits(input: &WidgetInput) -> bool {
    if !input.chart_type.is_text() {
        return not_blank(&input.title)
            && not_blank(&input.sql_query)
            && input.project_id.is_some()
            && input.body.is_none()
            && input.rows_sql.as_deref().is_none_or(not_blank)
            && analytics::source_fits(input);
    }
    let Some(body) = input.body.as_deref() else {
        return false;
    };
    let chars = body.chars().count();
    let shape_fits = match input.chart_type {
        ChartType::Heading => {
            HEADING_CHARS.contains(&chars)
                && !body.contains('\n')
                && input.width == HEADING_WIDTH
                && input.height == HEADING_HEIGHT
        }
        _ => TEXT_CHARS.contains(&chars),
    };
    shape_fits
        && input.title.is_empty()
        && input.sql_query.is_empty()
        && input.project_id.is_none()
        && input.rows_sql.is_none()
        && input.builder.is_none()
        && input.visual_config == VisualConfig::default()
}

/// Each amount column is named once, so the editor's list and the board agree.
fn money_is_valid(columns: &[String]) -> bool {
    let mut seen = HashSet::with_capacity(columns.len());
    columns
        .iter()
        .all(|name| not_blank(name) && seen.insert(name.as_str()))
}

fn settings_fit(chart_type: ChartType, config: &VisualConfig) -> bool {
    use ChartType::{Combo, Gauge, Kpi, Progress, Waterfall};
    let lines_fit = |lines: &Vec<String>| lines_are_valid(lines, &config.y);
    (config.kpi_mode.is_none() || chart_type == Kpi)
        && (config.better.is_none() || matches!(chart_type, Kpi | Progress | Gauge | Waterfall))
        && chart_axes_fit(chart_type, config)
        && (config.second_axis.is_none() || chart_type == Combo)
        && goal_fits(chart_type, config)
        && stack_fits(chart_type, config)
        && setting_fits(chart_type == Gauge, config.range.as_ref(), range_is_valid)
        && setting_fits(chart_type == Combo, config.lines.as_ref(), lines_fit)
}

fn chart_axes_fit(kind: ChartType, config: &VisualConfig) -> bool {
    use ChartType::{Area, Bar, Line, Map, Pivot, Sankey, Waterfall};
    let two_dimensions = matches!(kind, Pivot | Bar | Line | Area);
    if (!two_dimensions && config.col_col.is_some())
        || (kind != Pivot && config.totals.is_some())
        || (kind != Sankey && config.target.is_some())
        || (kind != Waterfall && (config.first_is_total.is_some() || config.end_total.is_some()))
    {
        return false;
    }
    if !matches!(kind, Pivot | Sankey | Map | Waterfall) && config.col_col.is_none() {
        return true;
    }
    let (Some(x), [value]) = (&config.x, config.y.as_slice()) else {
        return false;
    };
    if !not_blank(x) || !not_blank(value) || value == x {
        return false;
    }
    let distinct = |name: &String| not_blank(name) && name != x && name != value;
    match kind {
        Pivot => config.col_col.as_ref().is_some_and(distinct),
        Sankey => config.target.as_ref().is_some_and(distinct),
        _ => config.col_col.as_ref().is_none_or(distinct),
    }
}

/// A setting its type needs is there and valid; one its type does not read is absent.
fn setting_fits<T>(needed: bool, value: Option<&T>, valid: impl Fn(&T) -> bool) -> bool {
    value.map_or(!needed, |value| needed && valid(value))
}

/// A progress card cannot be saved without its goal. A chart may carry one as
/// a line, which needs a fixed value and an axis of amounts, not of shares.
fn goal_fits(chart_type: ChartType, config: &VisualConfig) -> bool {
    use ChartType::{Area, Bar, Combo, Line, Progress};
    match &config.goal {
        None => chart_type != Progress,
        Some(goal) if chart_type == Progress => goal_is_valid(goal),
        Some(goal @ Goal::Value { .. }) => {
            matches!(chart_type, Bar | Line | Area | Combo)
                && config.stack != Some(Stack::Percent)
                && goal_is_valid(goal)
        }
        Some(Goal::Column { .. }) => false,
    }
}

/// Stacking needs two series to pile up: two columns, where the lines of a
/// combo do not count, or the values of a second dimension.
fn stack_fits(chart_type: ChartType, config: &VisualConfig) -> bool {
    use ChartType::{Area, Bar, Combo};
    if config.stack.is_none() {
        return true;
    }
    let lines = config.lines.as_deref().unwrap_or_default();
    let piled: HashSet<&String> = config.y.iter().filter(|y| !lines.contains(y)).collect();
    matches!(chart_type, Bar | Area | Combo) && (piled.len() >= 2 || config.col_col.is_some())
}

fn goal_is_valid(goal: &Goal) -> bool {
    match goal {
        Goal::Value { value } => Decimal::parse(value).is_some_and(|goal| goal.is_positive()),
        Goal::Column { column } => not_blank(column),
    }
}

/// Two cuts, and the four numbers rise strictly from `min` to `max`.
fn range_is_valid(range: &Range) -> bool {
    let [low, high] = range.cuts.as_slice() else {
        return false;
    };
    let numbers: Option<Vec<Decimal>> = [&range.min, low, high, &range.max]
        .into_iter()
        .map(|text| Decimal::parse(text))
        .collect();
    numbers.is_some_and(|numbers| numbers.is_sorted_by(|a, b| a < b))
}

/// Some of the `y` columns, each once, but not every one of them.
fn lines_are_valid(lines: &[String], y: &[String]) -> bool {
    let distinct: HashSet<&str> = lines.iter().map(String::as_str).collect();
    let in_y = |name: &&str| y.iter().any(|column| column == name);
    distinct.len() == lines.len()
        && !lines.is_empty()
        && distinct.iter().all(in_y)
        && y.iter().any(|column| !distinct.contains(column.as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blank_means_only_whitespace() {
        assert!(!not_blank(""));
        assert!(!not_blank("  \t\n"));
        assert!(not_blank(" a "));
    }
}
