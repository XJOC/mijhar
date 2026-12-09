//! Reads the stages of a builder question into `ast` types. Every clause
//! has its own argument counts and option keys; anything else is refused.

mod clause;
mod expr;
mod filter;
mod target;

use serde_json::{Map, Value};

use self::clause::Clause;
use self::expr::{field, operand};
use self::filter::filter;
pub(crate) use self::target::mapping;
use super::ast::{
    AggKind, Aggregation, Expr, Join, JoinFields, Literal, NamedExpr, Order, OrderTarget, Query,
    Source, Stage, Strategy,
};
use super::refusal::Refusal;

const STAGE_KEYS: [&str; 10] = [
    "lib/type",
    "source-table",
    "source-card",
    "aggregation",
    "breakout",
    "filters",
    "joins",
    "order-by",
    "fields",
    "expressions",
];

/// The stages of one question, each as the keys the export saved.
pub(crate) fn query<'a>(
    stages: impl IntoIterator<Item = &'a Map<String, Value>>,
) -> Result<Query, Refusal> {
    let stages: Vec<Stage> = stages
        .into_iter()
        .enumerate()
        .map(|(index, stage)| read_stage(stage, index == 0))
        .collect::<Result<_, _>>()?;
    if stages.is_empty() {
        return Err(Refusal::shape("stages", "at least one stage"));
    }
    Ok(Query { stages })
}

fn read_stage(map: &Map<String, Value>, first: bool) -> Result<Stage, Refusal> {
    if let Some(key) = map
        .keys()
        .find(|key| *key != "limit" && !STAGE_KEYS.contains(&key.as_str()))
    {
        return Err(Refusal::Key {
            place: "stage",
            key: key.clone(),
        });
    }
    Ok(Stage {
        source: source(map, first)?,
        joins: list(map, "joins", join)?,
        expressions: list(map, "expressions", named)?,
        filters: list(map, "filters", filter)?,
        breakouts: list(map, "breakout", operand)?,
        aggregations: list(map, "aggregation", aggregation)?,
        order_by: list(map, "order-by", order)?,
        fields: match map.get("fields") {
            None => None,
            Some(_) => Some(list(map, "fields", operand)?),
        },
        limit: limit(map)?,
    })
}

/// The first stage names a table or a question; the rest read the stage
/// before.
fn source(map: &Map<String, Value>, first: bool) -> Result<Source, Refusal> {
    let id = |key: &str| -> Result<Option<i64>, Refusal> {
        match map.get(key) {
            None => Ok(None),
            Some(value) => value
                .as_i64()
                .map(Some)
                .ok_or_else(|| Refusal::shape(key, "a number")),
        }
    };
    match (id("source-table")?, id("source-card")?, first) {
        (Some(table), None, true) => Ok(Source::Table(table)),
        (None, Some(card), true) => Ok(Source::Card(card)),
        (None, None, false) => Ok(Source::Previous),
        (None, None, true) => Err(Refusal::shape("stage", "a source-table or source-card")),
        _ => Err(Refusal::shape(
            "stage",
            "one source, on the first stage only",
        )),
    }
}

fn limit(map: &Map<String, Value>) -> Result<Option<u64>, Refusal> {
    match map.get("limit") {
        None => Ok(None),
        Some(value) => match value.as_u64() {
            Some(rows) if rows > 0 => Ok(Some(rows)),
            _ => Err(Refusal::shape("limit", "a positive whole number")),
        },
    }
}

/// Each entry of the list under `key`, which may be missing.
fn list<T>(
    map: &Map<String, Value>,
    key: &'static str,
    read: impl Fn(&Value) -> Result<T, Refusal>,
) -> Result<Vec<T>, Refusal> {
    match map.get(key) {
        None => Ok(Vec::new()),
        Some(Value::Array(items)) => items.iter().map(read).collect(),
        Some(_) => Err(Refusal::shape(key, "a list")),
    }
}

fn named(value: &Value) -> Result<NamedExpr, Refusal> {
    let name = Clause::parse(value)?
        .string_opt("lib/expression-name")?
        .ok_or_else(|| Refusal::shape("expressions", "a lib/expression-name on each"))?;
    Ok(NamedExpr {
        name,
        expr: operand(value)?,
    })
}

