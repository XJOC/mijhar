//! Conditions as SQL. Each one comes back safe to join with `AND`: a
//! condition that holds an `OR` is already in parentheses.
//!
//! Metabase's behaviour is kept where it differs from plain SQL: `!=`,
//! `not-in` and `does-not-contain` keep the rows where the column is NULL,
//! and a date without a time on a datetime column means the whole day.

use super::civil::{self, Date, Moment};
use super::coltype::ColType;
use super::ident::text;
use super::interval;
use super::scope::{Scope, Sql};
use crate::mbql::ast::{CompareOp, Expr, Filter, Literal, TextMatch};
use crate::mbql::refusal::Refusal;

/// A value the column is compared with.
enum Operand {
    /// A date typed without a time, on a datetime column: all of that day.
    Day(Date),
    Sql(String),
}

impl Scope<'_> {
    pub(super) fn filter(&mut self, filter: &Filter) -> Result<String, Refusal> {
        match filter {
            Filter::Equals {
                negated,
                operand,
                values,
            } => self.equals(*negated, operand, values),
            Filter::Compare { op, operand, value } => self.compare(*op, operand, value),
            Filter::Between { operand, low, high } => self.between(operand, low, high),
            Filter::Null { negated, operand } => {
                let column = self.column(operand)?;
                Ok(format!("{} IS {}NULL", column.text, not(*negated)))
            }
            Filter::Empty { negated, operand } => self.empty(*negated, operand),
            Filter::Text {
                kind,
                negated,
                case_sensitive,
                operand,
                values,
            } => self.like(*kind, *negated, *case_sensitive, operand, values),
            Filter::Interval {
                operand,
                amount,
                unit,
                include_current,
            } => {
                let bounds = interval::bounds(*amount, *unit, *include_current);
                self.range("time-interval", operand, bounds)
            }
            Filter::RelativeInterval {
                operand,
                periods,
                unit,
                offset,
                offset_unit,
            } => {
                let bounds = interval::relative_bounds(*periods, *unit, *offset, *offset_unit);
                self.range("relative-time-interval", operand, bounds)
            }
            Filter::And(parts) => self.all(parts, " AND "),
            Filter::Or(parts) => self.all(parts, " OR "),
            Filter::Not(inner) => {
                let flipped = negate(inner)?;
                self.filter(&flipped)
            }
        }
    }

    /// A date column inside `[from, to)`, written as two plain comparisons
    /// so an index on the column can be used.
    fn range(
        &mut self,
        clause: &str,
        operand: &Expr,
        bounds: Result<(String, String), Refusal>,
    ) -> Result<String, Refusal> {
        let column = self.column(operand)?;
        if !column.ty.is_temporal() {
            return Err(Refusal::type_error(clause, "the column is not a date"));
        }
        let (from, to) = bounds?;
        let c = &column.text;
        Ok(format!("({c} >= {from} AND {c} < {to})"))
    }

    fn all(&mut self, parts: &[Filter], joiner: &str) -> Result<String, Refusal> {
        let parts = parts
            .iter()
            .map(|part| self.filter(part))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(format!("({})", parts.join(joiner)))
    }

    /// The column a condition tests. A date grouped by a unit is a
    /// calculation, and comparing it would need Metabase's own rules for
    /// what a date means in that unit.
    fn column(&mut self, operand: &Expr) -> Result<Sql, Refusal> {
        if matches!(operand, Expr::Field(field) if field.unit.is_some()) {
            return Err(Refusal::Cannot("a date unit inside a condition"));
        }
        self.expr(operand)
    }

    fn operand(&mut self, ty: ColType, value: &Expr, clause: &str) -> Result<Operand, Refusal> {
        let mismatch = || Refusal::type_error(clause, "the value does not fit the column's type");
        match (value, ty) {
            (Expr::Value(Literal::Text(typed)), ColType::Text) => Ok(Operand::Sql(text(typed)?)),
            (Expr::Value(Literal::Text(typed)), ColType::Date) => match civil::parse(typed) {
                Some(Moment::Day(day)) => Ok(Operand::Sql(text(&day.to_string())?)),
                _ => Err(mismatch()),
            },
            (Expr::Value(Literal::Text(typed)), ColType::DateTime) => match civil::parse(typed) {
                Some(Moment::Day(day)) => Ok(Operand::Day(day)),
                Some(Moment::Time(time)) => Ok(Operand::Sql(text(&time)?)),
                None => Err(mismatch()),
            },
            (Expr::Value(Literal::Number(number)), ColType::Number) => {
                Ok(Operand::Sql(number.clone()))
            }
            (Expr::Value(Literal::Bool(flag)), ColType::Bool) => Ok(Operand::Sql(
                if *flag { "TRUE" } else { "FALSE" }.to_owned(),
            )),
            (Expr::Value(_), _) => Err(mismatch()),
            (other, _) => Ok(Operand::Sql(self.expr(other)?.text)),
        }
    }

    fn equals(
        &mut self,
        negated: bool,
        operand: &Expr,
        values: &[Expr],
    ) -> Result<String, Refusal> {
        let clause = if negated { "!=" } else { "=" };
        let column = self.column(operand)?;
        let c = &column.text;
        let values = values
            .iter()
            .map(|v| self.operand(column.ty, v, clause))
            .collect::<Result<Vec<_>, _>>()?;
        if values.iter().all(|v| matches!(v, Operand::Sql(_))) {
            return Ok(plain_equals(c, negated, &values));
        }
        let terms = values
            .iter()
            .map(|v| day_term(c, negated, v))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(match (negated, terms.as_slice()) {
            (false, [one]) => one.clone(),
            (false, many) => format!("({})", many.join(" OR ")),
            (true, [one]) => format!("({one} OR {c} IS NULL)"),
            (true, many) => {
                let each: Vec<String> = many.iter().map(|t| format!("({t})")).collect();
                format!("({} OR {c} IS NULL)", each.join(" AND "))
            }
        })
    }

    fn compare(&mut self, op: CompareOp, operand: &Expr, value: &Expr) -> Result<String, Refusal> {
        let column = self.column(operand)?;
        if matches!(column.ty, ColType::Bool | ColType::Other) {
            return Err(Refusal::type_error(
                "comparison",
                "the column cannot be ordered",
            ));
        }
        let value = self.operand(column.ty, value, "comparison")?;
        compare_sql(&column.text, op, &value)
    }

    fn between(&mut self, operand: &Expr, low: &Expr, high: &Expr) -> Result<String, Refusal> {
        let column = self.column(operand)?;
        if matches!(column.ty, ColType::Bool | ColType::Other) {
            return Err(Refusal::type_error(
                "between",
                "the column cannot be ordered",
            ));
        }
        let c = &column.text;
        let low = self.operand(column.ty, low, "between")?;
        let high = self.operand(column.ty, high, "between")?;
        if let (Operand::Sql(low), Operand::Sql(high)) = (&low, &high) {
            return Ok(format!("{c} BETWEEN {low} AND {high}"));
        }
        let from = compare_sql(c, CompareOp::GreaterOrEqual, &low)?;
        let to = compare_sql(c, CompareOp::LessOrEqual, &high)?;
        Ok(format!("({from} AND {to})"))
    }

    fn empty(&mut self, negated: bool, operand: &Expr) -> Result<String, Refusal> {
        let column = self.column(operand)?;
        let c = &column.text;
        match (column.ty, negated) {
            (ColType::Other, _) => Err(Refusal::type_error(
                "is-empty",
                "the column's type is unknown",
            )),
            (ColType::Text, false) => Ok(format!("({c} IS NULL OR {c} = '')")),
            (ColType::Text, true) => Ok(format!("({c} IS NOT NULL AND {c} <> '')")),
            (_, negated) => Ok(format!("{c} IS {}NULL", not(negated))),
        }
    }

    fn like(
        &mut self,
        kind: TextMatch,
        negated: bool,
        case_sensitive: bool,
        operand: &Expr,
        values: &[Expr],
    ) -> Result<String, Refusal> {
        let column = self.column(operand)?;
        if column.ty != ColType::Text {
            return Err(Refusal::type_error("contains", "the column is not text"));
        }
        let c = &column.text;
        let mut terms = Vec::with_capacity(values.len());
        for value in values {
            let Expr::Value(Literal::Text(typed)) = value else {
                return Err(Refusal::type_error(
                    "contains",
                    "the value must be a typed text",
                ));
            };
            let typed = escape_like(typed);
            let pattern = match kind {
                TextMatch::Contains => format!("%{typed}%"),
                TextMatch::StartsWith => format!("{typed}%"),
                TextMatch::EndsWith => format!("%{typed}"),
            };
            let pattern = text(&pattern)?;
            let like = if negated { "NOT LIKE" } else { "LIKE" };
            terms.push(if case_sensitive {
                format!("{c} {like} {pattern} ESCAPE '!'")
            } else {
                format!("LOWER({c}) {like} LOWER({pattern}) ESCAPE '!'")
            });
        }
        Ok(match (negated, terms.as_slice()) {
            (false, [one]) => one.clone(),
            (false, many) => format!("({})", many.join(" OR ")),
            (true, [one]) => format!("({one} OR {c} IS NULL)"),
            (true, many) => format!("(({}) OR {c} IS NULL)", many.join(" AND ")),
        })
    }
}

