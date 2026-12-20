mod builder_common;
mod common;

use bi_store::builder::{Bucket, BuilderDef, MeasureFn, Rule, generate_pivot_sql, generate_sql};
use bi_store::json_fields::{Click, PivotTotals, VisualConfig};
use builder_common::{col, plain};
use common::TestResult;
use serde_json::json;
use sqlx::{AssertSqlSafe, Connection, SqliteConnection};

fn sales() -> serde_json::Result<(BuilderDef, VisualConfig)> {
    let mut def = plain();
    def["breakdowns"] = json!([
        {"column": col("orders", "region"), "as": "area"},
        {"column": col("orders", "city"), "as": "city"},
        {"column": col("orders", "branch"), "as": "branch"},
        {"column": col("orders", "channel"), "as": "channel"}
    ]);
    def["measures"] = json!([
        {"fn": "sum", "column": col("orders", "amount"), "as": "sales"},
        {"fn": "count", "as": "orders"},
        {"fn": "avg", "column": col("orders", "amount"), "as": "mean"},
        {"fn": "distinct", "column": col("orders", "buyer"), "as": "buyers"}
    ]);
    let visual = json!({
        "x": "area", "col_col": "channel", "click": "off", "y": ["buyers"],
        "pivot_levels": {
            "children": ["city", "branch"],
            "measures": [
                {"fn": "sum", "as": "sales"}, {"fn": "count", "as": "orders"},
                {"fn": "avg", "as": "mean"}, {"fn": "distinct", "as": "buyers"}
            ]
        }
    });
    let def = serde_json::from_value(def)?;
    let visual = serde_json::from_value(visual)?;
    Ok((def, visual))
}

const ORDERS: &str = "
    ('central', 'riyadh', 'nada', 'shop', 10, 'A'),
    ('central', 'riyadh', 'nada', 'web', 15, 'A'),
    ('central', 'riyadh', 'nada', 'web', 25, 'B'),
    ('central', 'riyadh', 'malaz', 'web', 20, 'B'),
    ('central', 'kharj', 'market', 'shop', 35, 'C'),
    ('central', 'kharj', 'market', 'shop', -35, 'C'),
    ('central', 'kharj', 'market', 'web', NULL, NULL),
    ('west', 'jeddah', 'safa', 'shop', 0, 'A'),
    ('west', 'jeddah', 'safa', 'web', 90, 'D'),
    ('west', 'makkah', 'noor', 'shop', 140, 'D')";

// The common SQL subset runs unchanged on an in-memory fixture. Only the
// test supplies the source rows and materializes the result for assertions.
async fn snapshot(sql: &str, orders: &str) -> Result<SqliteConnection, sqlx::Error> {
    let mut db = SqliteConnection::connect("sqlite::memory:").await?;
    let query = format!(
        "CREATE TABLE result AS
         WITH orders(region, city, branch, channel, amount, buyer) AS (VALUES {orders})
         {sql}"
    );
    sqlx::query(AssertSqlSafe(query)).execute(&mut db).await?;
    Ok(db)
}

type Measures = (Option<i64>, i64, Option<f64>, i64);

async fn measures(
    db: &mut SqliteConnection,
    predicate: &str,
) -> Result<Option<Measures>, sqlx::Error> {
    let sql = format!("SELECT sales, orders, mean, buyers FROM result WHERE {predicate}");
    sqlx::query_as(AssertSqlSafe(sql)).fetch_optional(db).await
}