fn aggregation(value: &Value) -> Result<Aggregation, Refusal> {
    let c = Clause::parse(value)?;
    let kind = match c.name {
        "count" => AggKind::Count,
        "sum" => AggKind::Sum,
        "avg" => AggKind::Avg,
        "min" => AggKind::Min,
        "max" => AggKind::Max,
        "distinct" => AggKind::Distinct,
        "metric" => return Err(Refusal::Unsupported("metric".to_owned())),
        other => return Err(Refusal::UnknownClause(other.to_owned())),
    };
    c.allow(&[])?;
    let operand = match (kind, c.args) {
        (AggKind::Count, []) => None,
        (AggKind::Count, _) => return Err(c.shape("no arguments")),
        (_, [one]) => Some(operand(one)?),
        _ => return Err(c.shape("one column")),
    };
    Ok(Aggregation {
        kind,
        operand,
        uuid: c.string_opt("lib/uuid")?,
    })
}

fn order(value: &Value) -> Result<Order, Refusal> {
    let c = Clause::parse(value)?;
    let descending = match c.name {
        "asc" => false,
        "desc" => true,
        other => return Err(Refusal::UnknownClause(other.to_owned())),
    };
    c.allow(&[])?;
    let [target] = c.args else {
        return Err(c.shape("one column or aggregation"));
    };
    let inner = Clause::parse(target)?;
    let target = if inner.name == "aggregation" {
        inner.allow(&["lib/source-name"])?;
        match inner.args {
            [Value::String(uuid)] => OrderTarget::Aggregation(uuid.clone()),
            _ => return Err(inner.shape("the aggregation's lib/uuid")),
        }
    } else {
        OrderTarget::Expr(operand(target)?)
    };
    Ok(Order { descending, target })
}

fn join(value: &Value) -> Result<Join, Refusal> {
    let map = value
        .as_object()
        .ok_or_else(|| Refusal::shape("joins", "an object each"))?;
    const KEYS: [&str; 8] = [
        "lib/type",
        "lib/uuid",
        "lib/options",
        "alias",
        "conditions",
        "strategy",
        "stages",
        "fields",
    ];
    if let Some(key) = map.keys().find(|key| !KEYS.contains(&key.as_str())) {
        return Err(Refusal::Key {
            place: "join",
            key: key.clone(),
        });
    }
    options_with_only_an_id(map.get("lib/options"), "join")?;
    let alias = match map.get("alias") {
        Some(Value::String(alias)) => alias.clone(),
        _ => return Err(Refusal::shape("joins", "an alias")),
    };
    Ok(Join {
        alias,
        strategy: strategy(map.get("strategy"))?,
        table: joined_table(map.get("stages"))?,
        conditions: list(map, "conditions", condition)?,
        fields: join_fields(map.get("fields"))?,
    })
}

/// The query builder stamps each join, and the stage inside it, with an
/// options object holding its id.
/// Any other key could change the rows, so it is refused by name.
fn options_with_only_an_id(value: Option<&Value>, clause: &str) -> Result<(), Refusal> {
    let Some(value) = value else { return Ok(()) };
    let map = value
        .as_object()
        .ok_or_else(|| Refusal::shape("joins", "lib/options as an object"))?;
    match map.keys().find(|key| key.as_str() != "lib/uuid") {
        Some(key) => Err(Refusal::Option {
            clause: clause.to_owned(),
            key: key.clone(),
        }),
        None => Ok(()),
    }
}

fn strategy(value: Option<&Value>) -> Result<Strategy, Refusal> {
    match value.map(Value::as_str) {
        None | Some(Some("left-join")) => Ok(Strategy::Left),
        Some(Some("inner-join")) => Ok(Strategy::Inner),
        Some(Some(other)) => Err(Refusal::Unsupported(other.to_owned())),
        Some(None) => Err(Refusal::shape("joins", "a strategy name")),
    }
}

