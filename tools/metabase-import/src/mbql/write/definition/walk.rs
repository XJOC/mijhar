//! Every column a calculation reads, so a calculation is kept only when the
//! SQL the translator wrote for it also works in the builder's SQL: the same
//! table names, with no alias and no foreign key in between.

use super::Unfit;
use crate::mbql::ast::{Expr, FieldRef, Filter};

/// Expressions named inside expressions go no deeper than the translator's
/// own limit.
const MAX_DEPTH: usize = 8;

pub(super) fn fields<'e>(
    expr: &'e Expr,
    named: &'e [crate::mbql::ast::NamedExpr],
    out: &mut Vec<&'e FieldRef>,
) -> Result<(), Unfit> {
    walk(expr, named, out, 0)
}

fn walk<'e>(
    expr: &'e Expr,
    named: &'e [crate::mbql::ast::NamedExpr],
    out: &mut Vec<&'e FieldRef>,
    depth: usize,
) -> Result<(), Unfit> {
    if depth > MAX_DEPTH {
        return Err(Unfit::Shape("calculations nested too deep"));
    }
    match expr {
        Expr::Field(field) => out.push(field),
        Expr::Expression(name) => {
            if let Some(found) = named.iter().find(|e| e.name == *name) {
                walk(&found.expr, named, out, depth + 1)?;
            }
        }
        Expr::Value(_) | Expr::Now => {}
        Expr::Case { branches, default } => {
            for (condition, value) in branches {
                in_filter(condition, named, out, depth + 1)?;
                walk(value, named, out, depth + 1)?;
            }
            if let Some(default) = default {
                walk(default, named, out, depth + 1)?;
            }
        }
        Expr::DatetimeDiff { from, to, .. } => {
            walk(from, named, out, depth + 1)?;
            walk(to, named, out, depth + 1)?;
        }
        Expr::Coalesce(args) | Expr::Arithmetic { args, .. } => {
            for arg in args {
                walk(arg, named, out, depth + 1)?;
            }
        }
    }
    Ok(())
}

fn in_filter<'e>(
    filter: &'e Filter,
    named: &'e [crate::mbql::ast::NamedExpr],
    out: &mut Vec<&'e FieldRef>,
    depth: usize,
) -> Result<(), Unfit> {
    match filter {
        Filter::Equals {
            operand, values, ..
        }
        | Filter::Text {
            operand, values, ..
        } => {
            walk(operand, named, out, depth)?;
            for value in values {
                walk(value, named, out, depth)?;
            }
        }
        Filter::Compare { operand, value, .. } => {
            walk(operand, named, out, depth)?;
            walk(value, named, out, depth)?;
        }
        Filter::Between { operand, low, high } => {
            for part in [operand, low, high] {
                walk(part, named, out, depth)?;
            }
        }
        Filter::Null { operand, .. }
        | Filter::Empty { operand, .. }
        | Filter::Interval { operand, .. }
        | Filter::RelativeInterval { operand, .. } => walk(operand, named, out, depth)?,
        Filter::And(parts) | Filter::Or(parts) => {
            for part in parts {
                in_filter(part, named, out, depth + 1)?;
            }
        }
        Filter::Not(inner) => in_filter(inner, named, out, depth + 1)?,
    }
    Ok(())
}