#[tokio::test]
async fn distinct_and_average_are_computed_over_orders_in_each_scope() -> TestResult<()> {
    let (def, visual) = sales()?;
    let sql = generate_pivot_sql(&def, &visual)?;
    let mut db = snapshot(&sql, ORDERS).await?;
    let header: String = sqlx::query_scalar(
        "SELECT group_concat(name, ',' ORDER BY cid) FROM pragma_table_info('result')",
    )
    .fetch_one(&mut db)
    .await?;
    assert_eq!(
        header,
        "__level,__all,area,city,branch,channel,sales,orders,mean,buyers"
    );
    for (scope, sum, count, amounts, buyers) in [
        ("__level = 2 AND city = 'riyadh' AND __all = 1", 70, 4, 4, 2),
        (
            "__level = 1 AND area = 'central' AND __all = 1",
            70,
            7,
            6,
            3,
        ),
        ("__level = 1 AND area = 'west' AND __all = 1", 230, 3, 3, 2),
        (
            "__level = 0 AND channel = 'shop' AND __all = 0",
            150,
            5,
            5,
            3,
        ),
        (
            "__level = 0 AND channel = 'web' AND __all = 0",
            150,
            5,
            4,
            3,
        ),
        (
            "__level = 0 AND channel IS NULL AND __all = 1",
            300,
            10,
            9,
            4,
        ),
    ] {
        let average = sum as f64 / f64::from(amounts);
        let expected = (Some(sum), count, Some(average), buyers);
        assert_eq!(measures(&mut db, scope).await?, Some(expected), "{scope}");
    }
    let store = "__level = 2 AND city = 'kharj' AND channel = 'shop'";
    assert_eq!(
        measures(&mut db, store).await?,
        Some((Some(0), 2, Some(0.0), 1))
    );
    let web = "__level = 2 AND city = 'kharj' AND channel = 'web'";
    assert_eq!(measures(&mut db, web).await?, Some((None, 1, None, 0)));
    let absent = "__level = 3 AND branch = 'malaz' AND channel = 'shop'";
    assert_eq!(measures(&mut db, absent).await?, None);
    Ok(())
}

#[tokio::test]
async fn real_nulls_are_members_and_only_the_flags_mean_totals() -> TestResult<()> {
    let (mut def, mut visual) = sales()?;
    def.breakdowns.remove(2);
    visual.pivot_levels.as_mut().unwrap().children.truncate(1);
    let sql = generate_pivot_sql(&def, &visual)?;
    assert_eq!(sql.matches("UNION ALL").count(), 5);
    let mut db = snapshot(
        &sql,
        "(NULL, 'same', 'a', NULL, 1, 'A'),
         ('west', 'same', 'b', 'all', 2, 'B'),
         ('West', 'same', 'c', 'all', 3, 'C')",
    )
    .await?;
    let missing =
        "__level = 2 AND area IS NULL AND city = 'same' AND __all = 0 AND channel IS NULL";
    assert_eq!(
        measures(&mut db, missing).await?,
        Some((Some(1), 1, Some(1.0), 1))
    );
    let literal = "__level = 0 AND __all = 0 AND channel = 'all'";
    assert_eq!(
        measures(&mut db, literal).await?,
        Some((Some(5), 2, Some(2.5), 2))
    );
    let total = "__level = 0 AND __all = 1 AND area IS NULL AND city IS NULL AND channel IS NULL";
    assert_eq!(
        measures(&mut db, total).await?,
        Some((Some(6), 3, Some(2.0), 3))
    );
    // Three root cells and two cells for each of three parents and children.
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM result")
        .fetch_one(&mut db)
        .await?;
    assert_eq!(count, 15);
    Ok(())
}

#[tokio::test]
async fn the_scope_alias_cannot_hide_a_source_table_or_its_control_named_fields() -> TestResult<()>
{
    let (mut def, mut visual) = sales()?;
    def.table = "__PIVOT".into();
    for (axis, name) in def
        .breakdowns
        .iter_mut()
        .zip(["__level", "city", "branch", "__all"])
    {
        axis.column = serde_json::from_value(col(&def.table, name))?;
    }
    def.measures.retain(|m| m.func == MeasureFn::Count);
    let levels = visual.pivot_levels.as_mut().unwrap();
    levels.measures.retain(|m| m.func == MeasureFn::Count);
    visual.y = vec!["orders".into()];
    let sql = generate_pivot_sql(&def, &visual)?;
    let query = format!(
        "WITH __PIVOT(__level, city, branch, __all) AS (VALUES ('east', 'a', 'b', 'web'))
         SELECT orders FROM ({sql}) AS result
         WHERE __level = 1 AND __all = 0 AND area = 'east' AND channel = 'web'"
    );
    let mut db = SqliteConnection::connect("sqlite::memory:").await?;
    let count: i64 = sqlx::query_scalar(AssertSqlSafe(query))
        .fetch_one(&mut db)
        .await?;
    assert_eq!(count, 1);
    Ok(())
}

