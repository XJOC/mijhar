//! The question's conditions and its dashboard filters as builder
//! conditions. Only the operations of the contract are written; a condition
//! the builder has no operation for makes the whole question not fit.

use bi_store::builder::{ColumnRef, Condition, LastUnit, Op};

use super::{Draft, Unfit};
use crate::classify::CardVariable;
use crate::mbql::ast::{Amount, CompareOp, Expr, Filter, Literal, TextMatch, Unit};
use crate::mbql::params::{Param, ParamKind};

use super::super::civil::{self, Moment};
use super::super::coltype::ColType;

/// For a comparison on a column whose type the builder has no operation for.
const WORDS: &str = "a condition the builder has no operation for";

impl Draft<'_, '_> {
    pub(super) fn conditions(&mut self) -> Result<Vec<Condition>, Unfit> {
        let parts = self.parts;
        let mut out = Vec::new();
        for filter in &parts.stage.filters {
            self.filter(filter, &mut out)?;
        }
        for (param, places) in parts.params {
            let variables = parts.variables.get(places.clone()).unwrap_or_default();
            out.push(self.param(param, variables)?);
        }
        Ok(out)
    }

    fn filter(&mut self, filter: &Filter, out: &mut Vec<Condition>) -> Result<(), Unfit> {
        let condition = match filter {
            Filter::And(parts) => {
                for part in parts {
                    self.filter(part, out)?;
                }
                return Ok(());
            }
            Filter::Or(_) | Filter::Not(_) => {
                return Err(Unfit::Shape("an OR or a NOT between conditions"));
            }
            Filter::Equals {
                negated,
                operand,
                values,
            } => self.equals(*negated, operand, values)?,
            Filter::Compare { op, operand, value } => self.compare(*op, operand, value)?,
            Filter::Between { operand, low, high } => self.between(operand, low, high)?,
            Filter::Null { negated, operand } => {
                let (column, _) = self.typed(operand)?;
                plain(column, if *negated { Op::NotNull } else { Op::Null })
            }
            Filter::Empty { negated, operand } => {
                let (column, ty) = self.typed(operand)?;
                let op = match (ty, negated) {
                    (ColType::Text, false) => Op::Empty,
                    (ColType::Text, true) => Op::NotEmpty,
                    (_, false) => Op::Null,
                    (_, true) => Op::NotNull,
                };
                plain(column, op)
            }
            Filter::Text {
                kind,
                negated,
                operand,
                values,
                ..
            } => self.text(*kind, *negated, operand, values)?,
            Filter::Interval {
                operand,
                amount,
                unit,
                include_current,
            } => self.interval(operand, *amount, *unit, *include_current)?,
            Filter::RelativeInterval { .. } => {
                return Err(Unfit::Shape("a relative-time-interval"));
            }
        };
        out.push(condition);
        Ok(())
    }

    /// The column a condition tests, and the kind of value it holds.
    fn typed(&mut self, operand: &Expr) -> Result<(ColumnRef, ColType), Unfit> {
        let ty = self.scope.expr(operand)?.ty;
        Ok((self.operand_ref(operand)?, ty))
    }

    fn equals(
        &mut self,
        negated: bool,
        operand: &Expr,
        values: &[Expr],
    ) -> Result<Condition, Unfit> {
        let (column, ty) = self.typed(operand)?;
        match ty {
            ColType::Text => {
                let op = if negated { Op::IsNot } else { Op::Is };
                Ok(valued(column, op, texts(values)?))
            }
            ColType::Number => {
                let op = if negated { Op::Ne } else { Op::Eq };
                Ok(valued(column, op, numbers(values)?))
            }
            ColType::Date | ColType::DateTime if !negated => match values {
                [one] => Ok(valued(column, Op::On, vec![day(one)?])),
                _ => Err(Unfit::Shape("a date equal to several days")),
            },
            ColType::Date | ColType::DateTime => {
                Err(Unfit::Shape("a date that is not equal to a day"))
            }
            ColType::Bool | ColType::Other => Err(Unfit::Shape(WORDS)),
        }
    }

    fn compare(&mut self, op: CompareOp, operand: &Expr, value: &Expr) -> Result<Condition, Unfit> {
        let (column, ty) = self.typed(operand)?;
        match ty {
            ColType::Number => {
                let op = match op {
                    CompareOp::Less => Op::Lt,
                    CompareOp::LessOrEqual => Op::Lte,
                    CompareOp::Greater => Op::Gt,
                    CompareOp::GreaterOrEqual => Op::Gte,
                };
                Ok(valued(column, op, vec![number(value)?]))
            }
            // After a day is all of the days after it, and before a day is
            // none of it, which is what `after` and `before` write.
            ColType::Date | ColType::DateTime => match op {
                CompareOp::Less => Ok(valued(column, Op::Before, vec![day(value)?])),
                CompareOp::Greater => Ok(valued(column, Op::After, vec![day(value)?])),
                CompareOp::LessOrEqual | CompareOp::GreaterOrEqual => {
                    Err(Unfit::Shape("a date compared with the day itself included"))
                }
            },
            _ => Err(Unfit::Shape(WORDS)),
        }
    }

