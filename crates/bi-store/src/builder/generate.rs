//! SQL for MySQL and MariaDB from a question, one clause per line in a fixed
//! order (PROJECT_PLAN section 8). The server writes the SQL of a person who
//! is not an admin with this, so it never takes their text. The browser's
//! `generate.ts` matches `generate_sql` byte for byte in `cases.json`. Only
//! the server writes the multi-level pivot query.

mod pivot;

pub use pivot::generate_pivot_sql;

use super::condition_sql::condition_parts;
use super::sql_text::{bucket_sql, column_sql, measure_column_sql, quote_name};
use super::{
    Breakdown, BuilderDef, BuilderIssue, ColumnRef, JoinKind, Measure, MeasureFn, SortDir, SortKey,
    validate,
};

/// The SQL of `def`, with no `;` at the end. A definition `validate` refuses
/// gets none: numbers and expressions go into the text as written, so those
/// checks are what make the text safe to run.
pub fn generate_sql(def: &BuilderDef) -> Result<String, BuilderIssue> {
    validate(def)?;
    let mut lines = list_lines("SELECT", &select_items(def));
    let table = quote_name(&def.table);
    if let Some(source) = def.source.as_deref() {
        lines.push("FROM (".into());
        lines.extend(
            generate_sql(source)?
                .lines()
                .map(|line| format!("  {line}")),
        );
        lines.push(format!(") AS {table}"));
    } else {
        lines.push(format!("FROM {table}"));
    }
    lines.extend(join_lines(def));
    lines.extend(where_lines(def));
    let groups: Vec<String> = def
        .breakdowns
        .iter()
        .map(|b| breakdown_sql(def, b))
        .collect();
    lines.extend(list_lines("GROUP BY", &groups));
    lines.extend(list_lines("ORDER BY", &order_items(def)));
    if let Some(limit) = def.limit {
        lines.push(format!("LIMIT {limit}"));
    }
    Ok(lines.join("\n"))
}

/// A list of items under a keyword, one per line, the later ones aligned
/// under the first.
fn list_lines(keyword: &str, items: &[String]) -> Vec<String> {
    let indent = " ".repeat(keyword.len() + 1);
    let lead = format!("{keyword} ");
    items
        .iter()
        .enumerate()
        .map(|(position, item)| {
            let comma = if position + 1 < items.len() { "," } else { "" };
            let lead = if position == 0 { &lead } else { &indent };
            format!("{lead}{item}{comma}")
        })
        .collect()
}

fn breakdown_sql(def: &BuilderDef, breakdown: &Breakdown) -> String {
    let column = column_sql(def, &breakdown.column);
    if let Some(width) = def.bin_width {
        return format!("FLOOR({column} / {width}) * {width}");
    }
    match breakdown.bucket {
        None => column,
        Some(bucket) => bucket_sql(bucket, &column),
    }
}

fn measure_sql(def: &BuilderDef, measure: &Measure) -> String {
    let value = aggregate_sql(def, measure);
    if def.running
        && matches!(measure.func, MeasureFn::Count | MeasureFn::Sum)
        && let [group] = def.breakdowns.as_slice()
    {
        let order = breakdown_sql(def, group);
        let desc = def.sort.iter().any(|s| {
            matches!(&s.by, SortKey::Result(r) if r.result == group.alias) && s.dir == SortDir::Desc
        });
        let dir = if desc { "DESC" } else { "ASC" };
        return format!("SUM({value}) OVER (ORDER BY {order} {dir} ROWS UNBOUNDED PRECEDING)");
    }
    value
}

fn aggregate_sql(def: &BuilderDef, measure: &Measure) -> String {
    // Only `count` has no column, as `validate` holds.
    let column = measure.column.as_ref();
    let column = column.map_or_else(String::new, |column| measure_column_sql(def, column));
    let function = match measure.func {
        MeasureFn::Count => return "COUNT(*)".to_owned(),
        MeasureFn::Distinct => return format!("COUNT(DISTINCT {column})"),
        MeasureFn::Sum => "SUM",
        MeasureFn::Avg => "AVG",
        MeasureFn::Stddev => "STDDEV",
        MeasureFn::Min => "MIN",
        MeasureFn::Max => "MAX",
    };
    format!("{function}({column})")
}

