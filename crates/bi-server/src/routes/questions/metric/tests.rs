use bi_store::builder::{ColumnRef, MeasureFn, generate_sql};
use serde_json::json;
use sqlx::{Connection, SqliteConnection};

use super::{ApprovedField, Formula, MetricError, Unit, validate};

#[test]
fn rejects_returns_in_halalas_when_gross_is_in_riyals() {
    let mut fields = sales_fields();
    fields[1].unit = Unit::Halala;

    assert!(matches!(
        validate(before_discounts(), &fields),
        Err(MetricError::UnitMismatch)
    ));
}

fn before_discounts() -> Formula<'static> {
    Formula {
        unit: Unit::Riyal,
        gross: "gross",
        returns: "returns",
        discounts: None,
    }
}

fn sales_fields() -> [ApprovedField<'static>; 3] {
    let fields = [
        ("gross", "amount"),
        ("returns", "refund"),
        ("discounts", "rebate"),
    ];
    fields.map(|(key, column)| ApprovedField {
        key,
        column,
        unit: Unit::Riyal,
    })
}

fn after_discounts() -> Formula<'static> {
    Formula {
        discounts: Some("discounts"),
        ..before_discounts()
    }
}

#[test]
fn only_required_fields_must_be_present_and_match_the_result_unit() {
    let mut fields = sales_fields();
    assert!(validate(before_discounts(), &fields[..2]).is_ok());
    assert!(matches!(
        validate(after_discounts(), &fields[..2]),
        Err(MetricError::MissingField)
    ));
    assert!(matches!(
        validate(before_discounts(), &fields[1..]),
        Err(MetricError::MissingField)
    ));
    fields[2].unit = Unit::Halala;
    assert!(validate(before_discounts(), &fields).is_ok());
    assert!(matches!(
        validate(after_discounts(), &fields),
        Err(MetricError::UnitMismatch)
    ));
    fields[0].unit = Unit::Halala;
    fields[1].unit = Unit::Halala;
    assert!(matches!(
        validate(after_discounts(), &fields),
        Err(MetricError::UnitMismatch)
    ));
    let in_halalas = Formula {
        unit: Unit::Halala,
        ..after_discounts()
    };
    assert!(validate(in_halalas, &fields).is_ok());
}

#[test]
fn references_must_resolve_once_and_use_distinct_approved_columns() {
    let mut fields = sales_fields();
    for returns in ["gross", "refund", "SUM(refund)", "", "returns "] {
        let formula = Formula {
            returns,
            ..before_discounts()
        };
        assert!(validate(formula, &fields).is_err());
    }
    fields[2].key = "returns";
    assert!(validate(before_discounts(), &fields).is_err());
    fields[2].key = "discounts";
    fields[2].column = "REFUND";
    assert!(validate(after_discounts(), &fields).is_err());
}

#[test]
fn rejects_expressions_and_template_marks_even_in_source_metadata() {
    for name in ["", "a` + 1", "x.y", "x;--", "{{id}}", "[[x]]", "SUM(x)"] {
        let mut fields = sales_fields();
        let checked = validate(before_discounts(), &fields).unwrap();
        assert!(checked.compile(name).is_err());
        fields[0].column = name;
        assert!(validate(before_discounts(), &fields).is_err());
    }
}

const JEDDAH: [Option<i64>; 3] = [Some(8_000), Some(200), Some(400)];

// Exercise the builder output against two synthetic rows, without a project connection.
async fn sample(
    formula: Formula<'_>,
    branch: Option<&str>,
    jeddah: [Option<i64>; 3],
) -> Option<Option<i64>> {
    let checked = validate(formula, &sales_fields()).unwrap();
    let mut def = checked.compile("sales").unwrap();
    if let Some(city) = branch {
        let condition = json!({
            "column": {"table": "sales", "name": "branch"},
            "op": "is", "values": [city]
        });
        let totals = def.source.as_mut().unwrap();
        totals
            .conditions
            .push(serde_json::from_value(condition).unwrap());
    }
    let sql = generate_sql(&def).unwrap();
    bi_engine::guard::check(&sql, "demo").unwrap();
    let query = format!(
        "WITH sales(branch, amount, refund, rebate) AS (
            VALUES ('Riyadh', 12000, 800, 600), ('Jeddah', ?, ?, ?)
         ) {sql}"
    );
    let mut db = SqliteConnection::connect("sqlite::memory:").await.unwrap();
    sqlx::query_scalar(sqlx::AssertSqlSafe(query))
        .bind(jeddah[0])
        .bind(jeddah[1])
        .bind(jeddah[2])
        .fetch_optional(&mut db)
        .await
        .unwrap()
}

#[tokio::test]
async fn both_versions_sum_only_the_selected_branches_before_subtracting() {
    for (formula, total, riyadh, jeddah) in [
        (before_discounts(), 19_000, 11_200, 7_800),
        (after_discounts(), 18_000, 10_600, 7_400),
    ] {
        let all = sample(formula, None, JEDDAH).await;
        let first = sample(formula, Some("Riyadh"), JEDDAH).await;
        let second = sample(formula, Some("Jeddah"), JEDDAH).await;
        assert_eq!(all, Some(Some(total)));
        assert_eq!(first, Some(Some(riyadh)));
        assert_eq!(second, Some(Some(jeddah)));
    }
}

#[tokio::test]
async fn zero_empty_and_a_partial_total_are_distinct() {
    let formula = after_discounts();
    let zero = [Some(600), Some(200), Some(400)];
    assert_eq!(sample(formula, Some("Jeddah"), zero).await, Some(Some(0)));
    assert_eq!(sample(formula, Some("Dammam"), JEDDAH).await, None);
    for index in 0..3 {
        let mut incomplete = JEDDAH;
        incomplete[index] = None;
        assert_eq!(sample(formula, None, incomplete).await, Some(None));
    }
    let no_discount = [Some(8_000), Some(200), None];
    assert_eq!(
        sample(formula, Some("Riyadh"), no_discount).await,
        Some(Some(10_600))
    );
    assert_eq!(
        sample(before_discounts(), None, no_discount).await,
        Some(Some(19_000))
    );
}

#[test]
fn sums_refer_to_approved_outputs_instead_of_formula_keys() {
    let fields = sales_fields();
    let checked = validate(after_discounts(), &fields).unwrap();
    let def = checked.compile("sales").unwrap();
    let totals = def.source.as_ref().unwrap();
    let mut sums = totals.measures.iter().filter(|m| m.func == MeasureFn::Sum);
    for field in fields {
        let measure = sums.next().unwrap();
        assert_eq!(measure.alias, field.key);
        assert!(matches!(
            &measure.column,
            Some(ColumnRef::Table(c)) if c.table == "sales" && c.name == field.column
        ));
    }
    assert!(sums.next().is_none());
}