    fn between(&mut self, operand: &Expr, low: &Expr, high: &Expr) -> Result<Condition, Unfit> {
        let (column, ty) = self.typed(operand)?;
        match ty {
            ColType::Number => Ok(valued(
                column,
                Op::Between,
                vec![number(low)?, number(high)?],
            )),
            ColType::Date | ColType::DateTime => {
                Ok(valued(column, Op::Between, vec![day(low)?, day(high)?]))
            }
            _ => Err(Unfit::Shape(WORDS)),
        }
    }

    fn text(
        &mut self,
        kind: TextMatch,
        negated: bool,
        operand: &Expr,
        values: &[Expr],
    ) -> Result<Condition, Unfit> {
        let op = match (kind, negated) {
            (TextMatch::Contains, false) => Op::Contains,
            (TextMatch::StartsWith, false) => Op::StartsWith,
            _ => return Err(Unfit::Shape("a text condition the builder does not write")),
        };
        let (column, _) = self.typed(operand)?;
        match texts(values)?.as_slice() {
            [one] => Ok(valued(column, op, vec![one.clone()])),
            _ => Err(Unfit::Shape("a text condition with several values")),
        }
    }

    fn interval(
        &mut self,
        operand: &Expr,
        amount: Amount,
        unit: Unit,
        include_current: bool,
    ) -> Result<Condition, Unfit> {
        let (column, _) = self.typed(operand)?;
        // Metabase counts the periods before the current one and then adds
        // it when `include-current` is set; the builder's `count` holds the
        // current one in its number, so that case is one more.
        let (count, current) = match amount {
            Amount::Current => (1, true),
            Amount::Periods(n) if n < 0 => {
                let before = u32::try_from(n.unsigned_abs())
                    .map_err(|_| Unfit::Shape("a period count past what the builder holds"))?;
                (before + u32::from(include_current), include_current)
            }
            Amount::Periods(_) => return Err(Unfit::Shape("a period that has not come yet")),
        };
        let unit = match unit {
            Unit::Day => LastUnit::Day,
            Unit::Month => LastUnit::Month,
            Unit::Quarter => LastUnit::Quarter,
            Unit::Year => LastUnit::Year,
        };
        Ok(Condition {
            unit: Some(unit),
            count: Some(count),
            current: Some(current),
            ..plain(column, Op::Last)
        })
    }

    /// A dashboard filter, which fills the variables the translator wrote.
    fn param(&mut self, param: &Param, variables: &[CardVariable]) -> Result<Condition, Unfit> {
        if param.field.via.is_some() {
            return Err(Unfit::Shape(
                "a dashboard filter on a column through a foreign key",
            ));
        }
        let column = self.column(&param.field)?;
        let name = |index: usize| variables.get(index).map(|v| v.name.clone());
        let missing = Unfit::Shape("a dashboard filter without its variables");
        Ok(match param.kind {
            ParamKind::Range => Condition {
                from: Some(name(0).ok_or(missing.clone())?),
                to: Some(name(1).ok_or(missing)?),
                ..plain(column, Op::FilterRange)
            },
            ParamKind::Month => Condition {
                filter: Some(name(0).ok_or(missing)?),
                ..plain(column, Op::FilterMonth)
            },
            ParamKind::Text => Condition {
                filter: Some(name(0).ok_or(missing)?),
                ..plain(column, Op::Filter)
            },
        })
    }
}

fn plain(column: ColumnRef, op: Op) -> Condition {
    Condition {
        column,
        op,
        values: None,
        unit: None,
        count: None,
        current: None,
        filter: None,
        from: None,
        to: None,
    }
}

fn valued(column: ColumnRef, op: Op, values: Vec<String>) -> Condition {
    Condition {
        values: Some(values),
        ..plain(column, op)
    }
}

fn texts(values: &[Expr]) -> Result<Vec<String>, Unfit> {
    values
        .iter()
        .map(|value| match value {
            Expr::Value(Literal::Text(text)) => Ok(text.clone()),
            _ => Err(Unfit::Shape("a value that is not a typed text")),
        })
        .collect()
}

fn numbers(values: &[Expr]) -> Result<Vec<String>, Unfit> {
    values.iter().map(number).collect()
}

/// A number as the builder writes it: digits, a sign, one point.
fn number(value: &Expr) -> Result<String, Unfit> {
    let Expr::Value(Literal::Number(text)) = value else {
        return Err(Unfit::Shape("a value that is not a typed number"));
    };
    let digits = text.strip_prefix('-').unwrap_or(text);
    let (whole, fraction) = digits.split_once('.').unwrap_or((digits, "1"));
    let all_digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if all_digits(whole) && all_digits(fraction) {
        Ok(text.clone())
    } else {
        Err(Unfit::Shape("a number the builder does not write"))
    }
}

/// A typed day, without a time.
fn day(value: &Expr) -> Result<String, Unfit> {
    let Expr::Value(Literal::Text(typed)) = value else {
        return Err(Unfit::Shape("a value that is not a typed day"));
    };
    match civil::parse(typed) {
        Some(Moment::Day(day)) => Ok(day.to_string()),
        _ => Err(Unfit::Shape("a date with a time of day")),
    }
}
