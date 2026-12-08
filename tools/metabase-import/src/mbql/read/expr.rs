//! Columns, constants and calculations.

use serde_json::{Number, Value};

use super::clause::Clause;
use crate::mbql::ast::{ArithOp, DiffUnit, Expr, FieldRef, FieldTarget, Literal, Unit, Via};
use crate::mbql::refusal::Refusal;

/// A clause or a bare text, number or boolean.
pub(super) fn operand(value: &Value) -> Result<Expr, Refusal> {
    match value {
        Value::String(text) => Ok(Expr::Value(Literal::Text(text.clone()))),
        Value::Number(number) => number_literal(number).map(Expr::Value),
        Value::Bool(flag) => Ok(Expr::Value(Literal::Bool(*flag))),
        Value::Array(_) => clause(&Clause::parse(value)?),
        _ => Err(Refusal::shape("value", "a text, number, boolean or clause")),
    }
}

pub(super) fn field(value: &Value) -> Result<FieldRef, Refusal> {
    match operand(value)? {
        Expr::Field(field) => Ok(field),
        _ => Err(Refusal::shape("field", "a column")),
    }
}

fn number_literal(number: &Number) -> Result<Literal, Refusal> {
    let text = number.to_string();
    let plain = text
        .chars()
        .all(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | '+' | 'e' | 'E'));
    if plain {
        Ok(Literal::Number(text))
    } else {
        Err(Refusal::shape("value", "a plain number"))
    }
}

fn clause(c: &Clause<'_>) -> Result<Expr, Refusal> {
    match c.name {
        "field" => field_clause(c).map(Expr::Field),
        "expression" => {
            c.allow(&[])?;
            match c.args {
                [Value::String(name)] => Ok(Expr::Expression(name.clone())),
                _ => Err(c.shape("the expression's name")),
            }
        }
        "value" => {
            c.allow(&[])?;
            match c.args {
                [value @ (Value::String(_) | Value::Number(_) | Value::Bool(_))] => operand(value),
                _ => Err(c.shape("one text, number or boolean")),
            }
        }
        "now" => {
            c.allow(&["lib/expression-name"])?;
            c.args_between(0, 0, "no arguments")?;
            Ok(Expr::Now)
        }
        "case" => case(c),
        "datetime-diff" => datetime_diff(c),
        "coalesce" => {
            c.allow(&["lib/expression-name"])?;
            let args = c.args_between(2, usize::MAX, "two or more values")?;
            args.iter()
                .map(operand)
                .collect::<Result<_, _>>()
                .map(Expr::Coalesce)
        }
        "+" | "-" | "*" => arithmetic(c),
        "metric" | "relative-time-interval" | "/" => Err(Refusal::Unsupported(c.name.to_owned())),
        other => Err(Refusal::UnknownClause(other.to_owned())),
    }
}

fn arithmetic(c: &Clause<'_>) -> Result<Expr, Refusal> {
    c.allow(&["lib/expression-name"])?;
    let op = match c.name {
        "+" => ArithOp::Add,
        "-" => ArithOp::Subtract,
        _ => ArithOp::Multiply,
    };
    let args = c.args_between(2, usize::MAX, "two or more values")?;
    let args = args.iter().map(operand).collect::<Result<_, _>>()?;
    Ok(Expr::Arithmetic { op, args })
}

fn case(c: &Clause<'_>) -> Result<Expr, Refusal> {
    c.allow(&["lib/expression-name"])?;
    let args = c.args_between(1, 2, "a list of [condition, value] and a default")?;
    let pairs = args
        .first()
        .and_then(Value::as_array)
        .ok_or_else(|| c.shape("a list of [condition, value]"))?;
    let mut branches = Vec::with_capacity(pairs.len());
    for pair in pairs {
        match pair.as_array().map(Vec::as_slice) {
            Some([condition, value]) => {
                branches.push((super::filter::filter(condition)?, operand(value)?));
            }
            _ => return Err(c.shape("a [condition, value] pair")),
        }
    }
    if branches.is_empty() {
        return Err(c.shape("at least one [condition, value] pair"));
    }
    let default = args.get(1).map(operand).transpose()?.map(Box::new);
    Ok(Expr::Case { branches, default })
}

fn datetime_diff(c: &Clause<'_>) -> Result<Expr, Refusal> {
    c.allow(&["lib/expression-name"])?;
    let [from, to, Value::String(unit)] = c.args_between(3, 3, "two dates and a unit")? else {
        return Err(c.shape("two dates and a unit"));
    };
    let unit = match unit.as_str() {
        "year" => DiffUnit::Year,
        "quarter" => DiffUnit::Quarter,
        "month" => DiffUnit::Month,
        other => return Err(Refusal::Unsupported(format!("datetime-diff {other}"))),
    };
    Ok(Expr::DatetimeDiff {
        from: Box::new(operand(from)?),
        to: Box::new(operand(to)?),
        unit,
    })
}

fn field_clause(c: &Clause<'_>) -> Result<FieldRef, Refusal> {
    if c.opts.contains_key("binning") {
        return Err(Refusal::Unsupported("binning".to_owned()));
    }
    c.allow(&[
        "join-alias",
        "source-field",
        "source-field-join-alias",
        "temporal-unit",
        "original-temporal-unit",
        "inherited-temporal-unit",
    ])?;
    let target = match c.args {
        [Value::Number(id)] => {
            FieldTarget::Id(id.as_i64().ok_or_else(|| c.shape("a column number"))?)
        }
        [Value::String(name)] => FieldTarget::Name(name.clone()),
        _ => return Err(c.shape("a column number or name")),
    };
    let via = match c.opts.get("source-field") {
        None => None,
        Some(id) => Some(Via {
            field: id
                .as_i64()
                .ok_or_else(|| c.shape("a foreign key column number"))?,
            join_alias: c.string_opt("source-field-join-alias")?,
        }),
    };
    let unit = c
        .string_opt("temporal-unit")?
        .map(|u| unit(&u))
        .transpose()?;
    let base_type = match c.string_opt("effective-type")? {
        Some(effective) => Some(effective),
        None => c.string_opt("base-type")?,
    };
    Ok(FieldRef {
        target,
        join_alias: c.string_opt("join-alias")?,
        via,
        unit,
        base_type,
    })
}

/// The units the rules translate; every other (a week, an hour, a weekday)
/// is refused by name.
pub(super) fn unit(name: &str) -> Result<Unit, Refusal> {
    match name {
        "day" => Ok(Unit::Day),
        "month" => Ok(Unit::Month),
        "quarter" => Ok(Unit::Quarter),
        "year" => Ok(Unit::Year),
        other => Err(Refusal::Unsupported(other.to_owned())),
    }
}
