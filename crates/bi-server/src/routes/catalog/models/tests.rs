use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::catalog::{Meaning, Model, ModelDefinition};
use serde_json::{Value, json};

use super::super::{ModelDraft, source::Output};
use super::{definition, sample};
use crate::error::AppError;
use crate::test_support::{self, call, fixtures, signed_in};

pub(super) fn draft() -> Value {
    json!({
        "question_id": 4, "project_id": 2, "folder_id": 1, "revision": 0,
        "name": "Daily shipments", "description": "Completed only", "grain": "One shipment",
        "fields": [
            {"label": "Parcels", "column": "parcels", "description": "Number per shipment",
             "meaning": "quantity", "unit": "parcel"},
            {"label": "City", "column": "city", "description": "Destination",
             "meaning": "dimension"}
        ]
    })
}

pub(super) fn columns() -> Vec<Output> {
    [("city", "varchar"), ("parcels", "int"), ("verified", "int")]
        .into_iter()
        .map(|(name, kind)| Output {
            name: name.into(),
            data_type: kind.into(),
            stamp: format!("origin-{name}"),
        })
        .collect()
}

fn build(body: Value, old: Option<&Model>) -> Result<ModelDefinition, AppError> {
    let draft: ModelDraft = serde_json::from_value(body).unwrap();
    definition::build(&draft, old, "rows", &columns())
}

#[test]
fn rejects_wrong_units_ambiguous_fields_and_untrusted_bindings() {
    for (key, value) in [
        ("description", json!("   ")),
        ("meaning", json!("identifier")),
        ("meaning", json!("money")),
        ("unit", json!(null)),
        ("unit", json!(" ")),
        ("column", json!("PARCELS")),
        ("column", json!("absent")),
        ("column", json!("city")),
        ("key", json!("forged")),
    ] {
        let mut input = draft();
        input["fields"][0][key] = value;
        assert!(build(input, None).is_err(), "{key}");
    }
    let mut input = draft();
    input["fields"][1]["meaning"] = json!("money");
    input["fields"][1]["unit"] = json!("riyal");
    assert!(build(input, None).is_err());
    let mut input = draft();
    input["fields"][0]["stamp"] = json!("spoofed");
    assert!(serde_json::from_value::<ModelDraft>(input).is_err());
}

fn existing() -> Model {
    Model {
        id: 3,
        question_id: 4,
        project_id: 2,
        revision: 1,
        active: true,
        definition: build(draft(), None).unwrap(),
    }
}

fn edit(old: &Model) -> Value {
    let mut input = draft();
    input["revision"] = json!(old.revision);
    for (i, field) in old.definition.fields.iter().enumerate() {
        input["fields"][i]["key"] = json!(field.key);
    }
    input
}

#[test]
fn explicit_rebinding_preserves_keys_and_uses_the_current_origin() {
    let old = existing();
    let mut input = edit(&old);
    input["fields"][0]["column"] = json!("verified");
    let next = build(input.clone(), Some(&old)).unwrap();
    assert_eq!(next.fields[0].key, old.definition.fields[0].key);
    assert_eq!(next.fields[0].data_type, "int");
    assert_eq!(next.fields[0].meaning, Meaning::Quantity);
    assert_eq!(next.fields[0].stamp, "origin-verified");
    assert_eq!(next.fields[1], old.definition.fields[1]);
    input["fields"][0]["unit"] = json!("crate");
    assert!(build(input, Some(&old)).is_err());

    for key in [
        Value::Null,
        json!("forged"),
        json!(old.definition.fields[1].key),
    ] {
        let mut input = edit(&old);
        input["fields"][0]["key"] = key;
        assert!(build(input, Some(&old)).is_err());
    }
    assert!(matches!(
        build(draft(), Some(&old)),
        Err(AppError::Conflict)
    ));
    assert!(matches!(build(edit(&old), None), Err(AppError::Conflict)));
}

#[tokio::test]
async fn denies_reading_and_publishing_before_source_lookup() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, cookie) = signed_in(&state.pool, "reader@example.org", Role::Viewer, 3600)
        .await
        .unwrap();
    let root = "/api/v1/catalog/models";
    for (path, body) in [
        ("preview", draft()),
        ("apply", json!({"review_id":"denied", "draft":draft()})),
        ("stop", json!({"id":3, "revision":1})),
    ] {
        let uri = format!("{root}/{path}");
        let sent = call(&state, Method::POST, &uri, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
    let uri = format!("{root}?project_id=2&folder_id=1");
    let sent = call(&state, Method::GET, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({"code":"not_found"}));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[test]
fn sample_projects_only_reviewed_columns_in_review_order() {
    let source = serde_json::from_value(json!({
        "version":1, "table":"shipments", "columns":[], "conditions":[], "joins":[],
        "computed":[], "breakdowns":[], "measures":[], "sort":[], "limit":3
    }))
    .unwrap();
    let model = existing();
    let stage = sample::stage(source, &model.definition.fields);
    let sql = bi_store::builder::generate_sql(&stage).unwrap();
    assert!(sql.starts_with("SELECT `sample`.`parcels`,\n       `sample`.`city`\nFROM ("));
    assert!(sql.contains("LIMIT 3\n) AS `sample`"));
    assert!(sql.ends_with("LIMIT 10"));
}

#[tokio::test]
async fn review_wraps_the_engine_output_without_reinterpreting_rows_or_names() {
    use axum::body::to_bytes;
    use bi_engine::limits::Output;

    let name = "Quotes \" & braces }";
    let sample = json!({"columns":["city"],"rows":[["جدة"]],"truncated":false});
    let bytes = serde_json::to_vec(&sample).unwrap();
    let output = Output {
        chunks: bytes.chunks(7).map(<[u8]>::to_vec).collect(),
        rows: 1,
        truncated: false,
    };
    let response = sample::response("opaque", &[name.to_owned()], output).unwrap();
    let bytes = to_bytes(response.into_body(), 1024).await.unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&bytes).unwrap(),
        json!({"review_id":"opaque","affected":[name],"sample":sample})
    );
}

