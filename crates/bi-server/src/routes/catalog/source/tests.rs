use bi_engine::explorer::{Column, Table};
use bi_store::repos::catalog::{Meaning, ModelDefinition};
use serde_json::{Value, json};

use super::*;

#[test]
fn losing_parcels_preserves_only_the_approved_inputs_for_counting_jeddah() {
    let old = resolve(rows(&["city", "parcels"]));
    let model = approve(&old);
    let current = resolve(rows(&["verified", "city"]));
    let available = current.available(&model).unwrap();
    assert_eq!(available, [model.definition.fields[0].clone()]);
    assert_eq!(available[0].key, "key_city");
    assert_eq!(available[0].column, "city");
    assert_eq!(current.columns[0].name, "verified");
    assert_eq!(current.row_stamp, old.row_stamp);
    assert_ne!(current.columns[0].stamp, old.columns[1].stamp);
    let mut reviewed = model.clone();
    let replacement = &mut reviewed.definition.fields[1];
    replacement.column = "verified".into();
    assert_eq!(current.available(&reviewed).unwrap(), available);
    reviewed.definition.fields[1].stamp = current.columns[0].stamp.clone();
    let restored = current.available(&reviewed).unwrap();
    assert_eq!(restored[1].key, "key_parcels");
    assert_eq!(restored[1].column, "verified");

    // With a wildcard the same loss can happen without an edit to the question.
    let mut live = schema();
    live.tables[0].columns.retain(|c| c.name != "parcels");
    let current = from_schema(rows(&[]), &live).unwrap();
    assert_eq!(current.available(&model).unwrap(), available);
    assert!(matches!(
        from_schema(rows(&["city", "parcels"]), &live),
        Err(AppError::Conflict)
    ));
}

#[test]
fn changing_the_row_stops_the_count_as_well_as_the_sum() {
    let original = rows(&["city", "parcels"]);
    let model = approve(&resolve(original.clone()));
    let mut filtered = original.clone();
    filtered["conditions"] = json!([{
        "column":{"table":"shipments","name":"parcels"}, "op":"gt", "values":["0"]
    }]);
    let mut limited = original;
    limited["limit"] = json!(3);
    for def in [filtered, limited, summary("parcels")] {
        assert!(matches!(
            resolve(def).available(&model),
            Err(AppError::Conflict)
        ));
    }
}

fn project() -> Project {
    Project {
        id: 1,
        name: "Delivery".into(),
        slug: "delivery".into(),
        kind: "mysql".into(),
        env_url_key: None,
        db_host: Some("example.invalid".into()),
        db_port: Some(3306),
        db_user: Some("reader".into()),
        db_password_enc: None,
        db_name: "delivery".into(),
        max_connections: 1,
        max_rows: 1000,
        max_bytes: 65536,
        query_timeout_ms: 1000,
        is_active: true,
        created_at: Default::default(),
    }
}

fn schema() -> Catalog {
    let columns = [
        ("shipment_id", "bigint"),
        ("city", "varchar"),
        ("parcels", "int"),
        ("verified", "int"),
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
                    primary_key: name == "shipment_id",
                })
                .collect(),
            relations: vec![],
        }],
    }
}

fn rows(names: &[&str]) -> Value {
    let columns: Vec<_> = names
        .iter()
        .map(|name| json!({"table":"shipments","name":name}))
        .collect();
    json!({
        "version":1, "table":"shipments", "joins":[], "computed":[], "conditions":[],
        "measures":[], "breakdowns":[], "columns":columns, "sort":[], "limit":null
    })
}

fn summary(amount: &str) -> Value {
    let mut def = rows(&[]);
    def["breakdowns"] = json!([{"column":{"table":"shipments","name":"city"},"as":"city"}]);
    def["measures"] = json!([{
        "fn":"sum","column":{"table":"shipments","name":amount},"as":"parcels"
    }]);
    def
}