/// What the author typed is text to find, so the characters a LIKE
/// pattern reads specially get `!` in front. `!` rather than `\` because
/// a backslash escape depends on the server's `sql_mode`.
fn escape_like(typed: &str) -> String {
    let mut out = String::with_capacity(typed.len());
    for c in typed.chars() {
        if matches!(c, '!' | '%' | '_') {
            out.push('!');
        }
        out.push(c);
    }
    out
}

fn not(negated: bool) -> &'static str {
    if negated { "NOT " } else { "" }
}

fn plain_equals(c: &str, negated: bool, values: &[Operand]) -> String {
    let list: Vec<&str> = values
        .iter()
        .filter_map(|v| match v {
            Operand::Sql(sql) => Some(sql.as_str()),
            Operand::Day(_) => None,
        })
        .collect();
    match (negated, list.as_slice()) {
        (false, [one]) => format!("{c} = {one}"),
        (false, many) => format!("{c} IN ({})", many.join(", ")),
        (true, [one]) => format!("({c} <> {one} OR {c} IS NULL)"),
        (true, many) => format!("({c} NOT IN ({}) OR {c} IS NULL)", many.join(", ")),
    }
}

/// One value of an equality on a datetime column: the whole day for a
/// date, the instant for anything else.
fn day_term(c: &str, negated: bool, value: &Operand) -> Result<String, Refusal> {
    Ok(match (value, negated) {
        (Operand::Day(day), false) => {
            format!("({c} >= '{day}' AND {c} < '{}')", next(*day)?)
        }
        (Operand::Day(day), true) => format!("{c} < '{day}' OR {c} >= '{}'", next(*day)?),
        (Operand::Sql(sql), false) => format!("{c} = {sql}"),
        (Operand::Sql(sql), true) => format!("{c} <> {sql}"),
    })
}

