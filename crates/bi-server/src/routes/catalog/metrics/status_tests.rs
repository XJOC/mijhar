use axum::extract::FromRequestParts;
use axum::http::{Method, StatusCode};
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::catalog::{Meaning, ModelDefinition, ModelField};
use bi_store::repos::questions::{self, QuestionInput};
use serde_json::{from_value, json, to_value};

use super::*;
use crate::test_support::{self, api_request, call, fixtures, signed_in};

#[tokio::test]
async fn only_the_publisher_sees_a_stopped_definition_and_only_it_has_a_flag() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (model, source, stopped) = withdrawn(&state.pool).await;
    let mut tx = state.pool.begin().await.unwrap();
    let next = Metric {
        id: 0,
        revision: 0,
        name: "Published".into(),
        ..stopped.clone()
    };
    let live = catalog::save_metric_in(&mut tx, &next, model.revision)
        .await
        .unwrap();
    assert!(matches!(
        catalog::metric_in(&mut tx, stopped.id).await,
        Err(StoreError::NotFound)
    ));
    tx.commit().await.unwrap();
    let author = listed_metrics(&state.pool, Role::Viewer, &model, &source)
        .await
        .unwrap();
    assert_eq!(to_value(author).unwrap(), json!([live]));
    let admin = listed_metrics(&state.pool, Role::Admin, &model, &source)
        .await
        .unwrap();
    let mut flagged = json!(stopped);
    flagged["active"] = json!(false);
    assert_eq!(to_value(admin).unwrap(), json!([flagged, live]));
    assert!(from_value::<MetricDraft>(flagged.clone()).is_err());
    flagged["active"] = json!(true);
    let input = json!({"review_id":"x","draft":flagged});
    assert!(from_value::<Apply<MetricDraft>>(input).is_err());
    let query = json!({"model_id":model.id,"folder_id":1,"active":false});
    assert!(from_value::<ModelQuery>(query).is_err());
}

#[tokio::test]
async fn a_lost_output_blocks_calculation_without_hiding_the_definition_for_repair() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (model, mut source, stopped) = withdrawn(&state.pool).await;
    source.columns.retain(|field| field.name != "refund");
    let listed = listed_metrics(&state.pool, Role::Admin, &model, &source)
        .await
        .unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].metric, stopped);
    assert_eq!(listed[0].active, Some(false));
    let empty = MetricBindings::default();
    let result = calculation::bind(&source, &model, &stopped.formula, &empty, &[]);
    assert!(matches!(result, Err(AppError::Conflict)));
}

#[tokio::test]
async fn a_stopped_metric_cannot_be_placed_even_by_a_publisher_with_the_latest_revision() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, _, stopped) = withdrawn(&state.pool).await;
    let folder = fixtures::folder(&state.pool, "Boards", 1).await;
    let board = fixtures::dashboard(&state.pool, folder.id, "Daily").await;
    let (_, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let body = json!({
        "metric_id": stopped.id, "revision": stopped.revision, "dashboard_id": board.id,
        "title": "Net", "bindings": {}
    });
    let path = "/api/v1/catalog/place";
    let reply = call(&state, Method::POST, path, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(reply.status, StatusCode::NOT_FOUND);
    assert_eq!(reply.body, json!({"code":"not_found"}));
}

#[tokio::test]
async fn the_same_formula_can_be_reapproved_only_with_a_new_review() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (model, source, stopped) = withdrawn(&state.pool).await;
    let (_, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let req = api_request(Method::GET, "/", Some(&cookie), None);
    let browser = BrowserAccess::from_request_parts(&mut req.into_parts().0, &state)
        .await
        .unwrap();
    let draft = || from_value::<MetricDraft>(json!(stopped)).unwrap();
    validate(&draft()).unwrap();
    let mut tx = state.pool.begin().await.unwrap();
    let user = BuildUser::load(&mut tx, browser.user.clone())
        .await
        .unwrap();
    let snapshot = Snapshot::read(&mut tx, &draft(), dates::now(), state.config.utc_offset)
        .await
        .unwrap();
    assert!(snapshot.previous.is_none());
    tx.commit().await.unwrap();
    let empty = MetricBindings::default();
    calculation::bind(&source, &model, &stopped.formula, &empty, &[]).unwrap();
    // Substitute the live schema and aggregate. The receipt and commit use the real store.
    let check = Assessment {
        revision: user.revision(),
        snapshot: snapshot.stamp,
        source: [1; 32],
        unplaced: Some((None, Some("0".into()), None)),
        uses: vec![],
    };
    let unknown = "0".repeat(64);
    let denied = check.publish(&state, &browser, &unknown, draft()).await;
    assert!(denied.is_err());
    let id = check.issue(&state, &browser, &draft()).await.unwrap();
    let hidden = listed_metrics(&state.pool, Role::Viewer, &model, &source)
        .await
        .unwrap();
    assert!(hidden.is_empty());
    let (saved, _) = check.publish(&state, &browser, &id, draft()).await.unwrap();
    assert_eq!(saved.revision, stopped.revision + 1);
    assert_eq!(saved.formula, stopped.formula);
    for role in [Role::Viewer, Role::Admin] {
        let listed = listed_metrics(&state.pool, role, &model, &source)
            .await
            .unwrap();
        assert_eq!(to_value(listed).unwrap(), json!([saved]));
    }
}

async fn withdrawn(pool: &SqlitePool) -> (Model, source::Source, Metric) {
    let project = fixtures::project(pool, "shop", true).await;
    let folder = fixtures::folder(pool, "Sales", 0).await;
    let def = from_value(json!({
        "version":1, "table":"sales", "joins":[], "computed":[], "conditions":[],
        "measures":[], "breakdowns":[], "columns":[], "sort":[], "limit":null
    }))
    .unwrap();
    let question = QuestionInput {
        folder_id: folder.id,
        project_id: project.id,
        title: "Sales".into(),
        chart_type: ChartType::Table,
        sql_query: crate::routes::build::written(&def, &project).unwrap(),
        builder: Some(def.clone()),
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: vec![],
    };
    let question = questions::create(pool, &question).await.unwrap();
    let definition = definition();
    let mut tx = pool.begin().await.unwrap();
    let model = catalog::save_model_in(&mut tx, question.id, project.id, 0, &definition)
        .await
        .unwrap();
    let metric = from_value(json!({
        "id":0, "revision":0, "model_id":model.id, "name":"Stopped",
        "formula":{"unit":"riyal", "gross":"gross", "returns":"refund"}
    }))
    .unwrap();
    let mut saved = catalog::save_metric_in(&mut tx, &metric, model.revision)
        .await
        .unwrap();
    catalog::stop_metric_in(&mut tx, saved.id, saved.revision)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    saved.revision += 1;
    let source = source::Source {
        project,
        def,
        row_stamp: definition.row_stamp,
        columns: definition
            .fields
            .into_iter()
            .map(|f| source::Output {
                name: f.column,
                data_type: f.data_type,
                stamp: f.stamp,
            })
            .collect(),
    };
    (model, source, saved)
}

fn definition() -> ModelDefinition {
    let fields = ["gross", "refund"].map(|key| ModelField {
        key: key.into(),
        column: key.into(),
        label: key.into(),
        description: String::new(),
        data_type: "decimal".into(),
        meaning: Meaning::Money,
        unit: Some("riyal".into()),
        stamp: "b".repeat(64),
    });
    ModelDefinition {
        name: "Sales".into(),
        description: String::new(),
        grain: "Day".into(),
        row_stamp: "a".repeat(64),
        fields: fields.into(),
    }
}