fn from_schema(def: Value, schema: &Catalog) -> Result<Source, AppError> {
    Source::resolve(7, project(), serde_json::from_value(def).unwrap(), schema)
}

fn resolve(def: Value) -> Source {
    from_schema(def, &schema()).unwrap()
}

fn approve(source: &Source) -> Model {
    let fields = source
        .columns
        .iter()
        .map(|column| {
            let quantity = column.name == "parcels";
            ModelField {
                key: format!("key_{}", column.name),
                column: column.name.clone(),
                label: column.name.clone(),
                description: "Approved delivery field".into(),
                data_type: column.data_type.clone(),
                meaning: if quantity {
                    Meaning::Quantity
                } else {
                    Meaning::Dimension
                },
                unit: quantity.then(|| "parcel".into()),
                stamp: column.stamp.clone(),
            }
        })
        .collect();
    Model {
        id: 2,
        question_id: 7,
        project_id: source.project.id,
        revision: 1,
        active: true,
        definition: ModelDefinition {
            name: "Delivery".into(),
            description: "Completed deliveries".into(),
            grain: "One shipment".into(),
            row_stamp: source.row_stamp.clone(),
            fields,
        },
    }
}

#[test]
fn an_unchanged_alias_and_type_cannot_hide_a_different_aggregate_input() {
    let original = resolve(summary("parcels"));
    let model = approve(&original);
    let changed = resolve(summary("verified"));
    assert_eq!(original.columns[1].data_type, changed.columns[1].data_type);
    let fields = changed.available(&model).unwrap();
    assert_eq!(fields, [model.definition.fields[0].clone()]);

    let ranked = |name| {
        let mut def = summary(name);
        def["sort"] = json!([{"by":{"result":"parcels"},"dir":"desc"}]);
        def["limit"] = json!(1);
        resolve(def)
    };
    let first = approve(&ranked("parcels"));
    assert!(ranked("verified").available(&first).is_err());
}

#[test]
fn an_inner_amount_becomes_a_row_dependency_when_used_in_an_outer_predicate() {
    let outer = |amount, filtered| {
        let mut def = rows(&[]);
        def["table"] = json!("by_city");
        def["source"] = summary(amount);
        if filtered {
            def["conditions"] = json!([{
                "column":{"table":"by_city","name":"parcels"},"op":"gt","values":["5"]
            }]);
        }
        resolve(def)
    };
    let model = approve(&outer("parcels", false));
    let fields = outer("verified", false).available(&model).unwrap();
    assert_eq!(fields, [model.definition.fields[0].clone()]);
    let model = approve(&outer("parcels", true));
    assert!(outer("verified", true).available(&model).is_err());
}

#[test]
fn a_live_type_change_reaches_the_right_dependencies_even_under_a_sum() {
    let mut live = schema();
    live.tables[0].columns[2].data_type = "bigint".into();
    let def = summary("parcels");
    let model = approve(&resolve(def.clone()));
    let changed = from_schema(def.clone(), &live).unwrap();
    assert_eq!(changed.available(&model).unwrap().len(), 1);
    live.tables[0].columns[1].data_type = "text".into();
    let changed = from_schema(def, &live).unwrap();
    assert!(changed.available(&model).is_err());
}

#[test]
fn identity_and_approval_are_required_but_labels_and_row_estimates_can_change() {
    let original = resolve(rows(&["city", "parcels"]));
    let mut model = approve(&original);
    model.definition.fields[0].label = "Destination".into();
    let mut schema = schema();
    schema.tables[0].approx_rows = Some(4);
    let def = &original.def;
    let updated = Source::resolve(7, project(), def.clone(), &schema).unwrap();
    assert_eq!(updated.available(&model).unwrap(), model.definition.fields);
    let mut other = project();
    other.db_host = Some("second.invalid".into());
    for (id, database) in [(7, other), (8, project())] {
        let moved = Source::resolve(id, database, def.clone(), &schema).unwrap();
        assert!(moved.available(&model).is_err());
    }
    model.active = false;
    assert!(original.available(&model).is_err());
}