fn next(day: Date) -> Result<Date, Refusal> {
    day.next_day()
        .ok_or(Refusal::Cannot("a date past the year 9999"))
}

fn compare_sql(c: &str, op: CompareOp, value: &Operand) -> Result<String, Refusal> {
    let symbol = match op {
        CompareOp::Less => "<",
        CompareOp::LessOrEqual => "<=",
        CompareOp::Greater => ">",
        CompareOp::GreaterOrEqual => ">=",
    };
    Ok(match (value, op) {
        (Operand::Sql(sql), _) => format!("{c} {symbol} {sql}"),
        (Operand::Day(day), CompareOp::Less) => format!("{c} < '{day}'"),
        (Operand::Day(day), CompareOp::GreaterOrEqual) => format!("{c} >= '{day}'"),
        // After a day means after all of it, and up to a day includes it.
        (Operand::Day(day), CompareOp::Greater) => format!("{c} >= '{}'", next(*day)?),
        (Operand::Day(day), CompareOp::LessOrEqual) => format!("{c} < '{}'", next(*day)?),
    })
}

/// What `not` means: Metabase turns it into the opposite condition, so the
/// NULL rows follow the opposite's rules.
fn negate(filter: &Filter) -> Result<Filter, Refusal> {
    Ok(match filter {
        Filter::Equals {
            negated,
            operand,
            values,
        } => Filter::Equals {
            negated: !negated,
            operand: operand.clone(),
            values: values.clone(),
        },
        Filter::Compare { op, operand, value } => Filter::Compare {
            op: opposite(*op),
            operand: operand.clone(),
            value: value.clone(),
        },
        Filter::Between { operand, low, high } => {
            let outside = |op, value: &Expr| Filter::Compare {
                op,
                operand: operand.clone(),
                value: value.clone(),
            };
            Filter::Or(vec![
                outside(CompareOp::Less, low),
                outside(CompareOp::Greater, high),
            ])
        }
        Filter::Null { negated, operand } => Filter::Null {
            negated: !negated,
            operand: operand.clone(),
        },
        Filter::Empty { negated, operand } => Filter::Empty {
            negated: !negated,
            operand: operand.clone(),
        },
        Filter::Text {
            kind: TextMatch::Contains,
            negated,
            case_sensitive,
            operand,
            values,
        } => Filter::Text {
            kind: TextMatch::Contains,
            negated: !negated,
            case_sensitive: *case_sensitive,
            operand: operand.clone(),
            values: values.clone(),
        },
        Filter::And(parts) => Filter::Or(parts.iter().map(negate).collect::<Result<_, _>>()?),
        Filter::Or(parts) => Filter::And(parts.iter().map(negate).collect::<Result<_, _>>()?),
        Filter::Not(inner) => (**inner).clone(),
        Filter::Text { .. } | Filter::Interval { .. } | Filter::RelativeInterval { .. } => {
            return Err(Refusal::Cannot(
                "not over starts-with, ends-with or an interval",
            ));
        }
    })
}

