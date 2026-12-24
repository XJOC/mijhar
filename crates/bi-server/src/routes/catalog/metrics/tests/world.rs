//! A generated source with one model, and the review that stands in for the
//! live schema and aggregate.

use axum::extract::FromRequestParts;
use axum::http::Method;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Role};
use bi_store::repos::catalog::{Meaning, ModelDefinition, ModelField};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::widgets::WidgetInput;
use serde_json::json;

use super::super::*;
use crate::test_support::{self, api_request, fixtures, signed_in};

pub(super) struct World {
    _dir: tempfile::TempDir,
    pub(super) state: AppState,
    pub(super) browser: BrowserAccess,
    pub(super) model_id: i64,
}

impl World {
    pub(super) async fn new() -> Self {
        let (dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let (_, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(pool, "sales", true).await;
        let folder = fixtures::folder(pool, "Sales", 0).await;
        let builder = serde_json::from_value(json!({
            "version":1, "table":"sales", "joins":[], "computed":[], "conditions":[],
            "measures":[], "breakdowns":[], "columns":[], "sort":[], "limit":null
        }))
        .unwrap();
        let input = QuestionInput {
            folder_id: folder.id,
            project_id: project.id,
            title: "Sales".into(),
            chart_type: ChartType::Table,
            sql_query: crate::routes::build::written(&builder, &project).unwrap(),
            builder: Some(builder),
            rows_sql: None,
            visual_config: VisualConfig::default(),
            filters: vec![],
        };
        let question = questions::create(pool, &input).await.unwrap();
        let mut tx = pool.begin().await.unwrap();
        let model = catalog::save_model_in(&mut tx, question.id, project.id, 0, &definition())
            .await
            .unwrap();
        tx.commit().await.unwrap();
        let req = api_request(Method::GET, "/", Some(&cookie), None);
        let browser = BrowserAccess::from_request_parts(&mut req.into_parts().0, &state)
            .await
            .unwrap();
        Self {
            _dir: dir,
            state,
            browser,
            model_id: model.id,
        }
    }

    pub(super) fn draft(&self) -> MetricDraft {
        serde_json::from_value(json!({
            "model_id":self.model_id, "revision":0, "name":"Net",
            "formula":{"unit":"riyal","gross":"gross","returns":"returns"}
        }))
        .unwrap()
    }

    pub(super) async fn metrics(&self) -> Vec<Metric> {
        let mut conn = self.state.pool.acquire().await.unwrap();
        catalog::metrics_in(&mut conn, self.model_id).await.unwrap()
    }

    // Stand in only for the live schema and aggregate. Exercise the real
    // SQLite revision, session receipt and publication transaction.
    pub(super) async fn assessment(&self) -> Assessment {
        self.review_for(&self.draft()).await
    }

    pub(super) async fn review_for(&self, draft: &MetricDraft) -> Assessment {
        let mut tx = self.state.pool.begin().await.unwrap();
        let user = BuildUser::load(&mut tx, self.browser.user.clone())
            .await
            .unwrap();
        let snapshot = Snapshot::read(&mut tx, draft, dates::now(), self.state.config.utc_offset)
            .await
            .unwrap();
        let uses: Vec<_> = snapshot
            .placements
            .into_iter()
            .map(|p| {
                let branch = p.bindings.branch_value;
                let (before, after, delta) = if branch.is_some() {
                    ("11200", "10600", "-600")
                } else {
                    ("19000", "18000", "-1000")
                };
                Impact {
                    widget_id: p.widget_id,
                    dashboard: p.title,
                    scope: branch.unwrap_or_else(|| "*".into()),
                    before: Some(before.into()),
                    after: Some(after.into()),
                    delta: Some(delta.into()),
                }
            })
            .collect();
        Assessment {
            revision: user.revision(),
            snapshot: snapshot.stamp,
            source: [1; 32],
            unplaced: uses.is_empty().then_some((None, None, None)),
            uses,
        }
    }
}

fn definition() -> ModelDefinition {
    let fields = [
        ("gross", "decimal", Meaning::Money),
        ("returns", "decimal", Meaning::Money),
        ("discounts", "decimal", Meaning::Money),
        ("city", "varchar", Meaning::Dimension),
    ]
    .into_iter()
    .map(|(name, kind, meaning)| ModelField {
        key: name.into(),
        column: name.into(),
        label: name.into(),
        description: String::new(),
        data_type: kind.into(),
        meaning,
        unit: (meaning == Meaning::Money).then(|| "riyal".into()),
        stamp: "b".repeat(64),
    })
    .collect();
    ModelDefinition {
        name: "Sales".into(),
        description: "Daily sales".into(),
        grain: "One row per branch and day".into(),
        row_stamp: "a".repeat(64),
        fields,
    }
}

impl World {
    pub(super) async fn placed(&mut self) -> MetricDraft {
        let pool = &self.state.pool;
        let model = catalog::model(pool, self.model_id).await.unwrap();
        let q = questions::get(pool, model.question_id).await.unwrap();
        let all = fixtures::dashboard(pool, q.folder_id, "Sales").await;
        let branch = fixtures::dashboard(pool, q.folder_id, "Branches").await;
        let mut draft = self.draft();
        let metric = Metric {
            id: 0,
            model_id: model.id,
            name: draft.name.clone(),
            revision: 0,
            formula: draft.formula.clone(),
        };
        let mut tx = pool.begin().await.unwrap();
        let published = catalog::save_metric_in(&mut tx, &metric, model.revision)
            .await
            .unwrap();
        let input = WidgetInput {
            question_id: None,
            project_id: Some(q.project_id),
            title: "Net".into(),
            chart_type: ChartType::Kpi,
            visual_config: VisualConfig {
                y: vec!["net_sales".into()],
                money: vec!["net_sales".into()],
                click: Some(bi_store::json_fields::Click::Off),
                ..VisualConfig::default()
            },
            ..WidgetInput::placing(0, None, 0, 2, 1)
        };
        for (board, city) in [(all.id, None), (branch.id, Some("Riyadh"))] {
            let bindings = MetricBindings {
                branch_field: city.map(|_| "city".into()),
                branch_value: city.map(str::to_owned),
                ..MetricBindings::default()
            };
            catalog::place_metric_in(
                &mut tx,
                board,
                &input,
                &published,
                model.revision,
                &bindings,
            )
            .await
            .unwrap();
        }
        tx.commit().await.unwrap();
        self.browser = self.browser.after_write(pool).await.unwrap();
        draft.id = Some(published.id);
        draft.revision = published.revision;
        draft.formula.discounts = Some("discounts".into());
        draft
    }
}