#[test]
fn the_same_physical_column_on_different_sides_of_a_join_is_not_interchangeable() {
    let mut def = rows(&["city", "parcels"]);
    def["table"] = json!("earlier");
    def["source"] = rows(&[]);
    def["joins"] = json!([{
        "table":"shipments","from":"earlier","kind":"inner","comparison":"lt",
        "column":"shipment_id","ref_column":"shipment_id"
    }]);
    let model = approve(&resolve(def.clone()));
    def["columns"][0]["table"] = json!("earlier");
    let fields = resolve(def.clone()).available(&model).unwrap();
    assert_eq!(fields, [model.definition.fields[1].clone()]);
    def["joins"][0]["comparison"] = json!("gt");
    assert!(resolve(def).available(&model).is_err());
}

#[test]
fn display_order_is_independent_until_it_changes_a_measure_or_limits_rows() {
    let mut def = summary("parcels");
    let sorted = |def: &Value| {
        let mut changed = def.clone();
        changed["sort"] = json!([{"by":{"result":"city"},"dir":"desc"}]);
        resolve(changed)
    };
    let initial = resolve(def.clone());
    assert_eq!(sorted(&def).columns, initial.columns);
    assert_eq!(sorted(&def).row_stamp, initial.row_stamp);
    def["running"] = json!(true);
    let running = approve(&resolve(def.clone()));
    let fields = sorted(&def).available(&running).unwrap();
    assert_eq!(fields, [running.definition.fields[0].clone()]);
    def["limit"] = json!(1);
    let limited = approve(&resolve(def.clone()));
    assert!(sorted(&def).available(&limited).is_err());
}

#[tokio::test]
async fn published_read_requires_the_exact_live_approval_and_generated_sql() {
    use crate::test_support::{self, fixtures};
    use bi_store::builder::generate_sql;
    use bi_store::models::ChartType;
    use bi_store::repos::trash;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let project = fixtures::project(pool, "delivery", true).await;
    let folder = fixtures::folder(pool, "Questions", 0).await;
    let def = resolve(rows(&["city", "parcels"])).def;
    let mut input = questions::QuestionInput {
        folder_id: folder.id,
        project_id: project.id,
        title: "Shipments".into(),
        chart_type: ChartType::Table,
        sql_query: generate_sql(&def).unwrap(),
        builder: Some(def.clone()),
        rows_sql: None,
        visual_config: Default::default(),
        filters: vec![],
    };
    let id = questions::create(pool, &input).await.unwrap().id;
    let source = Source::resolve(id, project, def, &schema()).unwrap();
    let definition = approve(&source).definition;
    let mut tx = pool.begin().await.unwrap();
    let model = catalog::save_model_in(&mut tx, id, source.project.id, 0, &definition)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    let generation = query::cache::generation(pool).await.unwrap();
    let (database, builder) = stored(&state, &model, generation).await.unwrap();
    assert_eq!(database, source.project);
    assert_eq!(builder, source.def);
    assert!(stored(&state, &model, generation - 1).await.is_err());

    let mut altered = model.clone();
    altered.definition.fields[0].column = "verified".into();
    assert!(stored(&state, &altered, generation).await.is_err());
    input.sql_query = "SELECT 1".into();
    questions::update(pool, id, &input).await.unwrap();
    let generation = query::cache::generation(pool).await.unwrap();
    assert!(stored(&state, &model, generation).await.is_err());
    let changed = catalog::model(pool, model.id).await.unwrap();
    assert!(stored(&state, &changed, generation).await.is_err());
    trash::trash_question(pool, id).await.unwrap();
    assert!(stored(&state, &changed, generation).await.is_err());
    assert!(fixtures::query_logs(pool).await.is_empty());
}