fn opposite(op: CompareOp) -> CompareOp {
    match op {
        CompareOp::Less => CompareOp::GreaterOrEqual,
        CompareOp::LessOrEqual => CompareOp::Greater,
        CompareOp::Greater => CompareOp::LessOrEqual,
        CompareOp::GreaterOrEqual => CompareOp::Less,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::super::testing::{condition, fld};
    use crate::mbql::refusal::Refusal;

    fn cond(filter: Value) -> String {
        condition(filter).unwrap()
    }

    /// `["op", {}, field, values...]`.
    fn op(name: &str, field: i64, values: &[Value]) -> Value {
        let mut clause = vec![json!(name), json!({}), fld(field)];
        clause.extend(values.iter().cloned());
        Value::Array(clause)
    }

    const STATUS: &str = "`orders`.`status`";
    const CREATED: &str = "`orders`.`created_at`";

    #[test]
    fn equality_takes_one_value_or_a_list() {
        assert_eq!(
            cond(op("=", 3, &[json!("paid")])),
            format!("{STATUS} = 'paid'")
        );
        assert_eq!(
            cond(op("=", 3, &[json!("a"), json!("b")])),
            format!("{STATUS} IN ('a', 'b')")
        );
        assert_eq!(cond(op("in", 3, &[json!("a")])), format!("{STATUS} = 'a'"));
        assert_eq!(cond(op("=", 5, &[json!(true)])), "`orders`.`paid` = TRUE");
        assert_eq!(cond(op("=", 5, &[json!(false)])), "`orders`.`paid` = FALSE");
        assert_eq!(cond(op("=", 2, &[json!(4)])), "`orders`.`total` = 4");
        assert_eq!(cond(op("=", 9, &[json!("x")])), "`orders`.`kind` = 'x'");
    }

    #[test]
    fn not_equal_keeps_the_rows_where_the_column_is_null() {
        let one = format!("({STATUS} <> 'paid' OR {STATUS} IS NULL)");
        assert_eq!(cond(op("!=", 3, &[json!("paid")])), one);
        let many = format!("({STATUS} NOT IN ('a', 'b') OR {STATUS} IS NULL)");
        assert_eq!(cond(op("not-in", 3, &[json!("a"), json!("b")])), many);
        let six: Vec<Value> = ["a", "b", "c", "d", "e", "f"]
            .iter()
            .map(|s| json!(s))
            .collect();
        let list = "('a', 'b', 'c', 'd', 'e', 'f')";
        assert_eq!(
            cond(op("not-in", 3, &six)),
            format!("({STATUS} NOT IN {list} OR {STATUS} IS NULL)")
        );
    }

    #[test]
    fn a_value_before_the_column_and_two_columns_compare() {
        let reversed = json!(["=", {}, ["value", {"base-type": "type/Text"}, "paid"], fld(3)]);
        assert_eq!(cond(reversed), format!("{STATUS} = 'paid'"));
        let columns = json!(["=", {}, fld(1), fld(8)]);
        assert_eq!(cond(columns), "`orders`.`id` = `orders`.`customer_id`");
    }

    #[test]
    fn ordering_comparisons_and_between_on_numbers() {
        assert_eq!(cond(op(">", 2, &[json!(100)])), "`orders`.`total` > 100");
        assert_eq!(cond(op(">=", 2, &[json!(2.5)])), "`orders`.`total` >= 2.5");
        assert_eq!(cond(op("<", 2, &[json!(-1)])), "`orders`.`total` < -1");
        assert_eq!(cond(op("<=", 2, &[json!(7)])), "`orders`.`total` <= 7");
        assert_eq!(
            cond(op("between", 2, &[json!(1), json!(5)])),
            "`orders`.`total` BETWEEN 1 AND 5"
        );
    }

    #[test]
    fn a_date_without_a_time_on_a_datetime_column_means_the_whole_day() {
        let day = &[json!("2024-01-31")];
        let range = format!("({CREATED} >= '2024-01-31' AND {CREATED} < '2024-02-01')");
        assert_eq!(cond(op("=", 4, day)), range);
        assert_eq!(cond(op(">", 4, day)), format!("{CREATED} >= '2024-02-01'"));
        assert_eq!(cond(op(">=", 4, day)), format!("{CREATED} >= '2024-01-31'"));
        assert_eq!(cond(op("<", 4, day)), format!("{CREATED} < '2024-01-31'"));
        assert_eq!(cond(op("<=", 4, day)), format!("{CREATED} < '2024-02-01'"));
        let not =
            format!("({CREATED} < '2024-01-31' OR {CREATED} >= '2024-02-01' OR {CREATED} IS NULL)");
        assert_eq!(cond(op("!=", 4, day)), not);
        let between = op("between", 4, &[json!("2024-01-01"), json!("2024-01-31")]);
        assert_eq!(
            cond(between),
            format!("({CREATED} >= '2024-01-01' AND {CREATED} < '2024-02-01')")
        );
        let two = op("=", 4, &[json!("2024-01-31"), json!("2024-02-29")]);
        let expected = format!(
            "(({CREATED} >= '2024-01-31' AND {CREATED} < '2024-02-01') OR \
             ({CREATED} >= '2024-02-29' AND {CREATED} < '2024-03-01'))"
        );
        assert_eq!(cond(two), expected);
    }

    #[test]
    fn a_time_is_compared_as_it_is_and_a_date_column_takes_dates() {
        let instant = &[json!("2024-01-31T10:30:00")];
        assert_eq!(
            cond(op("=", 4, instant)),
            format!("{CREATED} = '2024-01-31 10:30:00'")
        );
        assert_eq!(
            cond(op(">", 4, instant)),
            format!("{CREATED} > '2024-01-31 10:30:00'")
        );
        let mixed = op(
            "between",
            4,
            &[json!("2024-01-31 10:30:00"), json!("2024-02-01")],
        );
        let expected = format!("({CREATED} >= '2024-01-31 10:30:00' AND {CREATED} < '2024-02-02')");
        assert_eq!(cond(mixed), expected);
        let shipped = "`orders`.`shipped_on`";
        assert_eq!(
            cond(op("=", 7, &[json!("2024-01-31")])),
            format!("{shipped} = '2024-01-31'")
        );
        let between = op("between", 7, &[json!("2024-01-01"), json!("2024-01-31")]);
        assert_eq!(
            cond(between),
            format!("{shipped} BETWEEN '2024-01-01' AND '2024-01-31'")
        );
        assert!(condition(op("=", 7, &[json!("2024-01-31T10:00:00")])).is_err());
        assert!(condition(op("=", 4, &[json!("31/01/2024")])).is_err());
        assert!(condition(op("=", 4, &[json!("2024-02-30")])).is_err());
    }

    #[test]
    fn null_and_empty_checks_follow_the_column_type() {
        assert_eq!(cond(op("is-null", 6, &[])), "`orders`.`note` IS NULL");
        assert_eq!(cond(op("not-null", 6, &[])), "`orders`.`note` IS NOT NULL");
        let note = "`orders`.`note`";
        assert_eq!(
            cond(op("is-empty", 6, &[])),
            format!("({note} IS NULL OR {note} = '')")
        );
        assert_eq!(
            cond(op("not-empty", 6, &[])),
            format!("({note} IS NOT NULL AND {note} <> '')")
        );
        assert_eq!(cond(op("is-empty", 2, &[])), "`orders`.`total` IS NULL");
        assert_eq!(
            cond(op("not-empty", 2, &[])),
            "`orders`.`total` IS NOT NULL"
        );
    }

    #[test]
    fn text_matches_use_like_and_keep_null_for_does_not_contain() {
        let note = "`orders`.`note`";
        assert_eq!(
            cond(op("contains", 6, &[json!("ab")])),
            format!("{note} LIKE '%ab%' ESCAPE '!'")
        );
        assert_eq!(
            cond(op("starts-with", 6, &[json!("ab")])),
            format!("{note} LIKE 'ab%' ESCAPE '!'")
        );
        assert_eq!(
            cond(op("ends-with", 6, &[json!("ab")])),
            format!("{note} LIKE '%ab' ESCAPE '!'")
        );
        let both = op("contains", 6, &[json!("a"), json!("b")]);
        assert_eq!(
            cond(both),
            format!("({note} LIKE '%a%' ESCAPE '!' OR {note} LIKE '%b%' ESCAPE '!')")
        );
        let none = op("does-not-contain", 6, &[json!("a")]);
        assert_eq!(
            cond(none),
            format!("({note} NOT LIKE '%a%' ESCAPE '!' OR {note} IS NULL)")
        );
        let neither = op("does-not-contain", 6, &[json!("a"), json!("b")]);
        let expected = format!(
            "(({note} NOT LIKE '%a%' ESCAPE '!' AND {note} NOT LIKE '%b%' ESCAPE '!') OR {note} IS NULL)"
        );
        assert_eq!(cond(neither), expected);
        let loose = json!(["contains", {"case-sensitive": false}, fld(6), "Ab"]);
        assert_eq!(
            cond(loose),
            format!("LOWER({note}) LIKE LOWER('%Ab%') ESCAPE '!'")
        );
        let loose_not = json!(["does-not-contain", {"case-sensitive": false}, fld(6), "Ab"]);
        let expected =
            format!("(LOWER({note}) NOT LIKE LOWER('%Ab%') ESCAPE '!' OR {note} IS NULL)");
        assert_eq!(cond(loose_not), expected);
    }

    #[test]
    fn like_wildcards_and_the_escape_character_in_a_typed_text_are_escaped() {
        let note = "`orders`.`note`";
        let cases = [
            ("50%", "%50!%%"),
            ("a_b", "%a!_b%"),
            ("a!b", "%a!!b%"),
            (r"a\b", r"%a\\b%"),
        ];
        for (typed, pattern) in cases {
            assert_eq!(
                cond(op("contains", 6, &[json!(typed)])),
                format!("{note} LIKE '{pattern}' ESCAPE '!'"),
                "{typed}"
            );
        }
        assert_eq!(
            cond(op("starts-with", 6, &[json!("_x")])),
            format!("{note} LIKE '!_x%' ESCAPE '!'")
        );
        assert_eq!(
            cond(op("does-not-contain", 6, &[json!("%")])),
            format!("({note} NOT LIKE '%!%%' ESCAPE '!' OR {note} IS NULL)")
        );
        let loose = json!(["ends-with", {"case-sensitive": false}, fld(6), "A_"]);
        assert_eq!(
            cond(loose),
            format!("LOWER({note}) LIKE LOWER('%A!_') ESCAPE '!'")
        );
    }

    #[test]
    fn typed_values_are_escaped_and_placeholders_refused() {
        let tricky = r"it's a\b 50%_";
        assert_eq!(
            cond(op("=", 6, &[json!(tricky)])),
            r"`orders`.`note` = 'it''s a\\b 50%_'"
        );
        assert_eq!(
            cond(op("=", 6, &[json!("مرحبا")])),
            "`orders`.`note` = 'مرحبا'"
        );
        assert_eq!(
            condition(op("=", 6, &[json!("{{x}}")])),
            Err(Refusal::Placeholder)
        );
        assert_eq!(
            condition(op("=", 6, &[json!("a [[b]]")])),
            Err(Refusal::Placeholder)
        );
        assert_eq!(
            condition(op("=", 99, &[json!("x")])),
            Err(Refusal::Backtick("bad`name".to_owned()))
        );
        let injection = r"x' OR '1'='1";
        assert_eq!(
            cond(op("=", 6, &[json!(injection)])),
            "`orders`.`note` = 'x'' OR ''1''=''1'"
        );
    }

    #[test]
    fn a_value_that_does_not_fit_the_column_is_refused() {
        for filter in [
            op("=", 2, &[json!("abc")]),
            op("=", 3, &[json!(5)]),
            op("=", 5, &[json!("yes")]),
            op(">", 5, &[json!(1)]),
            op("contains", 2, &[json!("1")]),
            op("is-empty", 1, &[]).clone(),
        ] {
            let result = condition(filter.clone());
            if filter[0] == "is-empty" {
                assert!(result.is_ok());
            } else {
                assert!(matches!(result, Err(Refusal::Type { .. })), "{filter}");
            }
        }
    }

    #[test]
    fn a_time_interval_is_a_range_on_the_column_itself() {
        let last = json!(["time-interval", {}, fld(4), -30, "day"]);
        let expected =
            format!("({CREATED} >= CURDATE() - INTERVAL 30 DAY AND {CREATED} < CURDATE())");
        assert_eq!(cond(last), expected);
        let with_today = json!(["time-interval", {"include-current": true}, fld(4), -30, "day"]);
        let expected = format!(
            "({CREATED} >= CURDATE() - INTERVAL 30 DAY AND {CREATED} < CURDATE() + INTERVAL 1 DAY)"
        );
        assert_eq!(cond(with_today), expected);
        let month = json!(["time-interval", {}, fld(4), "current", "month"]);
        let first = "CAST(DATE_FORMAT(CURDATE(), '%Y-%m-01') AS DATE)";
        let expected = format!("({CREATED} >= {first} AND {CREATED} < {first} + INTERVAL 1 MONTH)");
        assert_eq!(cond(month), expected);
        let on_date = json!(["time-interval", {}, fld(7), -1, "year"]);
        let year = "MAKEDATE(YEAR(CURDATE()), 1)";
        let expected = format!(
            "(`orders`.`shipped_on` >= {year} - INTERVAL 1 YEAR AND `orders`.`shipped_on` < {year})"
        );
        assert_eq!(cond(on_date), expected);
        let quarter = json!(["time-interval", {}, fld(4), "current", "quarter"]);
        assert!(cond(quarter).contains("INTERVAL (QUARTER(CURDATE()) - 1) QUARTER"));
        assert!(condition(json!(["time-interval", {}, fld(3), -1, "day"])).is_err());
    }

    #[test]
    fn a_relative_time_interval_is_a_range_moved_by_its_offset() {
        let last = json!(["relative-time-interval", {}, fld(4), -7, "day", -1, "month"]);
        let expected = format!(
            "({CREATED} >= CURDATE() - INTERVAL 7 DAY - INTERVAL 1 MONTH AND {CREATED} < CURDATE() - INTERVAL 1 MONTH)"
        );
        assert_eq!(cond(last), expected);
        let next = json!(["relative-time-interval", {}, fld(4), 2, "month", 0, "day"]);
        let first = "CAST(DATE_FORMAT(CURDATE(), '%Y-%m-01') AS DATE)";
        let expected = format!(
            "({CREATED} >= {first} + INTERVAL 1 MONTH AND {CREATED} < {first} + INTERVAL 3 MONTH)"
        );
        assert_eq!(cond(next), expected);
        let text_column = json!(["relative-time-interval", {}, fld(3), -7, "day", 0, "day"]);
        assert!(condition(text_column).is_err());
        let inside_not = json!([
            "not",
            {},
            json!(["relative-time-interval", {}, fld(4), -7, "day", 0, "day"])
        ]);
        assert!(condition(inside_not).is_err());
    }

    #[test]
    fn and_or_not_group_and_not_flips_to_the_opposite_condition() {
        let a = op("=", 3, &[json!("a")]);
        let b = op("is-null", 6, &[]);
        let both = json!(["and", {}, a.clone(), b.clone()]);
        assert_eq!(
            cond(both),
            format!("({STATUS} = 'a' AND `orders`.`note` IS NULL)")
        );
        let either = json!(["or", {}, a.clone(), b.clone()]);
        assert_eq!(
            cond(either),
            format!("({STATUS} = 'a' OR `orders`.`note` IS NULL)")
        );
        let not_equal = json!(["not", {}, a.clone()]);
        assert_eq!(
            cond(not_equal),
            format!("({STATUS} <> 'a' OR {STATUS} IS NULL)")
        );
        let not_less = json!(["not", {}, op("<", 2, &[json!(3)])]);
        assert_eq!(cond(not_less), "`orders`.`total` >= 3");
        let not_between = json!(["not", {}, op("between", 2, &[json!(1), json!(5)])]);
        assert_eq!(
            cond(not_between),
            "(`orders`.`total` < 1 OR `orders`.`total` > 5)"
        );
        let not_or = json!(["not", {}, json!(["or", {}, a.clone(), b.clone()])]);
        assert_eq!(
            cond(not_or),
            format!("(({STATUS} <> 'a' OR {STATUS} IS NULL) AND `orders`.`note` IS NOT NULL)")
        );
        let twice = json!(["not", {}, json!(["not", {}, a])]);
        assert_eq!(cond(twice), format!("{STATUS} = 'a'"));
        let not_interval = json!(["not", {}, json!(["time-interval", {}, fld(4), -1, "day"])]);
        assert!(condition(not_interval).is_err());
    }

    #[test]
    fn a_date_unit_inside_a_condition_is_not_translated() {
        let mut month = fld(4);
        month[1]["temporal-unit"] = json!("month");
        let filter = json!(["=", {}, month, "2024-01-01"]);
        assert!(matches!(condition(filter), Err(Refusal::Cannot(_))));
    }
}