#[tokio::test]
async fn a_fixed_scope_applies_to_every_level_independently_of_any_of() -> TestResult<()> {
    let (mut def, visual) = sales()?;
    def.any_of = Some(2);
    def.conditions = serde_json::from_value(json!([
        {"column": col("orders", "channel"), "op": "is", "values": ["shop"]},
        {"column": col("orders", "channel"), "op": "is", "values": ["web"]},
        {"column": col("orders", "region"), "op": "is", "values": ["central"]}
    ]))?;
    let sql = generate_pivot_sql(&def, &visual)?;
    let mut db = snapshot(&sql, ORDERS).await?;
    let root = measures(&mut db, "__level = 0 AND __all = 1").await?;
    assert_eq!(root, Some((Some(70), 7, Some(70.0 / 6.0), 3)));
    assert_eq!(measures(&mut db, "area = 'west'").await?, None);

    def.conditions[2].values = Some(vec!["absent".into()]);
    let mut empty = snapshot(&generate_pivot_sql(&def, &visual)?, ORDERS).await?;
    assert_eq!(measures(&mut empty, "1 = 1").await?, None);
    Ok(())
}

#[test]
fn one_statement_preserves_the_template_and_never_exports_buyer_ids() -> TestResult<()> {
    let (mut def, mut visual) = sales()?;
    def.conditions = serde_json::from_value(json!([
        {"column": col("orders", "city"), "op": "filter", "filter": "place"},
        {"column": col("orders", "region"), "op": "is", "values": ["O'Brien"]},
        {"column": col("orders", "at"), "op": "filter_range", "from": "start", "to": "end"}
    ]))?;
    let sql = generate_pivot_sql(&def, &visual)?;
    assert_eq!(sql.matches("FROM `orders`").count(), 1);
    assert_eq!(sql.matches("CROSS JOIN").count(), 1);
    assert_eq!(sql.matches("UNION ALL").count(), 7);
    assert_eq!(sql.matches("GROUP BY").count(), 1);
    assert_eq!(sql.matches("ORDER BY").count(), 1);
    assert_eq!(sql.matches("`buyer`").count(), 1);
    assert!(sql.contains("COUNT(DISTINCT `orders`.`buyer`) AS `buyers`"));
    assert!(sql.contains("AVG(`orders`.`amount`) AS `mean`"));
    assert!(!sql.contains(';'));
    fn conditions(text: &str) -> &str {
        let start = text.split_once("WHERE ").unwrap().1;
        start.split_once("GROUP BY").unwrap().0
    }
    let flat = generate_sql(&def)?;
    assert_eq!(conditions(&sql), conditions(&flat));
    assert!(conditions(&sql).starts_with("`orders`.`region` = 'O''Brien'"));
    assert!(sql.contains("[[AND `orders`.`city` IN ({{place}})]]"));
    assert!(sql.contains("[[AND `orders`.`at` >= {{start}}]]"));
    assert!(sql.contains("[[AND `orders`.`at` < {{end}} + INTERVAL 1 DAY]]"));
    assert!(!flat.contains("__level"));
    visual.y = vec!["sales".into()];
    visual.totals = Some(PivotTotals {
        rows: false,
        cols: false,
    });
    assert_eq!(generate_pivot_sql(&def, &visual)?, sql);
    Ok(())
}

