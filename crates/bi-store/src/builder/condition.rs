//! The rules of one condition: the fields its operation owns, how many
//! values it takes, and what each value must look like.

use super::validate::{BuilderIssue, Rule, issue};
use super::{Condition, Op, text};

const LIST_VALUES: std::ops::RangeInclusive<usize> = 1..=100;
const LAST_COUNT: std::ops::RangeInclusive<u32> = 1..=1000;

/// Which of the optional fields an operation owns.
#[derive(Default)]
struct Owned {
    values: bool,
    last: bool,
    filter: bool,
    range: bool,
}

fn owned(op: Op) -> Owned {
    let none = Owned::default();
    match op {
        Op::Empty | Op::NotEmpty | Op::Null | Op::NotNull => none,
        Op::Last => Owned { last: true, ..none },
        Op::Filter | Op::FilterMonth => Owned {
            filter: true,
            ..none
        },
        Op::FilterRange => Owned {
            range: true,
            ..none
        },
        _ => Owned {
            values: true,
            ..none
        },
    }
}

/// What every value of an operation must be, besides its length and characters.
#[derive(Clone, Copy)]
enum Kind {
    Text,
    Number,
    Date,
    /// `between`: two numbers or two days, never one of each.
    Pair,
}

fn kind_of(op: Op) -> Kind {
    match op {
        Op::Eq | Op::Ne | Op::Gt | Op::Gte | Op::Lt | Op::Lte => Kind::Number,
        Op::On | Op::Before | Op::After => Kind::Date,
        Op::Between => Kind::Pair,
        _ => Kind::Text,
    }
}

pub(super) fn check(condition: &Condition, path: &str) -> Result<(), BuilderIssue> {
    let own = owned(condition.op);
    let stray = [
        ("values", condition.values.is_some() && !own.values),
        ("unit", condition.unit.is_some() && !own.last),
        ("count", condition.count.is_some() && !own.last),
        ("current", condition.current.is_some() && !own.last),
        ("filter", condition.filter.is_some() && !own.filter),
        ("from", condition.from.is_some() && !own.range),
        ("to", condition.to.is_some() && !own.range),
    ];
    if let Some((field, _)) = stray.iter().find(|(_, present)| *present) {
        return Err(issue(format!("{path}.{field}"), Rule::NotAllowed));
    }
    if own.values {
        check_values(condition, path)?;
    }
    if own.last {
        check_last(condition, path)?;
    }
    if own.filter {
        let at = format!("{path}.filter");
        let name = condition.filter.as_deref();
        text::name(name.ok_or_else(|| issue(at.clone(), Rule::Missing))?)
            .map_err(|rule| issue(at, rule))?;
    }
    if own.range {
        check_range(condition, path)?;
    }
    Ok(())
}

fn check_range(condition: &Condition, path: &str) -> Result<(), BuilderIssue> {
    if condition.from.is_none() && condition.to.is_none() {
        return Err(issue(path.to_owned(), Rule::Missing));
    }
    for (side, name) in [("from", &condition.from), ("to", &condition.to)] {
        if let Some(name) = name {
            text::name(name).map_err(|rule| issue(format!("{path}.{side}"), rule))?;
        }
    }
    Ok(())
}

fn check_last(condition: &Condition, path: &str) -> Result<(), BuilderIssue> {
    if condition.unit.is_none() {
        return Err(issue(format!("{path}.unit"), Rule::Missing));
    }
    let count = condition
        .count
        .ok_or_else(|| issue(format!("{path}.count"), Rule::Missing))?;
    if !LAST_COUNT.contains(&count) {
        return Err(issue(format!("{path}.count"), Rule::BadCount));
    }
    if condition.current.is_none() {
        return Err(issue(format!("{path}.current"), Rule::Missing));
    }
    Ok(())
}

fn check_values(condition: &Condition, path: &str) -> Result<(), BuilderIssue> {
    let at = format!("{path}.values");
    let values = condition
        .values
        .as_deref()
        .ok_or_else(|| issue(at.clone(), Rule::Missing))?;
    let op = condition.op;
    let count_fits = match op {
        Op::Is | Op::IsNot | Op::Eq | Op::Ne => LIST_VALUES.contains(&values.len()),
        Op::Between => values.len() == 2,
        _ => values.len() == 1,
    };
    if !count_fits {
        return Err(issue(at, Rule::BadCount));
    }
    let kind = kind_of(op);
    for (index, value) in values.iter().enumerate() {
        let shape = match op {
            Op::Contains | Op::StartsWith => text::like_value(value),
            _ => text::value(value),
        };
        shape
            .and_then(|()| kind_fits(kind, value))
            .map_err(|rule| issue(format!("{at}[{index}]"), rule))?;
    }
    let one_kind =
        values.iter().all(|v| text::is_number(v)) || values.iter().all(|v| text::is_date(v));
    if matches!(kind, Kind::Pair) && !one_kind {
        return Err(issue(at, Rule::BadValue));
    }
    Ok(())
}

fn kind_fits(kind: Kind, value: &str) -> Result<(), Rule> {
    let fits = match kind {
        Kind::Text | Kind::Pair => true,
        Kind::Number => text::is_number(value),
        Kind::Date => text::is_date(value),
    };
    if fits { Ok(()) } else { Err(Rule::BadValue) }
}
