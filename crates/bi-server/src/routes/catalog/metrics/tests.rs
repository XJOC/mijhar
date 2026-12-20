use axum::extract::FromRequestParts;
use axum::http::{Method, StatusCode};
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Role};
use bi_store::repos::catalog::{Meaning, ModelDefinition, ModelField};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::widgets::WidgetInput;
use serde_json::json;

use super::*;
use crate::test_support::{self, api_request, call, fixtures, signed_in};

#[tokio::test]
async fn two_concurrent_confirmations_can_publish_only_one_revision() {
    let w = World::new().await;
    let check = w.assessment().await;
    let id = check.issue(&w.state, &w.browser, &w.draft()).await.unwrap();
    let confirm = || check.publish(&w.state, &w.browser, &id, w.draft());
    let (first, second) = tokio::join!(confirm(), confirm());
    assert_ne!(first.is_ok(), second.is_ok());
    assert_eq!(first.and(second).unwrap_err().code(), "conflict");
    let saved = w.metrics().await;
    assert_eq!(saved.len(), 1);
    assert_eq!(saved[0].revision, 1);
}

#[tokio::test]
async fn a_change_during_calculation_prevents_both_issue_and_publication() {
    let w = World::new().await;
    let check = w.assessment().await;
    let id = check.issue(&w.state, &w.browser, &w.draft()).await.unwrap();
    sqlx::query("UPDATE questions_all SET title = 'Edited' WHERE folder_id IS NOT NULL")
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert!(check.issue(&w.state, &w.browser, &w.draft()).await.is_err());
    assert!(
        check
            .publish(&w.state, &w.browser, &id, w.draft())
            .await
            .is_err()
    );
    assert!(w.metrics().await.is_empty());
}

#[tokio::test]
async fn new_calculation_cannot_reuse_a_review_with_different_totals() {
    let w = World::new().await;
    let mut check = w.assessment().await;
    let id = check.issue(&w.state, &w.browser, &w.draft()).await.unwrap();
    check.unplaced = Some((None, Some("0".into()), None));
    assert!(
        check
            .publish(&w.state, &w.browser, &id, w.draft())
            .await
            .is_err()
    );
    assert!(w.metrics().await.is_empty());
}

