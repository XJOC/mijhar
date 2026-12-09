//! One condition as SQL. The browser's `conditionSql.ts` writes the same
//! text, byte for byte.

use super::sql_text::{column_sql, period_start_sql, quote_text};
use super::{BuilderDef, Condition, LastUnit, Op, text};

/// The parts of a condition that always apply, and the parts that apply only
/// when a filter has a value, each already wrapped as `[[AND …]]`.
#[derive(Default)]
pub(super) struct ConditionParts {
    pub(super) fixed: Vec<String>,
    pub(super) optional: Vec<String>,
}

fn fixed(parts: Vec<String>) -> ConditionParts {
    ConditionParts {
        fixed: parts,
        optional: Vec::new(),
    }
}

fn one(part: String) -> ConditionParts {
    fixed(vec![part])
}

fn optional(parts: Vec<String>) -> ConditionParts {
    ConditionParts {
        fixed: Vec::new(),
        optional: parts.iter().map(|part| format!("[[AND {part}]]")).collect(),
    }
}

/// The value at `index`, empty when there is none: `validate` has already
/// counted the values of every operation.
fn value(condition: &Condition, index: usize) -> &str {
    condition
        .values
        .as_deref()
        .and_then(|values| values.get(index))
        .map_or("", String::as_str)
}

fn all_values(condition: &Condition) -> impl Iterator<Item = &String> {
    condition.values.iter().flatten()
}

/// `is_not` and `ne` keep the rows where the column is NULL, as Metabase does.
fn list_condition(column: &str, values: &[String], negate: bool) -> ConditionParts {
    let text = match values {
        [only] => format!("{column} {} {only}", if negate { "<>" } else { "=" }),
        _ => {
            let word = if negate { "NOT IN" } else { "IN" };
            format!("{column} {word} ({})", values.join(", "))
        }
    };
    one(if negate {
        format!("({text} OR {column} IS NULL)")
    } else {
        text
    })
}

fn unit_word(unit: LastUnit) -> &'static str {
    match unit {
        LastUnit::Day => "DAY",
        LastUnit::Month => "MONTH",
        LastUnit::Quarter => "QUARTER",
        LastUnit::Year => "YEAR",
    }
}

fn last_condition(column: &str, condition: &Condition) -> ConditionParts {
    // `validate` requires all three of a `last` condition.
    let (Some(unit), Some(count), Some(current)) =
        (condition.unit, condition.count, condition.current)
    else {
        return ConditionParts::default();
    };
    let word = unit_word(unit);
    let start = period_start_sql(unit);
    if !current {
        return fixed(vec![
            format!("{column} >= {start} - INTERVAL {count} {word}"),
            format!("{column} < {start}"),
        ]);
    }
    // The running period is the first of the `count`, so only count - 1
    // earlier ones come before it.
    let back = count.saturating_sub(1);
    let from = if back == 0 {
        start.clone()
    } else {
        format!("{start} - INTERVAL {back} {word}")
    };
    fixed(vec![
        format!("{column} >= {from}"),
        format!("{column} < {start} + INTERVAL 1 {word}"),
    ])
}

fn day_after(day: &str) -> String {
    format!("{} + INTERVAL 1 DAY", quote_text(day))
}

fn between_condition(column: &str, first: &str, second: &str) -> ConditionParts {
    // The format tells a range of days from a range of numbers: the definition
    // carries no column type.
    if text::is_date(first) {
        return fixed(vec![
            format!("{column} >= {}", quote_text(first)),
            format!("{column} < {}", day_after(second)),
        ]);
    }
    one(format!("{column} BETWEEN {first} AND {second}"))
}

/// The operations that take their value from a dashboard filter.
fn filter_condition(column: &str, condition: &Condition) -> ConditionParts {
    let filter = condition.filter.as_deref().unwrap_or_default();
    match condition.op {
        Op::Filter => optional(vec![format!("{column} IN ({{{{{filter}}}}})")]),
        Op::FilterMonth => {
            let start = format!("DATE_FORMAT({{{{{filter}}}}}, '%Y-%m-01')");
            optional(vec![format!(
                "{column} >= {start} AND {column} < {start} + INTERVAL 1 MONTH"
            )])
        }
        _ => {
            let from = condition.from.as_ref();
            let to = condition.to.as_ref();
            let from = from.map(|name| format!("{column} >= {{{{{name}}}}}"));
            let to = to.map(|name| format!("{column} < {{{{{name}}}}} + INTERVAL 1 DAY"));
            optional(from.into_iter().chain(to).collect())
        }
    }
}

pub(super) fn condition_parts(def: &BuilderDef, condition: &Condition) -> ConditionParts {
    let column = column_sql(def, &condition.column);
    let column = column.as_str();
    let first = value(condition, 0);
    let negate = matches!(condition.op, Op::IsNot | Op::Ne);
    let compare = |sign: &str| one(format!("{column} {sign} {first}"));
    match condition.op {
        Op::Is | Op::IsNot => {
            let quoted: Vec<String> = all_values(condition).map(|v| quote_text(v)).collect();
            list_condition(column, &quoted, negate)
        }
        Op::Eq | Op::Ne => {
            let numbers: Vec<String> = all_values(condition).cloned().collect();
            list_condition(column, &numbers, negate)
        }
        Op::Contains => one(format!(
            "{column} LIKE {}",
            quote_text(&format!("%{first}%"))
        )),
        Op::StartsWith => one(format!(
            "{column} LIKE {}",
            quote_text(&format!("{first}%"))
        )),
        Op::Empty => one(format!("({column} IS NULL OR {column} = '')")),
        Op::NotEmpty => one(format!("({column} IS NOT NULL AND {column} <> '')")),
        Op::Null => one(format!("{column} IS NULL")),
        Op::NotNull => one(format!("{column} IS NOT NULL")),
        Op::Gt => compare(">"),
        Op::Gte => compare(">="),
        Op::Lt => compare("<"),
        Op::Lte => compare("<="),
        Op::Between => between_condition(column, first, value(condition, 1)),
        Op::On => fixed(vec![
            format!("{column} >= {}", quote_text(first)),
            format!("{column} < {}", day_after(first)),
        ]),
        Op::Before => one(format!("{column} < {}", quote_text(first))),
        Op::After => one(format!("{column} >= {}", day_after(first))),
        Op::Last => last_condition(column, condition),
        Op::Filter | Op::FilterRange | Op::FilterMonth => filter_condition(column, condition),
    }
}