#[test]
fn only_known_compatible_outputs_can_carry_a_meaning_and_unit() {
    for (kind, meaning, unit, valid) in [
        ("date", "date", None, true),
        ("timestamp", "date", None, true),
        ("int", "date", None, false),
        ("year", "quantity", Some("parcel"), false),
        ("bigint", "identifier", None, true),
        ("varchar", "identifier", Some("kg"), false),
        ("varchar", "quantity", Some("kg"), false),
        ("decimal", "money", Some("riyal"), true),
        ("int", "money", Some("halala"), true),
        ("float", "money", Some("riyal"), false),
        ("double", "quantity", Some("kg"), true),
        ("int", "quantity", Some("riyal"), false),
        ("unknown", "dimension", None, false),
    ] {
        let mut input = draft();
        input["fields"][0]["meaning"] = json!(meaning);
        input["fields"][0]["unit"] = json!(unit);
        let draft = serde_json::from_value(input).unwrap();
        let mut outputs = columns();
        outputs[1].data_type = kind.into();
        let bound = definition::build(&draft, None, "rows", &outputs);
        assert_eq!(bound.is_ok(), valid, "{kind}/{meaning}/{unit:?}");
    }
}

#[test]
fn reject_lost_keys_ambiguous_labels_and_over_budget_definitions() {
    let old = existing();
    let mut edit = edit(&old);
    edit["fields"].as_array_mut().unwrap().pop();
    assert!(build(edit, Some(&old)).is_err());
    let mut input = draft();
    input["fields"][0]["label"] = json!(" city ");
    assert!(build(input, None).is_err());
    let mut input = draft();
    input["description"] = json!("   ");
    assert!(build(input, None).is_err());
    let mut input = draft();
    let mut outputs = Vec::new();
    let mut fields = Vec::new();
    for i in 0..36 {
        let name = format!("field{i}");
        fields.push(json!({
            "column":name, "label":name, "meaning":"dimension", "description":"a".repeat(2000)
        }));
        outputs.push(Output {
            stamp: "x".repeat(64),
            name,
            data_type: "varchar".into(),
        });
    }
    input["fields"] = json!(fields);
    let draft = serde_json::from_value(input).unwrap();
    assert!(definition::build(&draft, None, "rows", &outputs).is_err());
}

#[tokio::test]
async fn a_write_lock_change_stops_the_catalog_before_its_next_chunk() {
    use axum::body::to_bytes;
    use bi_store::repos::trash;
    use futures_util::StreamExt;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let revision = trash::access_revision(pool).await.unwrap();
    let chunks = vec![b"[1".to_vec(), b",2]".to_vec()];
    let body = super::guarded_list(pool.clone(), revision, chunks.clone()).into_body();
    assert_eq!(to_bytes(body, 10).await.unwrap(), "[1,2]");
    let body = super::guarded_list(pool.clone(), revision, chunks).into_body();
    let mut data = body.into_data_stream();
    assert_eq!(data.next().await.unwrap().unwrap(), "[1");
    sqlx::query("UPDATE field_state SET lock_revision = lock_revision + 1 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    assert!(data.next().await.unwrap().is_err());
}

#[cfg(feature = "live-db")]
#[tokio::test]
async fn preview_caps_the_generated_orders_and_projects_only_the_requested_output() {
    use bi_store::builder::{BuilderDef, generate_sql};
    use bi_store::models::ChartType;
    use bi_store::repos::{catalog, questions};

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let project = fixtures::live_project(pool, 100).await;
    let folder = fixtures::folder(pool, "Operations", 0).await;
    let (_, admin) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let builder: BuilderDef = serde_json::from_value(json!({
        "version":1, "table":"orders", "columns":[], "conditions":[], "joins":[],
        "computed":[], "breakdowns":[], "measures":[], "sort":[], "limit":null
    }))
    .unwrap();
    let input = questions::QuestionInput {
        folder_id: folder.id,
        project_id: project.id,
        title: "Orders".into(),
        chart_type: ChartType::Table,
        sql_query: generate_sql(&builder).unwrap(),
        builder: Some(builder),
        rows_sql: None,
        visual_config: Default::default(),
        filters: vec![],
    };
    let question = questions::create(pool, &input).await.unwrap();
    let draft = json!({
        "question_id":question.id, "project_id":project.id, "folder_id":folder.id,
        "revision":0, "name":"Orders", "grain":"One order", "description":"All orders",
        "fields":[{"column":"id","label":"Order","description":"Order key","meaning":"identifier"}]
    });
    let uri = "/api/v1/catalog/models/preview";
    let sent = call(&state, Method::POST, uri, &admin, Some(draft))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["affected"], json!([]));
    let sample = &sent.body["sample"];
    assert_eq!(sample["columns"], json!(["id"]));
    let rows = sample["rows"].as_array().unwrap();
    assert_eq!(rows.len(), 10);
    assert!(rows.iter().all(|row| row.as_array().unwrap().len() == 1));
    assert!(catalog::models(pool, project.id).await.unwrap().is_empty());
}
