//! A stage that groups or summarises: its breakouts, then its summaries,
//! named as Metabase names them.

use super::coltype::ColType;
use super::scope::{OutCol, Scope};
use super::select::{self, Column};
use crate::mbql::ast::{AggKind, Aggregation, Stage};
use crate::mbql::refusal::Refusal;

pub(super) struct Summary {
    pub(super) columns: Vec<Column>,
    /// The text each breakout is grouped and ordered by.
    pub(super) groups: Vec<String>,
    /// Each summary's `lib/uuid` and its SQL, for an `order-by` that names it.
    pub(super) summaries: Vec<(Option<String>, String)>,
}

pub(super) fn of(scope: &mut Scope<'_>, stage: &Stage) -> Result<Summary, Refusal> {
    // A stage that summarises shows its breakouts and summaries only; the
    // `fields` list it may still carry is left over from an earlier shape.
    let mut columns = Vec::new();
    let mut groups = Vec::new();
    for breakout in &stage.breakouts {
        let column = select::named(scope, breakout)?;
        groups.push(column.sql.clone());
        columns.push(column);
    }
    let mut summaries = Vec::new();
    for aggregation in &stage.aggregations {
        let column = summarise(scope, aggregation)?;
        summaries.push((aggregation.uuid.clone(), column.sql.clone()));
        columns.push(column);
    }
    select::unique(&mut columns);
    Ok(Summary {
        columns,
        groups,
        summaries,
    })
}

fn summarise(scope: &mut Scope<'_>, aggregation: &Aggregation) -> Result<Column, Refusal> {
    let operand = match &aggregation.operand {
        Some(expr) => Some(scope.expr(expr)?),
        None => None,
    };
    let numeric = |what: &'static str| match &operand {
        Some(sql) if sql.ty == ColType::Number => Ok(sql.text.clone()),
        _ => Err(Refusal::type_error(what, "the column must be a number")),
    };
    let (sql, name, ty) = match (aggregation.kind, &operand) {
        (AggKind::Count, _) => ("COUNT(*)".to_owned(), "count", ColType::Number),
        (AggKind::Sum, _) => (format!("SUM({})", numeric("sum")?), "sum", ColType::Number),
        (AggKind::Avg, _) => (format!("AVG({})", numeric("avg")?), "avg", ColType::Number),
        (AggKind::Min | AggKind::Max, Some(sql))
            if sql.ty != ColType::Other && sql.ty != ColType::Bool =>
        {
            let (function, name) = if aggregation.kind == AggKind::Min {
                ("MIN", "min")
            } else {
                ("MAX", "max")
            };
            (format!("{function}({})", sql.text), name, sql.ty)
        }
        // Metabase calls the number of distinct values `count`.
        (AggKind::Distinct, Some(sql)) => (
            format!("COUNT(DISTINCT {})", sql.text),
            "count",
            ColType::Number,
        ),
        _ => {
            return Err(Refusal::type_error(
                "min/max",
                "the column cannot be ordered",
            ));
        }
    };
    Ok(Column {
        sql,
        out: OutCol {
            name: name.to_owned(),
            ty,
        },
    })
}