fn row_items(def: &BuilderDef) -> Vec<String> {
    if def.columns.is_empty() {
        return vec![format!("{}.*", quote_name(&def.table))];
    }
    def.columns
        .iter()
        .map(|column| match column {
            ColumnRef::Computed(computed) => {
                let name = quote_name(&computed.computed);
                format!("{} AS {name}", column_sql(def, column))
            }
            ColumnRef::Table(_) => column_sql(def, column),
        })
        .collect()
}

fn select_items(def: &BuilderDef) -> Vec<String> {
    if def.breakdowns.is_empty() && def.measures.is_empty() {
        return row_items(def);
    }
    let breakdowns = def
        .breakdowns
        .iter()
        .map(|b| format!("{} AS {}", breakdown_sql(def, b), quote_name(&b.alias)));
    let measures = def
        .measures
        .iter()
        .map(|m| format!("{} AS {}", measure_sql(def, m), quote_name(&m.alias)));
    breakdowns.chain(measures).collect()
}

fn join_lines(def: &BuilderDef) -> impl Iterator<Item = String> {
    def.joins.iter().map(|join| {
        let kind = match join.kind {
            JoinKind::Inner => "INNER",
            JoinKind::Left => "LEFT",
            JoinKind::RightOuter => "RIGHT OUTER",
        };
        let table = quote_name(&join.table);
        let from = quote_name(&join.from);
        let predicate = |column: &str, other: &str, comparison: super::Comparison| {
            use super::Comparison;
            let left = format!("{from}.{}", quote_name(column));
            let right = format!("{table}.{}", quote_name(other));
            let op = match comparison {
                // The order of the original equality matters for saved SQL.
                Comparison::Eq => return format!("{right} = {left}"),
                Comparison::Ne => "<>",
                Comparison::Lt => "<",
                Comparison::Lte => "<=",
                Comparison::Gt => ">",
                Comparison::Gte => ">=",
            };
            format!("{left} {op} {right}")
        };
        let mut text = format!(
            "{kind} JOIN {table} ON {}",
            predicate(&join.column, &join.ref_column, join.comparison)
        );
        for pair in &join.and {
            text.push_str(" AND ");
            text.push_str(&predicate(&pair.column, &pair.ref_column, pair.comparison));
        }
        text
    })
}

/// Fixed conditions first, in order, then the blocks that wait for a filter
/// value.
fn where_lines(def: &BuilderDef) -> Vec<String> {
    let mut fixed = Vec::new();
    let mut optional = Vec::new();
    for condition in &def.conditions {
        let parts = condition_parts(def, condition);
        if def.any_of.is_some() && !parts.fixed.is_empty() {
            fixed.push(format!("({})", parts.fixed.join(" AND ")));
        } else {
            fixed.extend(parts.fixed);
        }
        optional.extend(parts.optional);
    }
    if let Some(count) = def.any_of {
        let alternatives: Vec<_> = fixed.drain(..usize::from(count)).collect();
        fixed.insert(0, format!("({})", alternatives.join(" OR ")));
    }
    if fixed.is_empty() && optional.is_empty() {
        return Vec::new();
    }
    // A block starts with AND, so it needs a condition before it.
    let mut lines: Vec<String> = fixed
        .iter()
        .enumerate()
        .map(|(position, text)| {
            let lead = if position == 0 { "WHERE" } else { "  AND" };
            format!("{lead} {text}")
        })
        .collect();
    if lines.is_empty() {
        lines.push("WHERE 1 = 1".to_owned());
    }
    lines.extend(optional.iter().map(|text| format!("  {text}")));
    lines
}

fn order_items(def: &BuilderDef) -> Vec<String> {
    def.sort
        .iter()
        .map(|sort| {
            let target = match &sort.by {
                SortKey::Result(by) => quote_name(&by.result),
                SortKey::Column(column) => column_sql(def, column),
            };
            let dir = match sort.dir {
                SortDir::Desc => "DESC",
                SortDir::Asc => "ASC",
            };
            format!("{target} {dir}")
        })
        .collect()
}
