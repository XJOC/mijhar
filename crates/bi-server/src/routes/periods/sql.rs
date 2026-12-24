//! The builder owns every non-time predicate, including fixed OR groups.
//! Only the two columns needed for the daily aggregate leave its subquery.

use bi_engine::template::{VarKind, Variable};
use bi_store::builder::{ColumnRef, Op, generate_sql};

use super::calendar::Segment;
use super::source::Daily;
use crate::error::AppError;
use crate::routes::input::require;

pub(super) struct Statement<'a> {
    pub(super) sql: String,
    bounds: Vec<(String, &'a String)>,
}

impl Statement<'_> {
    pub(super) fn bindings(&self) -> impl Iterator<Item = Variable<'_>> {
        self.bounds.iter().map(|(name, value)| Variable {
            name,
            kind: VarKind::Date,
            multiple: false,
            values: std::slice::from_ref(*value),
        })
    }
}

pub(super) fn compile<'a>(
    daily: &Daily<'_>,
    segments: &'a [Segment],
    vars: &[Variable<'_>],
) -> Result<Statement<'a>, AppError> {
    // At most one leap-day gap in each 800-day window.
    require((1..=4).contains(&segments.len()))?;
    let mut scope = daily.def.clone();
    scope.conditions.retain(|c| c.op != Op::FilterRange);
    scope.breakdowns.clear();
    scope.measures.clear();
    scope.columns = vec![
        ColumnRef::Table(daily.day.clone()),
        ColumnRef::Table(daily.amount.clone()),
    ];
    let inner = generate_sql(&scope).map_err(|_| AppError::InvalidInput)?;

    // generate_sql has checked all identifiers, including both output aliases.
    let day = format!("p.`{}`", daily.day.name);
    let amount = format!("p.`{}`", daily.amount.name);
    let [x, y] = daily.columns;
    let mut names = (0..vars.len() + segments.len() * 2)
        .map(|index| format!("__period_{index}"))
        .filter(|name| !vars.iter().any(|v| v.name == name));
    let mut bounds = Vec::with_capacity(segments.len() * 2);
    let mut ranges = Vec::with_capacity(segments.len());
    for segment in segments {
        let start = names.next().ok_or(AppError::InvalidInput)?;
        let end = names.next().ok_or(AppError::InvalidInput)?;
        ranges.push(format!(
            "({day} >= {{{{{start}}}}} AND {day} < {{{{{end}}}}})"
        ));
        bounds.push((start, &segment.start));
        bounds.push((end, &segment.end_exclusive));
    }

    // SUM alone silently drops missing amounts from an otherwise populated day.
    let predicate = ranges.join(" OR ");
    let sql = format!(
        "SELECT {day} AS `{x}`,\n\
         CASE WHEN COUNT({amount}) = COUNT(*) THEN SUM({amount}) END AS `{y}`\n\
         FROM (\n{inner}\n) AS p\n\
         WHERE ({predicate})\n\
         GROUP BY {day}\n\
         ORDER BY {day}"
    );
    Ok(Statement { sql, bounds })
}