/// A join reads one table, with nothing else in its stage.
fn joined_table(stages: Option<&Value>) -> Result<i64, Refusal> {
    let one = stages
        .and_then(Value::as_array)
        .and_then(|stages| match stages.as_slice() {
            [Value::Object(stage)] => Some(stage),
            _ => None,
        })
        .ok_or_else(|| Refusal::shape("joins", "one stage"))?;
    if let Some(key) = one
        .keys()
        .find(|key| !matches!(key.as_str(), "lib/type" | "source-table" | "lib/options"))
    {
        return Err(Refusal::Key {
            place: "join stage",
            key: key.clone(),
        });
    }
    options_with_only_an_id(one.get("lib/options"), "join stage")?;
    one.get("source-table")
        .and_then(Value::as_i64)
        .ok_or_else(|| Refusal::shape("joins", "a source-table"))
}

fn condition(value: &Value) -> Result<(Expr, Expr), Refusal> {
    let c = Clause::parse(value)?;
    if c.name != "=" {
        return Err(Refusal::Unsupported(format!("join condition {}", c.name)));
    }
    c.allow(&[])?;
    match c.args {
        [left, right] => {
            let (left, right) = (condition_side(left)?, condition_side(right)?);
            match (&left, &right) {
                (Expr::Value(_), Expr::Value(_)) => Err(c.shape("a column on one side")),
                _ => Ok((left, right)),
            }
        }
        _ => Err(c.shape("two columns")),
    }
}

/// A column, or a text constant to compare it with.
fn condition_side(value: &Value) -> Result<Expr, Refusal> {
    match operand(value)? {
        side @ (Expr::Field(_) | Expr::Value(Literal::Text(_))) => Ok(side),
        _ => Err(Refusal::shape("join condition", "a column or a text")),
    }
}

