//! The limits and the text rules `builder::validate` checks (PROJECT_PLAN
//! section 8, "منشئ الأسئلة"). Each case changes one thing in a valid
//! definition and says what is refused and where.

mod builder_common;

use bi_store::builder::Rule;
use builder_common::{accepted, at, col, condition, outcome, plain, refused};
use serde_json::{Value, json};

#[test]
fn a_table_alone_is_valid() {
    accepted(plain());
}

#[test]
fn only_version_one_is_known() {
    let mut value = plain();
    value["version"] = json!(2);
    assert_eq!(refused(value), at("version", Rule::Version));
    let mut value = plain();
    value["version"] = json!(0);
    assert_eq!(refused(value), at("version", Rule::Version));
}

/// Each list with its limit, and one valid item to repeat.
type Item = Box<dyn Fn(usize) -> Value>;

fn lists() -> Vec<(&'static str, usize, Item)> {
    vec![
        (
            "joins",
            10,
            Box::new(
                |i| json!({ "table": format!("t{i}"), "kind": "left", "from": "orders", "column": "a", "ref_column": "b" }),
            ),
        ),
        (
            "computed",
            20,
            Box::new(|i| json!({ "name": format!("c{i}"), "expr": "1", "type": "number" })),
        ),
        ("conditions", 30, Box::new(|_| condition("null", json!({})))),
        (
            "measures",
            20,
            Box::new(|i| json!({ "fn": "count", "as": format!("m{i}") })),
        ),
        (
            "breakdowns",
            5,
            Box::new(
                |i| json!({ "column": col("orders", "a"), "bucket": null, "as": format!("b{i}") }),
            ),
        ),
        (
            "columns",
            200,
            Box::new(|i| col("orders", &format!("c{i}"))),
        ),
        (
            "sort",
            10,
            Box::new(|i| json!({ "by": col("orders", &format!("c{i}")), "dir": "asc" })),
        ),
    ]
}

#[test]
fn every_list_stops_at_its_limit() {
    for (key, max, item) in lists() {
        let mut value = plain();
        value[key] = Value::Array((0..max).map(&item).collect());
        accepted(value);
        let mut value = plain();
        value[key] = Value::Array((0..=max).map(&item).collect());
        assert_eq!(refused(value), at(key, Rule::TooMany), "{key}");
    }
}

/// A definition with one name in each place a name can be written, the name
/// built by `name`.
fn named(name: &str) -> Vec<(&'static str, Value)> {
    let mut cases = Vec::new();
    let mut put = |path: &'static str, patch: &dyn Fn(&mut Value)| {
        let mut value = plain();
        patch(&mut value);
        cases.push((path, value));
    };
    put("table", &|v| v["table"] = json!(name));
    put("joins[0].table", &|v| {
        v["joins"] = json!([{ "table": name, "kind": "left", "from": "orders", "column": "a", "ref_column": "b" }]);
    });
    put("joins[0].column", &|v| {
        v["joins"] = json!([{ "table": "c", "kind": "left", "from": "orders", "column": name, "ref_column": "b" }]);
    });
    put("joins[0].ref_column", &|v| {
        v["joins"] = json!([{ "table": "c", "kind": "left", "from": "orders", "column": "a", "ref_column": name }]);
    });
    put("computed[0].name", &|v| {
        v["computed"] = json!([{ "name": name, "expr": "1", "type": "text" }]);
    });
    put("conditions[0].column.name", &|v| {
        v["conditions"] = json!([{ "column": col("orders", name), "op": "null" }]);
    });
    put("conditions[0].filter", &|v| {
        v["conditions"] = json!([condition("filter", json!({ "filter": name }))]);
    });
    put("conditions[0].from", &|v| {
        v["conditions"] = json!([condition("filter_range", json!({ "from": name }))]);
    });
    put("conditions[0].to", &|v| {
        v["conditions"] = json!([condition("filter_range", json!({ "to": name }))]);
    });
    put("measures[0].as", &|v| {
        v["measures"] = json!([{ "fn": "count", "as": name }]);
    });
    put("breakdowns[0].as", &|v| {
        v["breakdowns"] = json!([{ "column": col("orders", "a"), "bucket": null, "as": name }]);
    });
    put("columns[0].name", &|v| {
        v["columns"] = json!([col("orders", name)])
    });
    cases
}

