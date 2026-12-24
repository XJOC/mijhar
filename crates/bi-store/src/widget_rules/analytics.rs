use std::collections::HashSet;

use sqlx::types::chrono::NaiveDate;

use crate::builder::{self, Bucket, BuilderDef, MeasureFn, Op};
use crate::json_fields::{
    BoardLink, Click, KpiMode, PeriodComparison, PeriodConfig, PivotLevels, VisualConfig,
};
use crate::models::ChartType;
use crate::repos::widgets::WidgetInput;

// Keep this independent of SQL generation. The pivot generator checks the visual here.
pub(super) fn visual_fits(kind: ChartType, visual: &VisualConfig) -> bool {
    match (&visual.board_link, &visual.pivot_levels, &visual.period) {
        (None, None, None) => true,
        (Some(link), None, None) => link_fits(kind, visual, link),
        (None, Some(levels), None) => {
            kind == ChartType::Pivot
                && visual.click == Some(Click::Off)
                && pivot_fits(visual, levels)
        }
        (None, None, Some(period)) => {
            kind == ChartType::Kpi
                && visual.kpi_mode == Some(KpiMode::Series)
                && visual.click == Some(Click::Off)
                && period_fits(visual, period)
        }
        _ => false,
    }
}

fn name_fits(name: &str) -> bool {
    !name.is_empty()
        && name.chars().count() <= 64
        && name.trim() == name
        && !name.contains(char::is_control)
}

fn filter_name_fits(name: &str) -> bool {
    // The dashboard URL already uses both keys for navigation.
    name_fits(name) && !matches!(name, "tab" | "card")
}

fn link_fits(kind: ChartType, visual: &VisualConfig, link: &BoardLink) -> bool {
    use ChartType::*;

    // The client builds the route from this integer after a JSON round trip.
    const MAX_SAFE_ID: i64 = (1 << 53) - 1;
    const MAX_PAIRS: usize = 24;
    if !(1..=MAX_SAFE_ID).contains(&link.dashboard_id)
        || link.filters.len() > MAX_PAIRS
        || !name_fits(&link.column)
        || visual.x.as_ref() != Some(&link.column)
        || !filter_name_fits(&link.target)
    {
        return false;
    }
    let has_mark = match kind {
        Kpi | Gauge | Progress | Heading | Text => false,
        Table => !visual
            .table_columns
            .iter()
            .any(|c| c.name == link.column && c.hidden),
        Line | Bar | Area | Pie | Hbar | Combo | Funnel | Pivot | Waterfall | Map | Sankey => true,
    };

    // Pin the category even with automatic measures. Disabling clicks keeps the mapping.
    let mut columns = HashSet::from([&link.column]);
    let mut sources = HashSet::new();
    let mut targets = HashSet::from([&link.target]);
    has_mark
        && visual.y.iter().all(|y| name_fits(y) && columns.insert(y))
        && link.filters.iter().all(|pair| {
            filter_name_fits(&pair.source)
                && filter_name_fits(&pair.target)
                && sources.insert(&pair.source)
                && targets.insert(&pair.target)
        })
}

fn pivot_fits(visual: &VisualConfig, levels: &PivotLevels) -> bool {
    use MeasureFn::{Avg, Count, Distinct, Sum};

    let [selected] = visual.y.as_slice() else {
        return false;
    };
    if !(1..=2).contains(&levels.children.len()) || !(1..=4).contains(&levels.measures.len()) {
        return false;
    }

    // The SQL result has a single namespace, including the two scope markers.
    let mut names = HashSet::from(["__level".to_owned(), "__all".to_owned()]);
    let mut axes = visual
        .x
        .iter()
        .chain(&levels.children)
        .chain(&visual.col_col);
    axes.all(|axis| name_fits(axis) && names.insert(axis.to_lowercase()))
        && levels.measures.iter().all(|m| {
            matches!(m.func, Count | Distinct | Sum | Avg)
                && name_fits(&m.alias)
                && names.insert(m.alias.to_lowercase())
        })
        && levels.measures.iter().any(|m| m.alias == *selected)
        && visual.money.iter().all(|column| {
            levels
                .measures
                .iter()
                .any(|m| matches!(m.func, Sum | Avg) && m.alias == *column)
        })
}