fn join_fields(value: Option<&Value>) -> Result<JoinFields, Refusal> {
    match value {
        None => Ok(JoinFields::Unset),
        Some(Value::String(word)) if word == "all" => Ok(JoinFields::All),
        Some(Value::String(word)) if word == "none" => Ok(JoinFields::None),
        Some(Value::Array(items)) => Ok(JoinFields::List(
            items.iter().map(field).collect::<Result<_, _>>()?,
        )),
        Some(_) => Err(Refusal::shape("joins", "fields: all, none or a list")),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::ast::*;
    use super::*;

    fn read(stage: Value) -> Result<Query, Refusal> {
        let Value::Object(map) = stage else {
            panic!("a stage is an object");
        };
        query(&[map])
    }

    fn one(stage: Value) -> Stage {
        let mut stages = read(stage).unwrap().stages;
        stages.remove(0)
    }

    fn field(id: i64) -> Value {
        json!(["field", {"lib/uuid": "u", "base-type": "type/Integer"}, id])
    }

    fn filter(clause: Value) -> Result<Filter, Refusal> {
        let stage = read(json!({"source-table": 1, "filters": [clause]}))?;
        Ok(stage.stages[0].filters[0].clone())
    }

    fn plain(id: i64) -> Expr {
        Expr::Field(FieldRef {
            target: FieldTarget::Id(id),
            join_alias: None,
            via: None,
            unit: None,
            base_type: Some("type/Integer".to_owned()),
        })
    }

    fn text(value: &str) -> Expr {
        Expr::Value(Literal::Text(value.to_owned()))
    }

    #[test]
    fn a_stage_reads_every_key_it_has() {
        let stage = one(json!({
            "lib/type": "mbql.stage/mbql", "source-table": 10,
            "aggregation": [["sum", {"lib/uuid": "a1"}, field(2)], ["count", {"lib/uuid": "a2"}]],
            "breakout": [field(3)],
            "filters": [["is-null", {"lib/uuid": "f"}, field(4)]],
            "order-by": [["desc", {"lib/uuid": "o"}, ["aggregation", {"lib/uuid": "x"}, "a1"]]],
            "fields": [field(5)],
            "limit": 20
        }));
        assert_eq!(stage.source, Source::Table(10));
        assert_eq!(stage.aggregations.len(), 2);
        assert_eq!(stage.aggregations[0].kind, AggKind::Sum);
        assert_eq!(stage.aggregations[0].uuid.as_deref(), Some("a1"));
        assert_eq!(stage.aggregations[1].operand, None);
        assert_eq!(stage.breakouts, [plain(3)]);
        assert_eq!(stage.fields, Some(vec![plain(5)]));
        assert_eq!(stage.limit, Some(20));
        let order = Order {
            descending: true,
            target: OrderTarget::Aggregation("a1".to_owned()),
        };
        assert_eq!(stage.order_by, [order]);
    }

    #[test]
    fn a_source_card_and_a_second_stage_read() {
        let first = json!({"source-card": 7, "filters": [["is-null", {}, field(1)]]});
        let second =
            json!({"filters": [[">", {}, ["field", {"base-type": "type/Integer"}, "count"], 5]]});
        let maps: Vec<_> = [first, second]
            .into_iter()
            .map(|v| v.as_object().unwrap().clone())
            .collect();
        let stages = query(&maps).unwrap().stages;
        assert_eq!(stages[0].source, Source::Card(7));
        assert_eq!(stages[1].source, Source::Previous);
        let Filter::Compare { operand, .. } = &stages[1].filters[0] else {
            panic!("a comparison");
        };
        let Expr::Field(by_name) = operand else {
            panic!("a field");
        };
        assert_eq!(by_name.target, FieldTarget::Name("count".to_owned()));
    }

    #[test]
    fn a_stage_needs_a_source_only_when_it_is_the_first() {
        assert!(read(json!({"filters": []})).is_err());
        let both = json!({"source-table": 1, "source-card": 2});
        assert!(read(both).is_err());
        let later = [json!({"source-table": 1}), json!({"source-table": 2})]
            .map(|v| v.as_object().unwrap().clone());
        assert!(query(&later).is_err());
        let text = json!({"source-table": "card__5"});
        assert!(matches!(read(text), Err(Refusal::Shape { .. })));
    }

    #[test]
    fn field_options_and_forms_read() {
        let opts = json!({"join-alias": "Products", "base-type": "type/Text"});
        let s = one(json!({"source-table": 1, "breakout": [["field", opts, 9]]}));
        let Expr::Field(f) = &s.breakouts[0] else {
            panic!()
        };
        assert_eq!(f.join_alias.as_deref(), Some("Products"));
        assert_eq!(f.base_type.as_deref(), Some("type/Text"));

        let opts = json!({"source-field": 40, "source-field-join-alias": "P",
                          "base-type": "type/Text", "effective-type": "type/Date"});
        let s = one(json!({"source-table": 1, "breakout": [["field", opts, 9]]}));
        let Expr::Field(f) = &s.breakouts[0] else {
            panic!()
        };
        let via = Via {
            field: 40,
            join_alias: Some("P".to_owned()),
        };
        assert_eq!(f.via, Some(via));
        assert_eq!(f.base_type.as_deref(), Some("type/Date"));

        for (unit, expected) in [
            ("month", Unit::Month),
            ("quarter", Unit::Quarter),
            ("year", Unit::Year),
            ("day", Unit::Day),
        ] {
            let opts = json!({"temporal-unit": unit, "original-temporal-unit": "day",
                              "base-type": "type/DateTime"});
            let s = one(json!({"source-table": 1, "breakout": [["field", opts, 9]]}));
            let Expr::Field(f) = &s.breakouts[0] else {
                panic!()
            };
            assert_eq!(f.unit, Some(expected));
        }
        let inherited = json!({"inherited-temporal-unit": "month", "base-type": "type/Date"});
        let s = one(json!({"source-table": 1, "breakout": [["field", inherited, "created_at"]]}));
        let Expr::Field(f) = &s.breakouts[0] else {
            panic!()
        };
        assert_eq!(
            (f.target.clone(), f.unit),
            (FieldTarget::Name("created_at".to_owned()), None)
        );
    }

    #[test]
    fn every_aggregation_reads() {
        let kinds = [
            ("count", AggKind::Count),
            ("sum", AggKind::Sum),
            ("avg", AggKind::Avg),
            ("min", AggKind::Min),
            ("max", AggKind::Max),
            ("distinct", AggKind::Distinct),
        ];
        for (name, kind) in kinds {
            let clause = if name == "count" {
                json!([name, {"lib/uuid": "z"}])
            } else {
                json!([name, {"lib/uuid": "z"}, field(2)])
            };
            let s = one(json!({"source-table": 1, "aggregation": [clause]}));
            assert_eq!(s.aggregations[0].kind, kind, "{name}");
        }
        let bad = json!({"source-table": 1, "aggregation": [["sum", {}]]});
        assert!(matches!(read(bad), Err(Refusal::Shape { .. })));
        let bad = json!({"source-table": 1, "aggregation": [["count", {}, field(2)]]});
        assert!(read(bad).is_err());
    }

    #[test]
    fn each_equality_shape_reads() {
        let eq = |args: Vec<Value>| {
            let mut clause = vec![json!("="), json!({"effective-type": "type/Text"})];
            clause.extend(args);
            filter(Value::Array(clause))
        };
        let expected = Filter::Equals {
            negated: false,
            operand: plain(2),
            values: vec![text("x")],
        };
        assert_eq!(eq(vec![field(2), json!("x")]).unwrap(), expected);
        let reversed =
            json!(["value", {"base-type": "type/Text", "effective-type": "type/Text"}, "x"]);
        assert_eq!(eq(vec![reversed, field(2)]).unwrap(), expected);
        let flag = eq(vec![field(2), json!(true)]).unwrap();
        let Filter::Equals { values, .. } = flag else {
            panic!()
        };
        assert_eq!(values, [Expr::Value(Literal::Bool(true))]);
        let number = eq(vec![field(2), json!(4)]).unwrap();
        let Filter::Equals { values, .. } = number else {
            panic!()
        };
        assert_eq!(values, [Expr::Value(Literal::Number("4".to_owned()))]);
        let joined = eq(vec![field(2), field(3)]).unwrap();
        assert!(matches!(joined, Filter::Equals { .. }));
        let many = eq(vec![field(2), json!("a"), json!("b")]).unwrap();
        let Filter::Equals { values, .. } = many else {
            panic!()
        };
        assert_eq!(values.len(), 2);
    }

    #[test]
    fn not_equal_over_a_field_and_over_an_expression() {
        let ne = filter(json!(["!=", {}, field(2), "x"])).unwrap();
        assert!(matches!(ne, Filter::Equals { negated: true, .. }));
        let by_expression =
            json!(["!=", {}, ["expression", {"base-type": "type/Text"}, "Label"], "x"]);
        let Filter::Equals {
            operand, negated, ..
        } = filter(by_expression).unwrap()
        else {
            panic!()
        };
        assert!(negated);
        assert_eq!(operand, Expr::Expression("Label".to_owned()));
        let not_in = filter(json!([
            "not-in",
            {},
            field(2),
            "a",
            "b",
            "c",
            "d",
            "e",
            "f"
        ]))
        .unwrap();
        let Filter::Equals {
            negated, values, ..
        } = not_in
        else {
            panic!()
        };
        assert_eq!((negated, values.len()), (true, 6));
        let inside = filter(json!(["in", {}, field(2), "a"])).unwrap();
        assert!(matches!(inside, Filter::Equals { negated: false, .. }));
    }

    #[test]
    fn comparisons_between_and_null_checks_read() {
        for (name, op) in [
            (">", CompareOp::Greater),
            (">=", CompareOp::GreaterOrEqual),
            ("<", CompareOp::Less),
            ("<=", CompareOp::LessOrEqual),
        ] {
            let f = filter(json!([name, {}, field(2), 4])).unwrap();
            let Filter::Compare { op: got, .. } = f else {
                panic!("{name}")
            };
            assert_eq!(got, op);
        }
        let between = filter(json!(["between", {}, field(2), "2024-01-01", "2024-02-01"])).unwrap();
        let expected = Filter::Between {
            operand: plain(2),
            low: text("2024-01-01"),
            high: text("2024-02-01"),
        };
        assert_eq!(between, expected);
        for (name, negated, empty) in [
            ("is-null", false, false),
            ("not-null", true, false),
            ("is-empty", false, true),
            ("not-empty", true, true),
        ] {
            let f = filter(json!([name, {}, field(2)])).unwrap();
            let expected = if empty {
                Filter::Empty {
                    negated,
                    operand: plain(2),
                }
            } else {
                Filter::Null {
                    negated,
                    operand: plain(2),
                }
            };
            assert_eq!(f, expected, "{name}");
        }
    }

    #[test]
    fn text_matches_read_with_their_case_option() {
        let f = filter(json!(["contains", {"case-sensitive": false}, field(2), "a", "b"])).unwrap();
        let expected = Filter::Text {
            kind: TextMatch::Contains,
            negated: false,
            case_sensitive: false,
            operand: plain(2),
            values: vec![text("a"), text("b")],
        };
        assert_eq!(f, expected);
        let f = filter(json!(["does-not-contain", {}, field(2), "a"])).unwrap();
        let Filter::Text {
            negated,
            case_sensitive,
            ..
        } = f
        else {
            panic!()
        };
        assert!(negated && case_sensitive);
        for (name, kind) in [
            ("starts-with", TextMatch::StartsWith),
            ("ends-with", TextMatch::EndsWith),
        ] {
            let f = filter(json!([name, {}, field(2), "a"])).unwrap();
            let Filter::Text {
                kind: got, negated, ..
            } = f
            else {
                panic!()
            };
            assert_eq!((got, negated), (kind, false));
        }
    }

    #[test]
    fn time_intervals_read() {
        let f = filter(json!(["time-interval", {"include-current": true}, field(2), -30, "day"]))
            .unwrap();
        let expected = Filter::Interval {
            operand: plain(2),
            amount: Amount::Periods(-30),
            unit: Unit::Day,
            include_current: true,
        };
        assert_eq!(f, expected);
        let f = filter(json!(["time-interval", {}, field(2), "current", "quarter"])).unwrap();
        let Filter::Interval {
            amount,
            unit,
            include_current,
            ..
        } = f
        else {
            panic!()
        };
        assert_eq!(
            (amount, unit, include_current),
            (Amount::Current, Unit::Quarter, false)
        );
        let week = filter(json!(["time-interval", {}, field(2), -1, "week"]));
        assert_eq!(week, Err(Refusal::Unsupported("week".to_owned())));
        assert!(filter(json!(["time-interval", {}, field(2), 1.5, "day"])).is_err());
    }

    #[test]
    fn a_relative_time_interval_reads_its_periods_and_offset() {
        let f = filter(json!([
            "relative-time-interval",
            {},
            field(2),
            -7,
            "day",
            -1,
            "month"
        ]))
        .unwrap();
        let expected = Filter::RelativeInterval {
            operand: plain(2),
            periods: -7,
            unit: Unit::Day,
            offset: -1,
            offset_unit: Unit::Month,
        };
        assert_eq!(f, expected);
        let week = filter(json!([
            "relative-time-interval",
            {},
            field(2),
            -7,
            "week",
            -1,
            "day"
        ]));
        assert_eq!(week, Err(Refusal::Unsupported("week".to_owned())));
        let hour = filter(json!([
            "relative-time-interval",
            {},
            field(2),
            -7,
            "day",
            -1,
            "hour"
        ]));
        assert_eq!(hour, Err(Refusal::Unsupported("hour".to_owned())));
        assert!(
            filter(json!([
                "relative-time-interval",
                {},
                field(2),
                "current",
                "day",
                0,
                "day"
            ]))
            .is_err()
        );
        assert!(filter(json!(["relative-time-interval", {}, field(2), -7, "day"])).is_err());
    }

    #[test]
    fn and_or_not_nest() {
        let f = filter(json!([
            "and",
            {},
            ["is-null", {}, field(1)],
            [
                "or",
                {},
                ["not", {}, ["is-null", {}, field(2)]],
                ["is-null", {}, field(3)]
            ]
        ]))
        .unwrap();
        let Filter::And(parts) = f else { panic!() };
        assert!(matches!(&parts[1], Filter::Or(inner) if matches!(inner[0], Filter::Not(_))));
    }

    #[test]
    fn expressions_read_with_their_names() {
        let s = one(json!({"source-table": 1, "expressions": [
            ["case", {"lib/expression-name": "Size"},
             [[[">", {}, field(2), 10], "big"], [["is-null", {}, field(2)], "none"]], "small"],
            ["datetime-diff", {"lib/expression-name": "Age"}, field(3), ["now", {}], "year"],
            ["coalesce", {"lib/expression-name": "Safe"}, field(4), 0],
            ["+", {"lib/expression-name": "Sum"}, field(5), 1, ["*", {}, field(6), 2]]
        ]}));
        let names: Vec<_> = s.expressions.iter().map(|e| e.name.as_str()).collect();
        assert_eq!(names, ["Size", "Age", "Safe", "Sum"]);
        let Expr::Case { branches, default } = &s.expressions[0].expr else {
            panic!()
        };
        assert_eq!(branches.len(), 2);
        assert_eq!(default.as_deref(), Some(&text("small")));
        let Expr::DatetimeDiff { to, unit, .. } = &s.expressions[1].expr else {
            panic!()
        };
        assert_eq!((to.as_ref(), *unit), (&Expr::Now, DiffUnit::Year));
        assert!(matches!(&s.expressions[2].expr, Expr::Coalesce(args) if args.len() == 2));
        assert!(
            matches!(&s.expressions[3].expr, Expr::Arithmetic { op: ArithOp::Add, args } if args.len() == 3)
        );
        let nameless = json!({"source-table": 1, "expressions": [["now", {}]]});
        assert!(read(nameless).is_err());
    }

    #[test]
    fn joins_read_their_strategy_condition_and_fields() {
        let join = |extra: Value| {
            let mut base = json!({"alias": "Products", "strategy": "left-join",
                "conditions": [["=", {}, field(1), ["field", {"join-alias": "Products"}, 2]]],
                "stages": [{"lib/type": "mbql.stage/mbql", "source-table": 11}]});
            base.as_object_mut()
                .unwrap()
                .extend(extra.as_object().unwrap().clone());
            read(json!({"source-table": 10, "joins": [base]}))
        };
        let s = join(json!({"fields": "all"})).unwrap().stages.remove(0);
        let j = &s.joins[0];
        assert_eq!(
            (j.alias.as_str(), j.strategy, j.table),
            ("Products", Strategy::Left, 11)
        );
        assert_eq!(j.fields, JoinFields::All);
        assert_eq!(j.conditions.len(), 1);
        assert!(
            matches!(&j.conditions[0].1, Expr::Field(f) if f.join_alias.as_deref() == Some("Products"))
        );
        let inner = join(json!({"strategy": "inner-join", "fields": "none"})).unwrap();
        assert_eq!(inner.stages[0].joins[0].strategy, Strategy::Inner);
        assert_eq!(inner.stages[0].joins[0].fields, JoinFields::None);
        let listed = join(json!({"fields": [["field", {"join-alias": "Products"}, 3]]})).unwrap();
        assert!(matches!(&listed.stages[0].joins[0].fields, JoinFields::List(l) if l.len() == 1));
        assert_eq!(
            join(json!({})).unwrap().stages[0].joins[0].fields,
            JoinFields::Unset
        );
        assert!(join(json!({"strategy": "right-join"})).is_err());
        assert!(join(json!({"stages": [{"source-card": 3}]})).is_err());
        let filtered = json!({"stages": [{"source-table": 11, "filters": []}]});
        assert!(join(filtered).is_err());
    }

    #[test]
    fn a_join_options_object_holding_only_its_id_is_accepted() {
        let join = |options: Option<Value>| {
            let mut base = json!({"alias": "Products", "strategy": "left-join",
                "conditions": [["=", {}, field(1), ["field", {"join-alias": "Products"}, 2]]],
                "stages": [{"lib/type": "mbql.stage/mbql", "source-table": 11}]});
            if let Some(options) = options {
                base["lib/options"] = options;
            }
            read(json!({"source-table": 10, "joins": [base]}))
        };
        let without = join(None).unwrap();
        assert_eq!(join(Some(json!({"lib/uuid": "j"}))).unwrap(), without);
        assert_eq!(join(Some(json!({}))).unwrap(), without);
    }

    #[test]
    fn a_join_stage_options_object_follows_the_same_rule() {
        let join = |options: Option<Value>| {
            let mut stage = json!({"lib/type": "mbql.stage/mbql", "source-table": 11});
            if let Some(options) = options {
                stage["lib/options"] = options;
            }
            read(json!({"source-table": 10, "joins": [{
                "alias": "Products", "strategy": "left-join",
                "conditions": [["=", {}, field(1), ["field", {"join-alias": "Products"}, 2]]],
                "stages": [stage]}]}))
        };
        let without = join(None).unwrap();
        assert_eq!(join(Some(json!({"lib/uuid": "s"}))).unwrap(), without);
        let refusal = join(Some(json!({"lib/uuid": "s", "temporal-unit": "month"}))).unwrap_err();
        assert!(refusal.to_string().contains("temporal-unit"), "{refusal}");
        assert!(join(Some(json!(3))).is_err());
    }

    #[test]
    fn a_join_options_object_with_another_key_is_refused_by_name() {
        let join = |options: Value| {
            read(json!({"source-table": 10, "joins": [{
                "alias": "Products", "strategy": "left-join", "lib/options": options,
                "conditions": [["=", {}, field(1), ["field", {"join-alias": "Products"}, 2]]],
                "stages": [{"lib/type": "mbql.stage/mbql", "source-table": 11}]}]}))
        };
        let refusal = join(json!({"lib/uuid": "j", "temporal-unit": "month"})).unwrap_err();
        assert!(refusal.to_string().contains("temporal-unit"), "{refusal}");
        assert!(join(json!(3)).is_err());
    }

    #[test]
    fn refused_clauses_are_named() {
        let named = |r: Result<Query, Refusal>| r.unwrap_err();
        let metric = json!({"source-table": 1, "aggregation": [["metric", {"lib/uuid": "m"}, 5]]});
        assert_eq!(
            named(read(metric)),
            Refusal::Unsupported("metric".to_owned())
        );
        let binned = json!(["field", {"binning": {"strategy": "num-bins", "num-bins": 10}}, 4]);
        let binning = json!({"source-table": 1, "breakout": [binned]});
        assert_eq!(
            named(read(binning)),
            Refusal::Unsupported("binning".to_owned())
        );
        let weekly = json!(["field", {"temporal-unit": "week", "base-type": "type/Date"}, 4]);
        let week = json!({"source-table": 1, "breakout": [weekly]});
        assert_eq!(named(read(week)), Refusal::Unsupported("week".to_owned()));
        let unknown = filter(json!(["regex-match-first", {}, field(1), "a"])).unwrap_err();
        assert_eq!(
            unknown,
            Refusal::UnknownClause("regex-match-first".to_owned())
        );
        let division = json!({"source-table": 1, "expressions": [["/", {"lib/expression-name": "r"}, field(1), 2]]});
        assert_eq!(named(read(division)), Refusal::Unsupported("/".to_owned()));
    }

    #[test]
    fn unknown_options_keys_and_old_shapes_are_refused() {
        let opt = filter(json!(["is-null", {"surprise": 1}, field(1)])).unwrap_err();
        assert_eq!(
            opt,
            Refusal::Option {
                clause: "is-null".to_owned(),
                key: "surprise".to_owned()
            }
        );
        let key = read(json!({"source-table": 1, "page": {"page": 1, "items": 5}})).unwrap_err();
        assert_eq!(
            key,
            Refusal::Key {
                place: "stage",
                key: "page".to_owned()
            }
        );
        let old = filter(json!(["field", 31, null]));
        assert!(old.is_err());
        let legacy = filter(json!(["is-null", ["field-id", 4]]));
        assert!(legacy.is_err());
        assert!(read(json!({"source-table": 1, "limit": -3})).is_err());
        assert!(read(json!({"source-table": 1, "filters": ["nope"]})).is_err());
        let null_value = filter(json!(["=", {}, field(2), null]));
        assert!(null_value.is_err());
    }

    #[test]
    fn a_text_value_with_an_opening_brace_still_reads() {
        // The writer refuses it; the reader only holds the value.
        let f = filter(json!(["=", {}, field(2), "{{x}}"])).unwrap();
        let Filter::Equals { values, .. } = f else {
            panic!()
        };
        assert_eq!(values, [text("{{x}}")]);
    }
}