#[test]
fn a_name_is_one_to_sixty_four_characters_wherever_it_is_written() {
    for (path, value) in named(&"ا".repeat(64)) {
        assert_eq!(outcome(value), Ok(()), "{path}");
    }
    for (path, value) in named(&"ا".repeat(65)) {
        assert_eq!(refused(value), at(path, Rule::BadLength), "{path}");
    }
    for (path, value) in named("") {
        assert_eq!(refused(value), at(path, Rule::BadLength), "{path}");
    }
}

#[test]
fn a_name_never_holds_a_backtick_or_a_template_mark() {
    for bad in ["a`b", "a{{b", "a}}b", "a[[b", "a]]b"] {
        for (path, value) in named(bad) {
            assert_eq!(
                refused(value),
                at(path, Rule::ForbiddenText),
                "{path} {bad}"
            );
        }
    }
    // One bracket or brace alone is an ordinary character.
    for (path, value) in named("a{b}c[d]e") {
        assert_eq!(outcome(value), Ok(()), "{path}");
    }
}

fn computed(expr: &str) -> Value {
    let mut value = plain();
    value["computed"] = json!([{ "name": "net", "expr": expr, "type": "number" }]);
    value
}

#[test]
fn an_expression_is_one_to_two_thousand_characters() {
    accepted(computed(&"1".repeat(2000)));
    accepted(computed(&"ا".repeat(2000)));
    assert_eq!(
        refused(computed(&"1".repeat(2001))),
        at("computed[0].expr", Rule::BadLength)
    );
    assert_eq!(
        refused(computed("")),
        at("computed[0].expr", Rule::BadLength)
    );
}

#[test]
fn an_expression_is_one_row_of_sql_and_nothing_more() {
    for bad in [
        "1; DROP",
        "a -- b",
        "a /* b",
        "SELECT 1",
        "select 1",
        "1 + SeLeCt",
        "(select)",
        "a\nselect\nb",
        "{{x}}",
        "[[x]]",
        "a{{b",
        "a}}b",
        "a[[b",
        "a]]b",
        "ا select ا",
    ] {
        assert_eq!(
            refused(computed(bad)),
            at("computed[0].expr", Rule::ForbiddenText),
            "{bad:?}"
        );
    }
    for good in [
        "`orders`.`total` - `orders`.`discount`",
        "selection + 1",
        "`select_flag` + 1",
        "preselect",
        "1 - -1",
        "a * b / c",
        "x]y",
        "`a`.`b` \\ 2",
        "reselect_2",
    ] {
        accepted(computed(good));
    }
}

#[test]
fn the_limit_is_one_to_a_million() {
    let with = |limit: u32| {
        let mut value = plain();
        value["limit"] = json!(limit);
        value
    };
    accepted(with(1));
    accepted(with(1_000_000));
    assert_eq!(refused(with(0)), at("limit", Rule::BadValue));
    assert_eq!(refused(with(1_000_001)), at("limit", Rule::BadValue));
}

/// A definition whose JSON is exactly `target` bytes: three conditions of a
/// hundred values each set the bulk, and the expression of one computed
/// column takes up the rest.
fn sized(target: usize) -> Value {
    let build = |width: usize, expr: usize| {
        let list: Vec<String> = (0..100).map(|_| "x".repeat(width)).collect();
        let mut value = plain();
        value["conditions"] = json!(
            (0..3)
                .map(|_| condition("is", json!({ "values": list })))
                .collect::<Vec<_>>()
        );
        value["computed"] = json!([{ "name": "pad", "expr": "1".repeat(expr), "type": "number" }]);
        value
    };
    for width in 1..=500 {
        let len = build(width, 1).to_string().len();
        if len <= target && target - len < 2000 {
            return build(width, 1 + target - len);
        }
    }
    plain()
}

#[test]
fn the_whole_definition_is_at_most_sixty_four_kilobytes() {
    let exact = sized(64 * 1024);
    assert_eq!(serde_json::to_string(&exact).unwrap().len(), 64 * 1024);
    accepted(exact);

    let over = sized(64 * 1024 + 1);
    assert_eq!(serde_json::to_string(&over).unwrap().len(), 64 * 1024 + 1);
    assert_eq!(refused(over), at("", Rule::TooLarge));
}