#[test]
fn refuses_missing_mismatched_or_ambiguous_output_contracts() -> TestResult<()> {
    let (mut def, mut visual) = sales()?;
    let mut invalid = visual.clone();
    invalid.pivot_levels = None;
    assert!(generate_pivot_sql(&def, &invalid).is_err());
    invalid = visual.clone();
    invalid.click = Some(Click::Auto);
    assert!(generate_pivot_sql(&def, &invalid).is_err());
    invalid.click = Some(Click::Off);
    invalid.y = vec!["unknown".into()];
    assert!(generate_pivot_sql(&def, &invalid).is_err());
    invalid.y = visual.y.clone();
    let levels = invalid.pivot_levels.as_mut().unwrap();
    levels.children.swap(0, 1);
    assert!(generate_pivot_sql(&def, &invalid).is_err());
    invalid = visual.clone();
    invalid.pivot_levels.as_mut().unwrap().measures.swap(0, 1);
    assert!(generate_pivot_sql(&def, &invalid).is_err());
    invalid = visual.clone();
    invalid.pivot_levels.as_mut().unwrap().measures.truncate(3);
    assert!(generate_pivot_sql(&def, &invalid).is_err());
    def.measures[0].func = MeasureFn::Avg;
    assert!(generate_pivot_sql(&def, &visual).is_err());
    for func in [MeasureFn::Min, MeasureFn::Max, MeasureFn::Stddev] {
        def.measures[0].func = func;
        visual.pivot_levels.as_mut().unwrap().measures[0].func = func;
        assert!(generate_pivot_sql(&def, &visual).is_err());
    }
    def.measures[0].func = MeasureFn::Sum;
    visual.pivot_levels.as_mut().unwrap().measures[0].func = MeasureFn::Sum;
    for alias in ["__Level", "__ALL", "CITY"] {
        def.breakdowns[0].alias = alias.into();
        visual.x = Some(alias.into());
        assert!(generate_pivot_sql(&def, &visual).is_err(), "{alias}");
    }
    Ok(())
}

#[test]
fn only_a_direct_summary_of_the_validated_table_can_be_expanded() -> TestResult<()> {
    let (def, visual) = sales()?;
    for (key, value) in [
        ("source", plain()),
        ("limit", json!(10)),
        ("sort", json!([{"by": {"result": "area"}, "dir": "asc"}])),
        ("running", json!(true)),
        ("bin_width", json!(3)),
        ("columns", json!([col("orders", "buyer")])),
        (
            "computed",
            json!([{"name": "a", "expr": "1", "type": "number"}]),
        ),
        (
            "joins",
            json!([{"table": "extra", "kind": "left", "from": "orders",
                    "column": "id", "ref_column": "id"}]),
        ),
    ] {
        let mut raw = serde_json::to_value(&def)?;
        raw[key] = value;
        let changed = serde_json::from_value(raw)?;
        assert!(generate_pivot_sql(&changed, &visual).is_err(), "{key}");
    }
    let mut grouped = def;
    grouped.breakdowns[0].bucket = Some(Bucket::Month);
    assert!(generate_pivot_sql(&grouped, &visual).is_err());
    Ok(())
}

#[test]
fn a_distinct_id_cannot_double_as_an_axis_or_an_amount() -> TestResult<()> {
    for index in [0, 2] {
        let (mut def, visual) = sales()?;
        let buyer = serde_json::from_value(col("orders", "BUYER"))?;
        def.measures[index].column = Some(buyer);
        assert!(generate_pivot_sql(&def, &visual).is_err());
    }
    for index in [0, 1, 2, 3] {
        let (mut def, visual) = sales()?;
        def.breakdowns[index].column = def.measures[3].column.clone().unwrap();
        assert!(generate_pivot_sql(&def, &visual).is_err());
    }
    Ok(())
}

#[test]
fn unsafe_identifiers_and_numeric_conditions_never_reach_sql() -> TestResult<()> {
    let (mut def, visual) = sales()?;
    def.conditions = serde_json::from_value(json!([
        {"column": col("orders", "amount"), "op": "eq", "values": ["2 OR 1=1"]}
    ]))?;
    let error = generate_pivot_sql(&def, &visual).unwrap_err();
    assert_eq!(error.rule, Rule::BadValue);
    def.conditions.clear();
    for name in ["x` FROM other", "{{filter}}", "[[hidden]]"] {
        def.measures[0].alias = name.into();
        let error = generate_pivot_sql(&def, &visual).unwrap_err();
        assert_eq!(error.rule, Rule::ForbiddenText);
    }
    Ok(())
}