#[tokio::test]
async fn a_non_admin_cannot_probe_drafts_or_other_boards() {
    let w = World::new().await;
    let (_, cookie) = signed_in(&w.state.pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let url = format!(
        "/api/v1/catalog/metrics?model_id={}&folder_id=1",
        w.model_id
    );
    let list = call(&w.state, Method::GET, &url, &cookie, None)
        .await
        .unwrap();
    assert_eq!(list.status, StatusCode::NOT_FOUND);
    assert_eq!(list.body, json!({"code":"not_found"}));
    for action in ["preview", "apply"] {
        let path = format!("/api/v1/catalog/metrics/{action}");
        let reply = call(&w.state, Method::POST, &path, &cookie, Some(json!({})))
            .await
            .unwrap();
        assert_eq!(reply.status, StatusCode::FORBIDDEN);
    }
}

struct World {
    _dir: tempfile::TempDir,
    state: AppState,
    browser: BrowserAccess,
    model_id: i64,
}

impl World {
    async fn new() -> Self {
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

    fn draft(&self) -> MetricDraft {
        serde_json::from_value(json!({
            "model_id":self.model_id, "revision":0, "name":"Net",
            "formula":{"unit":"riyal","gross":"gross","returns":"returns"}
        }))
        .unwrap()
    }

    async fn metrics(&self) -> Vec<Metric> {
        let mut conn = self.state.pool.acquire().await.unwrap();
        catalog::metrics_in(&mut conn, self.model_id).await.unwrap()
    }

    // Stand in only for the live schema and aggregate. Exercise the real
    // SQLite revision, session receipt and publication transaction.
    async fn assessment(&self) -> Assessment {
        self.review_for(&self.draft()).await
    }

    async fn review_for(&self, draft: &MetricDraft) -> Assessment {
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
    async fn placed(&mut self) -> MetricDraft {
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

#[tokio::test]
async fn neither_a_partial_list_nor_an_equal_count_with_a_changed_branch_is_reviewed() {
    let mut w = World::new().await;
    let draft = w.placed().await;
    let mut check = w.review_for(&draft).await;
    let second = check.uses.pop().unwrap();
    assert!(check.issue(&w.state, &w.browser, &draft).await.is_err());
    let widget = second.widget_id;
    check.uses.push(second);
    let id = check.issue(&w.state, &w.browser, &draft).await.unwrap();
    let mut recalculated = w.review_for(&draft).await;
    recalculated.uses[1].after = Some("10599".into());
    recalculated.uses[1].delta = Some("-601".into());
    let copy = serde_json::from_value(serde_json::to_value(&draft).unwrap()).unwrap();
    let result = recalculated.publish(&w.state, &w.browser, &id, copy).await;
    assert_eq!(result.unwrap_err().code(), "conflict");
    sqlx::query("UPDATE metric_uses SET bindings_json = ? WHERE widget_id = ?")
        .bind(r#"{"branch_field":"city","branch_value":"Jeddah"}"#)
        .bind(widget)
        .execute(&w.state.pool)
        .await
        .unwrap();
    w.browser = w.browser.after_write(&w.state.pool).await.unwrap();
    let changed = w.review_for(&draft).await;
    assert_ne!(changed.snapshot, check.snapshot);
    assert!(
        changed
            .publish(&w.state, &w.browser, &id, draft)
            .await
            .is_err()
    );
    assert_eq!(w.metrics().await[0].revision, 1);
}

#[tokio::test]
async fn two_reviewed_boards_switch_together_and_a_competing_review_cannot_win() {
    let mut w = World::new().await;
    let draft = w.placed().await;
    let check = w.review_for(&draft).await;
    let a = check.issue(&w.state, &w.browser, &draft).await.unwrap();
    let b = check.issue(&w.state, &w.browser, &draft).await.unwrap();
    let copy = serde_json::from_value(serde_json::to_value(&draft).unwrap()).unwrap();
    let (first, second) = tokio::join!(
        check.publish(&w.state, &w.browser, &a, draft),
        check.publish(&w.state, &w.browser, &b, copy)
    );
    assert_ne!(first.is_ok(), second.is_ok());
    let (saved, _) = first.or(second).unwrap();
    assert_eq!(saved.revision, 2);
    assert_eq!(saved.formula.discounts.as_deref(), Some("discounts"));
    let mut conn = w.state.pool.acquire().await.unwrap();
    assert_eq!(check.uses.len(), 2);
    for item in check.uses {
        let link = catalog::metric_use_in(&mut conn, item.widget_id)
            .await
            .unwrap()
            .unwrap();
        assert_eq!(
            catalog::metric_in(&mut conn, link.metric_id).await.unwrap(),
            saved
        );
    }
}

#[tokio::test]
async fn a_trashed_board_cannot_silently_drop_out_of_the_review() {
    let mut w = World::new().await;
    let draft = w.placed().await;
    sqlx::query("UPDATE dashboards_all SET trashed_at = datetime('now') WHERE title = 'Branches'")
        .execute(&w.state.pool)
        .await
        .unwrap();
    let mut tx = w.state.pool.begin().await.unwrap();
    let result = Snapshot::read(&mut tx, &draft, dates::now(), w.state.config.utc_offset).await;
    assert!(matches!(result, Err(AppError::Conflict)));
}

#[tokio::test]
async fn reapproval_keeps_both_boards_without_running_the_withdrawn_formula() {
    let mut w = World::new().await;
    let mut draft = w.placed().await;
    let mut tx = w.state.pool.begin().await.unwrap();
    catalog::stop_metric_in(&mut tx, draft.id.unwrap(), draft.revision)
        .await
        .unwrap();
    let now = dates::now();
    let offset = w.state.config.utc_offset;
    assert!(Snapshot::read(&mut tx, &draft, now, offset).await.is_err());
    draft.revision += 1;
    let pending = Snapshot::read(&mut tx, &draft, now, offset).await.unwrap();
    assert!(pending.previous.is_none());
    assert_eq!(pending.placements.len(), 2);
    draft.formula.unit = "halala".into();
    assert!(Snapshot::read(&mut tx, &draft, now, offset).await.is_err());
}
