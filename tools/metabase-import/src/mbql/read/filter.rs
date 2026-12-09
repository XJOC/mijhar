//! The conditions of a `filters` list.

use serde_json::Value;

use super::clause::Clause;
use super::expr::{field, operand, unit};
use crate::mbql::ast::{Amount, CompareOp, Expr, Filter, TextMatch};
use crate::mbql::refusal::Refusal;

pub(super) fn filter(value: &Value) -> Result<Filter, Refusal> {
    let c = Clause::parse(value)?;
    match c.name {
        "and" | "or" => {
            c.allow(&[])?;
            let parts = c.args_between(1, usize::MAX, "one or more conditions")?;
            let parts = parts.iter().map(filter).collect::<Result<_, _>>()?;
            Ok(if c.name == "and" {
                Filter::And(parts)
            } else {
                Filter::Or(parts)
            })
        }
        "not" => {
            c.allow(&[])?;
            match c.args {
                [inner] => Ok(Filter::Not(Box::new(filter(inner)?))),
                _ => Err(c.shape("one condition")),
            }
        }
        "=" | "!=" | "in" | "not-in" => equals(&c),
        "<" | "<=" | ">" | ">=" => compare(&c),
        "between" => between(&c),
        "is-null" | "not-null" | "is-empty" | "not-empty" => null_check(&c),
        "contains" | "does-not-contain" | "starts-with" | "ends-with" => text(&c),
        "time-interval" => interval(&c),
        "relative-time-interval" => relative_interval(&c),
        other => Err(Refusal::UnknownClause(other.to_owned())),
    }
}

fn equals(c: &Clause<'_>) -> Result<Filter, Refusal> {
    c.allow(&[])?;
    let args = c.args_between(2, usize::MAX, "a column and one or more values")?;
    let mut exprs: Vec<Expr> = args.iter().map(operand).collect::<Result<_, _>>()?;
    // `=` is symmetric, and the builder writes a value before the column.
    if c.name == "=" && exprs.len() == 2 && matches!(exprs[0], Expr::Value(_)) {
        exprs.swap(0, 1);
    }
    let mut exprs = exprs.into_iter();
    let operand = match exprs.next() {
        Some(first) if !matches!(first, Expr::Value(_)) => first,
        _ => return Err(c.shape("a column or calculation first")),
    };
    Ok(Filter::Equals {
        negated: matches!(c.name, "!=" | "not-in"),
        operand,
        values: exprs.collect(),
    })
}

fn compare(c: &Clause<'_>) -> Result<Filter, Refusal> {
    c.allow(&[])?;
    let [left, right] = c.args_between(2, 2, "a column and a value")? else {
        return Err(c.shape("a column and a value"));
    };
    let op = match c.name {
        "<" => CompareOp::Less,
        "<=" => CompareOp::LessOrEqual,
        ">" => CompareOp::Greater,
        _ => CompareOp::GreaterOrEqual,
    };
    Ok(Filter::Compare {
        op,
        operand: operand(left)?,
        value: operand(right)?,
    })
}

fn between(c: &Clause<'_>) -> Result<Filter, Refusal> {
    c.allow(&[])?;
    let [value, low, high] = c.args_between(3, 3, "a column and two values")? else {
        return Err(c.shape("a column and two values"));
    };
    Ok(Filter::Between {
        operand: operand(value)?,
        low: operand(low)?,
        high: operand(high)?,
    })
}

fn null_check(c: &Clause<'_>) -> Result<Filter, Refusal> {
    c.allow(&[])?;
    let [value] = c.args_between(1, 1, "one column")? else {
        return Err(c.shape("one column"));
    };
    let negated = matches!(c.name, "not-null" | "not-empty");
    let operand = operand(value)?;
    Ok(if c.name.ends_with("empty") {
        Filter::Empty { negated, operand }
    } else {
        Filter::Null { negated, operand }
    })
}

fn text(c: &Clause<'_>) -> Result<Filter, Refusal> {
    c.allow(&["case-sensitive"])?;
    let args = c.args_between(2, usize::MAX, "a column and one or more texts")?;
    let Some((column, values)) = args.split_first() else {
        return Err(c.shape("a column and one or more texts"));
    };
    let kind = match c.name {
        "starts-with" => TextMatch::StartsWith,
        "ends-with" => TextMatch::EndsWith,
        _ => TextMatch::Contains,
    };
    Ok(Filter::Text {
        kind,
        negated: c.name == "does-not-contain",
        case_sensitive: c.bool_opt("case-sensitive", true)?,
        operand: operand(column)?,
        values: values.iter().map(operand).collect::<Result<_, _>>()?,
    })
}

fn interval(c: &Clause<'_>) -> Result<Filter, Refusal> {
    c.allow(&["include-current"])?;
    let [column, amount, Value::String(unit_name)] =
        c.args_between(3, 3, "a column, a number or `current`, and a unit")?
    else {
        return Err(c.shape("a column, a number or `current`, and a unit"));
    };
    let amount = match amount {
        Value::String(word) if word == "current" => Amount::Current,
        Value::Number(n) => Amount::Periods(n.as_i64().ok_or_else(|| c.shape("a whole number"))?),
        _ => return Err(c.shape("a whole number or `current`")),
    };
    Ok(Filter::Interval {
        operand: Expr::Field(field(column)?),
        amount,
        unit: unit(unit_name)?,
        include_current: c.bool_opt("include-current", false)?,
    })
}

fn relative_interval(c: &Clause<'_>) -> Result<Filter, Refusal> {
    c.allow(&[])?;
    let shape = "a column, a whole number, a unit, a whole number and a unit";
    let [
        column,
        Value::Number(periods),
        Value::String(unit_name),
        Value::Number(offset),
        Value::String(offset_unit),
    ] = c.args_between(5, 5, shape)?
    else {
        return Err(c.shape(shape));
    };
    let whole = |n: &serde_json::Number| n.as_i64().ok_or_else(|| c.shape("a whole number"));
    Ok(Filter::RelativeInterval {
        operand: Expr::Field(field(column)?),
        periods: whole(periods)?,
        unit: unit(unit_name)?,
        offset: whole(offset)?,
        offset_unit: unit(offset_unit)?,
    })
}
