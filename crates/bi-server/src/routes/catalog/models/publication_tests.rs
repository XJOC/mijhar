//! Exercise the writer with generated source metadata, without a project connection.

use axum::extract::FromRequestParts;
use axum::http::{Method, StatusCode};
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Role};
use bi_store::repos::catalog::{Metric, MetricFormula, ModelStep, Operation};
use bi_store::repos::questions::QuestionInput;
use serde_json::json;

use super::*;
use crate::test_support::{self, api_request, call, fixtures, signed_in};

struct Publication {
    _dir: tempfile::TempDir,
    state: AppState,
    cookie: String,
    source: Source,
    draft: ModelDraft,
}

impl Publication {
    async fn new() -> Self {
        let (dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let (_, cookie) = signed_in(pool, "author@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(pool, "shipping", true).await;
        let folder = fixtures::folder(pool, "Operations", 0).await;
        let def = serde_json::from_value(json!({
            "version": 1, "table": "shipments", "joins": [], "conditions": [], "computed": [],
            "columns": [], "measures": [], "breakdowns": [], "sort": [], "limit": null
        }))
        .unwrap();
        let input = QuestionInput {
            folder_id: folder.id,
            project_id: project.id,
            title: "Original".into(),
            chart_type: ChartType::Table,
            sql_query: crate::routes::build::written(&def, &project).unwrap(),
            builder: Some(def.clone()),
            rows_sql: None,
            visual_config: VisualConfig::default(),
            filters: vec![],
        };
        let question = questions::create(pool, &input).await.unwrap();
        let mut draft: ModelDraft = serde_json::from_value(tests::draft()).unwrap();
        draft.question_id = question.id;
        draft.project_id = project.id;
        draft.folder_id = folder.id;
        Self {
            _dir: dir,
            state,
            cookie,
            draft,
            source: Source {
                project,
                def,
                row_stamp: "approved-rows".into(),
                columns: tests::columns(),
            },
        }
    }

    async fn auth(&self) -> (BrowserAccess, BuildUser) {
        let request = api_request(Method::GET, "/", Some(&self.cookie), None);
        let mut parts = request.into_parts().0;
        let browser = BrowserAccess::from_request_parts(&mut parts, &self.state)
            .await
            .unwrap();
        let user = BuildUser::from_request_parts(&mut parts, &self.state)
            .await
            .unwrap();
        (browser, user)
    }

    async fn candidate(&self) -> Candidate {
        let previous = catalog::model_for_question(&self.state.pool, self.draft.question_id)
            .await
            .unwrap();
        let definition = definition::build(
            &self.draft,
            previous.as_ref(),
            &self.source.row_stamp,
            &self.source.columns,
        )
        .unwrap();
        Candidate {
            source: self.source.clone(),
            previous,
            definition,
        }
    }

    async fn issue(&self) -> Result<(String, Vec<String>), AppError> {
        let (browser, user) = self.auth().await;
        self.candidate()
            .await
            .issue(&self.state, &browser, &user, &self.draft)
            .await
    }

    async fn confirm(&self, id: &str) -> Result<Model, AppError> {
        let (browser, user) = self.auth().await;
        self.candidate()
            .await
            .publish(&self.state, &browser, &user, &self.draft, id)
            .await
    }

    async fn initial(&mut self) -> Model {
        let (id, affected) = self.issue().await.unwrap();
        assert!(affected.is_empty());
        let model = self.confirm(&id).await.unwrap();
        self.draft.revision = model.revision;
        for (field, approved) in self.draft.fields.iter_mut().zip(&model.definition.fields) {
            field.key = Some(approved.key.clone());
        }
        model
    }

    async fn add_question(&self, model: &Model, name: &str, operation: Operation) {
        let sum = operation == Operation::Sum;
        let step = ModelStep {
            operation,
            field: sum.then(|| model.definition.fields[0].key.clone()),
            filter_field: (!sum).then(|| model.definition.fields[1].key.clone()),
            filter_value: (!sum).then(|| "جدة".into()),
        };
        let mut tx = self.state.pool.begin().await.unwrap();
        catalog::create_derived_in(
            &mut tx,
            model.id,
            model.revision,
            self.draft.folder_id,
            name,
            &step,
        )
        .await
        .unwrap();
        tx.commit().await.unwrap();
    }
}

#[tokio::test]
async fn a_new_output_or_changed_draft_invalidates_review_without_publishing() {
    let mut p = Publication::new().await;
    let (id, _) = p.issue().await.unwrap();
    p.source.columns[2].stamp.push('x');
    assert_eq!(p.confirm(&id).await.unwrap_err().code(), "conflict");
    p.source.columns[2].stamp.pop();
    p.draft.description.push('x');
    assert_eq!(p.confirm(&id).await.unwrap_err().code(), "conflict");
    assert!(
        catalog::models(&p.state.pool, p.draft.project_id)
            .await
            .unwrap()
            .is_empty()
    );
    p.draft.description.pop();
    let candidate = p.candidate().await;
    let (browser, user) = p.auth().await;
    let publish = || candidate.publish(&p.state, &browser, &user, &p.draft, &id);
    let (left, right) = tokio::join!(publish(), publish());
    assert_ne!(left.is_ok(), right.is_ok());
    assert_eq!(left.and(right).unwrap_err().code(), "conflict");
    let saved = catalog::models(&p.state.pool, p.draft.project_id)
        .await
        .unwrap();
    assert_eq!(saved.len(), 1);
    assert_eq!(saved[0].revision, 1);
}

#[tokio::test]
async fn review_tracks_only_dependent_sums_but_pins_every_saved_use() {
    let mut p = Publication::new().await;
    let model = p.initial().await;
    p.add_question(&model, "Total", Operation::Sum).await;
    p.add_question(&model, "City", Operation::Count).await;
    p.draft.fields[0].description = "New wording".into();
    assert!(p.issue().await.unwrap().1.is_empty());
    p.draft.fields[0].unit = Some("box".into());
    assert_eq!(p.issue().await.unwrap().1, ["Total"]);
    p.draft.fields[0].unit = None;
    p.draft.fields[0].meaning = catalog::Meaning::Identifier;
    assert!(p.issue().await.is_err());
    p.draft.fields[0].meaning = catalog::Meaning::Quantity;
    p.draft.fields[0].unit = Some("parcel".into());
    p.draft.fields[0].column = "verified".into();
    let (id, affected) = p.issue().await.unwrap();
    assert_eq!(affected, ["Total"]);
    p.add_question(&model, "Other count", Operation::Count)
        .await;
    assert_eq!(p.confirm(&id).await.unwrap_err().code(), "conflict");
    p.source.row_stamp.push('x');
    let (id, affected) = p.issue().await.unwrap();
    assert_eq!(affected, ["Total", "City", "Other count"]);
    let approved = p.confirm(&id).await.unwrap();
    assert_eq!(approved.revision, 2);
    assert_eq!(
        approved.definition.fields[0].key,
        model.definition.fields[0].key
    );
    assert_eq!(approved.definition.fields[0].column, "verified");
}

#[tokio::test]
async fn changing_currency_withdraws_the_metric_only_on_confirm() {
    let mut p = Publication::new().await;
    p.draft.fields[1].column = "verified".into();
    for field in &mut p.draft.fields {
        field.meaning = catalog::Meaning::Money;
        field.unit = Some("riyal".into());
    }
    let model = p.initial().await;
    let metric = Metric {
        id: 0,
        revision: 0,
        model_id: model.id,
        name: "Net".into(),
        formula: MetricFormula {
            unit: "riyal".into(),
            gross: model.definition.fields[0].key.clone(),
            returns: model.definition.fields[1].key.clone(),
            discounts: None,
        },
    };
    let mut tx = p.state.pool.begin().await.unwrap();
    let metric = catalog::save_metric_in(&mut tx, &metric, model.revision)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    p.draft.fields[1].unit = Some("halala".into());
    let (id, affected) = p.issue().await.unwrap();
    assert_eq!(affected, ["Net"]);
    let mut conn = p.state.pool.acquire().await.unwrap();
    assert_eq!(
        catalog::metric_in(&mut conn, metric.id).await.unwrap(),
        metric
    );
    drop(conn);
    p.confirm(&id).await.unwrap();
    let mut conn = p.state.pool.acquire().await.unwrap();
    assert!(matches!(
        catalog::metric_in(&mut conn, metric.id).await,
        Err(StoreError::NotFound)
    ));
    let stopped = catalog::metrics_for_review_in(&mut conn, model.id)
        .await
        .unwrap();
    assert_eq!(stopped[0].revision, metric.revision + 1);
}

#[tokio::test]
async fn stop_needs_the_current_revision_and_admin_can_recover_keys_without_stamps() {
    let mut p = Publication::new().await;
    let model = p.initial().await;
    let stop = "/api/v1/catalog/models/stop";
    let body = json!({"id": model.id, "revision": model.revision});
    for status in [StatusCode::NO_CONTENT, StatusCode::CONFLICT] {
        let sent = call(&p.state, Method::POST, stop, &p.cookie, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(sent.status, status);
    }
    let uri = format!(
        "/api/v1/catalog/models?project_id={}&folder_id={}",
        p.draft.project_id, p.draft.folder_id
    );
    let found = call(&p.state, Method::GET, &uri, &p.cookie, None)
        .await
        .unwrap();
    assert_eq!(found.status, StatusCode::OK);
    let item = &found.body[0];
    assert_eq!(item["active"], false);
    assert_eq!(item["revision"], model.revision + 1);
    assert_eq!(item["definition"]["row_stamp"], "");
    assert_eq!(item["definition"]["fields"][0]["stamp"], "");
    assert_eq!(
        item["definition"]["fields"][0]["key"],
        model.definition.fields[0].key
    );
    assert!(!found.body.to_string().contains("SELECT"));
    assert!(fixtures::query_logs(&p.state.pool).await.is_empty());
}

#[tokio::test]
async fn building_in_the_destination_does_not_disclose_an_uneditable_source() {
    use crate::test_support::roles;

    let mut p = Publication::new().await;
    let model = p.initial().await;
    let pool = &p.state.pool;
    let destination = fixtures::folder(pool, "Other", 1).await.id;
    let grants = [(p.draft.folder_id, false), (destination, true)];
    let role = roles::role(pool, "Builder", &grants, &[model.project_id]).await;
    let (_, cookie) = roles::holder(pool, "builder@example.test", role).await;
    let uri = format!(
        "/api/v1/catalog/models?project_id={}&folder_id={destination}",
        model.project_id
    );
    let sent = call(&p.state, Method::GET, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body, json!([]));
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn withdrawing_before_delivery_rejects_the_pending_catalog_body() {
    let mut p = Publication::new().await;
    let model = p.initial().await;
    let (browser, _) = p.auth().await;
    let params = ModelsQuery {
        project_id: model.project_id,
        folder_id: p.draft.folder_id,
    };
    let pending = list(browser, State(p.state.clone()), QueryParams(params))
        .await
        .unwrap();
    assert_eq!(pending.headers()["cache-control"], "private, no-store");
    let mut tx = p.state.pool.begin().await.unwrap();
    catalog::stop_model_in(&mut tx, model.id, model.revision)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    assert!(
        axum::body::to_bytes(pending.into_body(), 65536)
            .await
            .is_err()
    );
}
