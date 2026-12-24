use bi_store::json_fields::{BoardLink, BoardLinkFilter, DashboardFilter, FilterKind};
use serde_json::json;

use super::{OpenBody, membership, values};
use crate::dates::UtcOffset;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::test_support::fixtures;

#[test]
fn a_partial_result_cannot_prove_a_click_even_if_the_key_was_seen() {
    let cut = r#"{"columns":["city"],"rows":[["Jeddah"]],"truncated":true}"#;
    assert!(matches!(
        membership::mark(&[cut], "city", "Jeddah"),
        Err(AppError::InvalidInput)
    ));
}

#[test]
fn only_a_raw_cell_of_one_unambiguous_column_proves_the_mark() {
    let chunks = [
        r#"{"columns":["total","city"],"rows":[[900,"Jed"#,
        r#"dah"],[1200,null]],"truncated":false}"#,
    ];
    membership::mark(&chunks, "city", "Jeddah").unwrap();
    for (name, value) in [
        ("label", "Jeddah"),
        ("city", "900"),
        ("city", "null"),
        ("city", "Other"),
        ("city", "Jed"),
        ("total", "1,200"),
    ] {
        assert!(membership::mark(&chunks, name, value).is_err());
    }
    for bad in [
        r#"{"columns":["city","city"],"rows":[["Jeddah","x"]],"truncated":false}"#,
        r#"{"columns":["city","n"],"rows":[["Jeddah"]],"truncated":false}"#,
        r#"{"columns":["city"],"rows":[["Jeddah"],"#,
        r#"{"columns":["city"],"rows":[],"truncated":false}"#,
    ] {
        assert!(membership::mark(&[bad], "city", "Jeddah").is_err());
    }
}

pub(super) fn single(name: &str) -> DashboardFilter {
    DashboardFilter {
        multiple: false,
        ..fixtures::text_filter(name)
    }
}

fn link() -> BoardLink {
    BoardLink {
        dashboard_id: 42,
        column: "city".into(),
        target: "delivery_city".into(),
        filters: vec![BoardLinkFilter {
            source: "order_month".into(),
            target: "purchase_month".into(),
        }],
    }
}

fn click() -> OpenBody {
    OpenBody {
        column: "city".into(),
        value: "جدة".into(),
        filters: FilterValues::from([
            ("order_month".into(), vec!["2026-11".into()]),
            ("channel".into(), vec!["web".into()]),
        ]),
    }
}

fn prepare(
    link: &BoardLink,
    body: &OpenBody,
    target: &[DashboardFilter],
) -> Result<values::Values, AppError> {
    let source = [single("order_month"), single("channel")];
    values::prepare(link, body, &source, target, UtcOffset::UTC)
}

#[test]
fn only_explicit_overrides_travel_but_all_effective_defaults_need_proof() {
    let mut city = single("delivery_city");
    city.default_values = vec!["الرياض".into()];
    let mut month = fixtures::values_filter("purchase_month", 7, "SELECT month FROM orders");
    month.multiple = false;
    month.default_values = vec!["2026-10".into()];
    let target = [city, month];
    let mut link = link();
    let result = prepare(&link, &click(), &target).unwrap();
    assert_eq!(
        json!(result.mapped),
        json!({"delivery_city":["جدة"],"purchase_month":["2026-11"]})
    );
    assert_eq!(result.destination, result.mapped);

    link.filters.clear();
    let result = prepare(&link, &click(), &target).unwrap();
    assert_eq!(json!(result.mapped), json!({"delivery_city":["جدة"]}));
    assert_eq!(result.destination["purchase_month"], ["2026-10"]);
    assert_eq!(
        values::dynamic_names(&target, &result.destination),
        ["purchase_month"]
    );
    assert_eq!(result.source["channel"], ["web"]);
}

#[test]
fn no_fallback_for_a_missing_or_invalid_mapping() {
    let mut city = single("delivery_city");
    city.allowed_values = vec!["جدة".into()];
    let mut month = single("purchase_month");
    month.default_values = vec!["2026-10".into()];
    month.allowed_values = vec!["2026-10".into(), "2026-11".into()];
    let target = [city, month];
    let mut body = click();
    for bad in [
        vec![],
        vec![" "],
        vec!["2026-09"],
        vec!["2026-11", "2026-10"],
    ] {
        body.filters.insert(
            "order_month".into(),
            bad.into_iter().map(String::from).collect(),
        );
        assert!(prepare(&link(), &body, &target).is_err());
    }
    body.filters.remove("order_month");
    assert!(prepare(&link(), &body, &target).is_err());
    let mut duplicate = link();
    duplicate.filters[0].target = "delivery_city".into();
    assert!(prepare(&duplicate, &click(), &target).is_err());
    assert!(prepare(&link(), &click(), &target[..1]).is_err());
    let mut wrong = click();
    wrong.column = "label".into();
    assert!(prepare(&link(), &wrong, &target).is_err());
    for bad in ["", " ", "مكة"] {
        wrong = click();
        wrong.value = bad.into();
        assert!(prepare(&link(), &wrong, &target).is_err());
    }
}

#[test]
fn the_post_never_accepts_an_address_destination_or_identity() {
    for key in ["url", "dashboard_id", "user_id", "role", "target"] {
        let mut body = json!({"column":"city","value":"Jeddah","filters":{}});
        body[key] = json!("override");
        assert!(serde_json::from_value::<OpenBody>(body).is_err());
    }
}

#[test]
fn check_even_unused_filter_types_and_keep_relative_tokens_in_the_link() {
    let mut body = click();
    let mut channel = single("channel");
    channel.kind = FilterKind::Number;
    let source = [fixtures::date_filter("order_month"), channel];
    let mut target = [
        single("delivery_city"),
        fixtures::date_filter("purchase_month"),
    ];
    let check = |body: &OpenBody, target: &[DashboardFilter]| {
        values::prepare(&link(), body, &source, target, UtcOffset::UTC)
    };
    body.filters
        .insert("order_month".into(), vec!["@month:1".into()]);
    assert!(check(&body, &target).is_err());
    body.filters.insert("channel".into(), vec!["12.50".into()]);
    let result = check(&body, &target).unwrap();
    assert_eq!(result.mapped["purchase_month"], ["@month:1"]);
    assert_eq!(
        result.source["order_month"],
        result.destination["purchase_month"]
    );
    assert!(result.destination["purchase_month"][0].ends_with("-01"));
    for bad in ["@month:25", "@month_end:0", "2026-02-29"] {
        body.filters.insert("order_month".into(), vec![bad.into()]);
        assert!(check(&body, &target).is_err());
    }
    body.filters
        .insert("order_month".into(), vec!["@day:0".into()]);
    target[1].multiple = true;
    assert!(check(&body, &target).is_err());
}

#[test]
fn a_multiple_mapping_obeys_the_bind_limit_without_slicing() {
    let source = [fixtures::text_filter("order_month"), single("channel")];
    let target = [
        single("delivery_city"),
        fixtures::text_filter("purchase_month"),
    ];
    let check = |body: &OpenBody| values::prepare(&link(), body, &source, &target, UtcOffset::UTC);
    let mut body = click();
    for count in [100, 101] {
        let selected = (0..count).map(|i| i.to_string()).collect();
        body.filters.insert("order_month".into(), selected);
        let result = check(&body);
        if count == 100 {
            assert_eq!(
                result.unwrap().mapped["purchase_month"],
                body.filters["order_month"]
            );
        } else {
            assert!(result.is_err());
        }
    }
}
