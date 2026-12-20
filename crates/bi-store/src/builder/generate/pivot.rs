use super::{aggregate_sql, breakdown_sql, list_lines, quote_name, where_lines};
use crate::builder::validate::issue;
use crate::builder::{BuilderDef, BuilderIssue, ColumnRef, MeasureFn, Rule, validate};
use crate::json_fields::VisualConfig;
use crate::models::ChartType;
use crate::widget_rules::visual_config_fits;

/// One MySQL/MariaDB template for all depths, channels and measures. Each
/// source row contributes once to each scope, even for AVG and DISTINCT.
pub fn generate_pivot_sql(def: &BuilderDef, visual: &VisualConfig) -> Result<String, BuilderIssue> {
    let depth = check_source(def, visual)?;
    let scope = if def.table.eq_ignore_ascii_case("__pivot") {
        "`__pivot_`"
    } else {
        "`__pivot`"
    };
    let mut items = Vec::new();
    let mut groups = Vec::new();
    for flag in ["`__level`", "`__all`"] {
        items.push(format!("{scope}.{flag} AS {flag}"));
        groups.push(format!("{scope}.{flag}"));
    }
    for (index, axis) in def.breakdowns.iter().enumerate() {
        let visible = if index == depth {
            format!("{scope}.`__all` = 0")
        } else {
            format!("{scope}.`__level` >= {}", index + 1)
        };
        let column = breakdown_sql(def, axis);
        let key = format!("CASE WHEN {visible} THEN CAST({column} AS CHAR) END");
        items.push(format!("{key} AS {}", quote_name(&axis.alias)));
        // A case-insensitive collation can pick different spellings of one
        // member for its parent and its leaves. Break ties by the exact ID.
        let bytes = format!("HEX({key})");
        groups.extend([key, bytes]);
    }
    for measure in &def.measures {
        let aggregate = aggregate_sql(def, measure);
        items.push(format!("{aggregate} AS {}", quote_name(&measure.alias)));
    }
    let mut lines = list_lines("SELECT", &items);
    lines.push(format!("FROM {}", quote_name(&def.table)));
    lines.push(scope_join(scope, depth));
    lines.extend(where_lines(def));
    // MySQL resolves GROUP BY names against input columns before aliases.
    lines.extend(list_lines("GROUP BY", &groups));
    lines.extend(list_lines("ORDER BY", &groups));
    Ok(lines.join("\n"))
}

fn scope_join(scope: &str, depth: usize) -> String {
    // At most eight constant pairs. No group exists without a matching order.
    let pairs: Vec<_> = (0..=depth)
        .flat_map(|level| {
            [0, 1].map(|all| format!("SELECT {level} AS `__level`, {all} AS `__all`"))
        })
        .collect();
    let rows = pairs.join("\n  UNION ALL ");
    format!("CROSS JOIN (\n  {rows}\n) AS {scope}")
}

fn check_source(def: &BuilderDef, visual: &VisualConfig) -> Result<usize, BuilderIssue> {
    validate(def)?;
    let levels = visual
        .pivot_levels
        .as_ref()
        .ok_or_else(|| issue("pivot_levels".into(), Rule::Missing))?;
    if !visual_config_fits(ChartType::Pivot, visual) {
        return Err(issue("pivot_levels".into(), Rule::BadValue));
    }
    for (field, present) in [
        ("source", def.source.is_some()),
        ("joins", !def.joins.is_empty()),
        ("computed", !def.computed.is_empty()),
        ("limit", def.limit.is_some()),
        ("sort", !def.sort.is_empty()),
        ("running", def.running),
        ("bin_width", def.bin_width.is_some()),
    ] {
        if present {
            return Err(issue(field.into(), Rule::NotAllowed));
        }
    }
    let axes = visual
        .x
        .iter()
        .chain(&levels.children)
        .chain(&visual.col_col);
    if def.breakdowns.iter().map(|axis| &axis.alias).ne(axes) {
        return Err(issue("breakdowns".into(), Rule::BadValue));
    }
    if let Some(index) = def.breakdowns.iter().position(|axis| axis.bucket.is_some()) {
        return Err(issue(
            format!("breakdowns[{index}].bucket"),
            Rule::NotAllowed,
        ));
    }
    let measures = levels.measures.iter().map(|m| (&m.alias, m.func));
    if def.measures.iter().map(|m| (&m.alias, m.func)).ne(measures) {
        return Err(issue("measures".into(), Rule::BadValue));
    }
    protect_distinct_ids(def)?;
    Ok(1 + levels.children.len())
}

fn protect_distinct_ids(def: &BuilderDef) -> Result<(), BuilderIssue> {
    for (index, measure) in def.measures.iter().enumerate() {
        let (MeasureFn::Distinct, Some(ColumnRef::Table(id))) = (measure.func, &measure.column)
        else {
            continue;
        };
        // A direct source has one table. Compare the physical column, since
        // changing a result alias must not turn an identifier into a label.
        let name = id.name.to_lowercase();
        let same = |column: &ColumnRef| matches!(column, ColumnRef::Table(c) if c.name.to_lowercase() == name);
        if def.breakdowns.iter().any(|axis| same(&axis.column))
            || def.measures.iter().any(|m| {
                matches!(m.func, MeasureFn::Sum | MeasureFn::Avg)
                    && m.column.as_ref().is_some_and(same)
            })
        {
            return Err(issue(format!("measures[{index}].column"), Rule::NotAllowed));
        }
    }
    Ok(())
}