fn civil_date(value: &str) -> bool {
    value.len() == 10
        && !value.starts_with("0000")
        && NaiveDate::parse_from_str(value, "%Y-%m-%d").is_ok_and(|day| day.to_string() == value)
}

fn period_fits(visual: &VisualConfig, period: &PeriodConfig) -> bool {
    let (Some(day), [amount]) = (&visual.x, visual.y.as_slice()) else {
        return false;
    };
    let start = period.coverage_start.as_str();
    let end = period.coverage_end.as_str();
    name_fits(day)
        && name_fits(amount)
        && day.to_lowercase() != amount.to_lowercase()
        && visual.money.iter().all(|name| name == amount)
        && filter_name_fits(&period.from)
        && filter_name_fits(&period.to)
        && period.from != period.to
        && matches!(period.time_zone.as_str(), "UTC" | "Asia/Riyadh")
        && civil_date(start)
        && civil_date(end)
        && start <= end
        // The exclusive upper bound must still have a four-digit year.
        && end != "9999-12-31"
        && match (period.comparison, period.custom_start.as_deref()) {
            (PeriodComparison::Custom, Some(day)) => {
                civil_date(day) && (start..=end).contains(&day)
            }
            (PeriodComparison::Previous | PeriodComparison::Year, None) => true,
            _ => false,
        }
}

pub(super) fn source_fits(input: &WidgetInput) -> bool {
    let visual = &input.visual_config;
    let definition = input.builder.as_ref();
    if visual.pivot_levels.is_some() {
        return input.chart_type == ChartType::Pivot
            && input.rows_sql.is_none()
            && definition.is_some_and(|def| {
                builder::generate_pivot_sql(def, visual).is_ok_and(|sql| sql == input.sql_query)
            });
    }
    if (visual.board_link.is_some() || visual.period.is_some())
        && (input.question_id.is_some() || !super::visual_config_fits(input.chart_type, visual))
    {
        return false;
    }
    if let Some(period) = &visual.period {
        return input.rows_sql.is_none()
            && definition.is_some_and(|def| {
                daily_sum(def, visual, period)
                    && builder::generate_sql(def).is_ok_and(|sql| sql == input.sql_query)
            });
    }
    definition.is_none_or(|def| builder::validate(def).is_ok())
}

fn daily_sum(def: &BuilderDef, visual: &VisualConfig, period: &PeriodConfig) -> bool {
    let ([day], [sum]) = (def.breakdowns.as_slice(), def.measures.as_slice()) else {
        return false;
    };
    let mut time_conditions = def.conditions.iter().filter(|c| {
        c.column == day.column
            || matches!(
                c.op,
                Op::FilterRange | Op::FilterMonth | Op::Last | Op::On | Op::Before | Op::After
            )
    });
    def.source.is_none()
        && def.joins.is_empty()
        && def.computed.is_empty()
        && def.bin_width.is_none()
        && !def.running
        && def.sort.is_empty()
        && def.limit.is_none()
        && day.bucket == Some(Bucket::Day)
        && sum.func == MeasureFn::Sum
        && sum.column.as_ref() != Some(&day.column)
        && visual.x.as_ref() == Some(&day.alias)
        && visual.y.as_slice() == std::slice::from_ref(&sum.alias)
        && time_conditions.next().is_none_or(|range| {
            range.op == Op::FilterRange
                && range.column == day.column
                && range.from.as_ref() == Some(&period.from)
                && range.to.as_ref() == Some(&period.to)
                && time_conditions.next().is_none()
        })
}
