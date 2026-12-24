use bi_engine::explorer::{Column, Table};
use serde_json::{Value, json};

use super::*;

fn catalog() -> Catalog {
    let columns = [
        ("id", "bigint"),
        ("city", "varchar"),
        ("parcels", "int"),
        ("day", "date"),
    ];
    Catalog {
        tables: vec![Table {
            name: "shipments".into(),
            view: false,
            approx_rows: None,
            columns: columns
                .into_iter()
                .map(|(name, data_type)| Column {
                    name: name.into(),
                    data_type: data_type.into(),
                    nullable: false,
                    primary_key: name == "id",
                })
                .collect(),
            relations: vec![],
        }],
    }
}

fn rows() -> Value {
    json!({
        "version":1, "table":"shipments", "joins":[], "computed":[], "conditions":[],
        "measures":[], "breakdowns":[], "columns":[], "sort":[], "limit":null
    })
}

fn stage(inner: Value) -> Value {
    let mut outer = rows();
    outer["source"] = inner;
    outer["table"] = json!("step");
    outer
}

fn output(value: Value) -> Option<Vec<Field>> {
    columns(&serde_json::from_value(value).unwrap(), &catalog())
}

#[test]
fn each_stage_must_leave_usable_unambiguous_columns() {
    let mut def = rows();
    def["measures"] = json!([{"fn":"count","as":"City"}]);
    def["breakdowns"] = json!([{"column":{"table":"shipments","name":"city"},"as":"city"}]);
    assert!(output(def.clone()).is_none());
    assert!(output(stage(def)).is_none());
    let mut repeated = rows();
    let city = json!({"table":"shipments","name":"city"});
    repeated["columns"] = json!([city, city]);
    assert!(output(repeated).is_none());
    let mut schema = catalog();
    let def = serde_json::from_value(rows()).unwrap();
    schema.tables[0].columns[0].data_type = "unrecognized".into();
    assert!(columns(&def, &schema).is_none());
    schema.tables[0].columns.clear();
    assert!(columns(&def, &schema).is_none());
}

#[test]
fn an_oversized_wildcard_never_returns_a_partial_schema() {
    let mut schema = catalog();
    let def = serde_json::from_value(rows()).unwrap();
    let table = &mut schema.tables[0];
    let id = table.columns[0].clone();
    table.columns.extend((4..MAX_FIELDS).map(|i| Column {
        name: format!("c_{i}"),
        ..id.clone()
    }));
    assert_eq!(columns(&def, &schema).unwrap().len(), MAX_FIELDS);
    schema.tables[0].columns[0].name = "shipment".into();
    schema.tables[0].columns.push(id);
    assert!(columns(&def, &schema).is_none());
}

#[test]
fn reserves_one_more_stage_and_checks_the_definition() {
    let mut def = stage(stage(stage(rows())));
    assert_eq!(output(def.clone()).unwrap().len(), 4);
    assert!(output(stage(def.clone())).is_none());
    def["source"]["version"] = json!(99);
    assert!(output(def).is_none());
}

#[test]
fn summaries_use_only_the_immediately_preceding_output() {
    let mut def = rows();
    def["columns"] = json!([{"table":"shipments","name":"parcels"}]);
    let mut outer = stage(def);
    outer["measures"] = json!([
        {"fn":"sum","column":{"table":"step","name":"parcels"},"as":"total"}
    ]);
    let result = output(outer.clone()).unwrap();
    assert_eq!(
        serde_json::to_value(result).unwrap(),
        json!([{"name":"total","type":"decimal"}])
    );
    outer["measures"][0]["column"]["name"] = json!("id");
    assert!(output(outer).is_none());
}

#[test]
fn approximate_aggregates_never_become_exact_money_inputs() {
    let mut schema = catalog();
    let mut def = rows();
    let column = json!({"table":"shipments","name":"parcels"});
    def["measures"] = json!([
        {"fn":"sum","column":column,"as":"total"},
        {"fn":"stddev","column":column,"as":"spread"}
    ]);
    let def = serde_json::from_value(def).unwrap();
    let result = columns(&def, &schema).unwrap();
    assert_eq!(result[0].data_type, "decimal");
    assert_eq!(result[1].data_type, "double");
    schema.tables[0].columns[2].data_type = "float".into();
    assert_eq!(columns(&def, &schema).unwrap()[0].data_type, "double");
}
