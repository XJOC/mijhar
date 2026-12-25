use axum::http::Method;
use bi_store::models::Role;
use bi_store::repos::widgets;
use serde_json::json;

use super::*;
use crate::test_support::{self, fixtures, locks as pins, roles, signed_in};

pub(super) struct Sales {
    pub(super) board: Dashboard,
    origin: i64,
    pub(super) published: Publication,
    pub(super) source: source::Source,
    draft: NewPlacement,
}

impl Sales {
    pub(super) async fn new(pool: &SqlitePool) -> Self {
        let origin = fixtures::folder(pool, "Origin", 0).await.id;
        let folder = fixtures::folder(pool, "Boards", 1).await;
        let board = fixtures::dashboard(pool, folder.id, "Daily").await;
        let (published, source) = publish(pool, origin).await;
        let draft = serde_json::from_value(json!({
            "metric_id": published.metric.id, "revision": published.metric.revision,
            "dashboard_id": board.id, "title": "Net sales",
            "bindings": {"branch_field":"branch","branch_value":"Riyadh"}
        }))
        .unwrap();
        Self {
            board,
            origin,
            published,
            source,
            draft,
        }
    }

    pub(super) async fn save(
        &self,
        pool: &SqlitePool,
        browser: &BrowserAccess,
        builder: &BuildUser,
    ) -> Result<(Placed, i64), AppError> {
        save(
            pool,
            browser,
            builder,
            &self.board,
            &self.draft,
            &self.published,
            &self.source,
        )
        .await
    }
}

fn model_definition() -> catalog::ModelDefinition {
    use catalog::{Meaning, ModelField};

    let fields = [
        ("gross", "decimal", Meaning::Money),
        ("refund", "decimal", Meaning::Money),
        ("branch", "varchar", Meaning::Dimension),
    ]
    .into_iter()
    .map(|(key, kind, meaning)| ModelField {
        key: key.into(),
        column: key.into(),
        label: key.into(),
        data_type: kind.into(),
        description: String::new(),
        meaning,
        unit: (meaning == Meaning::Money).then(|| "riyal".into()),
        stamp: "a".repeat(64),
    })
    .collect();
    catalog::ModelDefinition {
        name: "Sales".into(),
        description: String::new(),
        grain: "One receipt".into(),
        row_stamp: "b".repeat(64),
        fields,
    }
}

async fn publish(pool: &SqlitePool, folder_id: i64) -> (Publication, source::Source) {
    use bi_store::repos::questions;

    let project = fixtures::project(pool, "sales", true).await;
    let def = serde_json::from_value(json!({
        "version":1, "table":"receipts", "joins":[], "computed":[], "conditions":[],
        "columns":[], "measures":[], "breakdowns":[], "sort":[], "limit":null
    }))
    .unwrap();
    let question = questions::QuestionInput {
        folder_id,
        project_id: project.id,
        title: "Receipts".into(),
        chart_type: ChartType::Table,
        sql_query: bi_store::builder::generate_sql(&def).unwrap(),
        builder: Some(def.clone()),
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: vec![],
    };
    let id = questions::create(pool, &question).await.unwrap().id;
    let definition = model_definition();
    let mut tx = edit_reviews::begin(pool).await.unwrap();
    let model = catalog::save_model_in(&mut tx, id, project.id, 0, &definition)
        .await
        .unwrap();
    let draft = Metric {
        id: 0,
        model_id: model.id,
        revision: 0,
        name: "Net sales".into(),
        formula: catalog::MetricFormula {
            unit: "riyal".into(),
            gross: "gross".into(),
            returns: "refund".into(),
            discounts: None,
        },
    };
    let metric = catalog::save_metric_in(&mut tx, &draft, model.revision)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    let columns = definition
        .fields
        .into_iter()
        .map(|field| source::Output {
            name: field.column,
            data_type: field.data_type,
            stamp: field.stamp,
        })
        .collect();
    let source = source::Source {
        project,
        def,
        row_stamp: definition.row_stamp,
        columns,
    };
    (Publication { model, metric }, source)
}

async fn browser(state: &AppState, cookie: &str) -> BrowserAccess {
    use axum::extract::FromRequestParts;

    let req = test_support::api_request(Method::POST, "/api/v1/catalog/place", Some(cookie), None);
    BrowserAccess::from_request_parts(&mut req.into_parts().0, state)
        .await
        .unwrap()
}

pub(super) async fn author(state: &AppState, sales: &Sales) -> (BrowserAccess, BuildUser) {
    use bi_store::repos::roles::{RoleDatabase, RoleFolder, RoleGrants, RoleInput, create};

    let input = RoleInput {
        name: "Analysts".into(),
        grants: RoleGrants {
            folders: [sales.origin, sales.board.folder_id]
                .map(|folder_id| RoleFolder {
                    folder_id,
                    can_build: true,
                })
                .into(),
            databases: vec![RoleDatabase {
                project_id: sales.source.project.id,
                builder_only: true,
            }],
        },
    };
    let role = create(&state.pool, &input).await.unwrap();
    let (user, cookie) = roles::holder(&state.pool, "author@example.test", role.id).await;
    let builder = BuildUser::load(&mut state.pool.acquire().await.unwrap(), user)
        .await
        .unwrap();
    assert!(!builder.writes_sql(sales.source.project.id));
    (browser(state, &cookie).await, builder)
}

#[tokio::test]
async fn a_builder_saves_only_a_reference_and_withdrawal_cannot_reactivate_sql() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let sales = Sales::new(pool).await;
    let (access, user) = author(&state, &sales).await;
    let board = sales.board.id;
    fixtures::widget(pool, board, sales.source.project.id, "Existing", 7).await;
    let (placed, revision) = sales.save(pool, &access, &user).await.unwrap();
    assert_eq!(revision, trash::access_revision(pool).await.unwrap());
    let card = widgets::get_with_builder(pool, placed.widget_id)
        .await
        .unwrap()
        .widget;
    assert!(is_metric(pool, &card).await.unwrap());
    assert_eq!(card.position, 8);
    assert!(card.question.is_none() && card.builder.is_none() && card.rows_sql.is_none());
    assert!(card.sql_query.is_empty());
    assert_eq!(card.visual_config, visual("riyal").unwrap());

    let mut tx = edit_reviews::begin(pool).await.unwrap();
    let usage = catalog::metric_use_in(&mut tx, card.id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(usage.bindings, sales.draft.bindings);
    assert_eq!(usage.metric_id, sales.published.metric.id);
    let model = &sales.published.model;
    catalog::stop_model_in(&mut tx, model.id, model.revision)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    assert!(is_metric(pool, &card).await.unwrap());
    let access = access.after_write(pool).await.unwrap();
    let denied = run(&state, &access, &card, &Default::default()).await;
    assert!(matches!(denied, Err(AppError::Conflict)));
    let mut changed = card;
    changed.sql_query = "SELECT 1".into();
    assert!(is_metric(pool, &changed).await.is_err());
    changed.sql_query.clear();
    changed.rows_sql = Some("SELECT 1".into());
    assert!(is_metric(pool, &changed).await.is_err());
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn no_partial_card_after_a_stale_source_bad_tab_or_concurrent_schedule() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let mut sales = Sales::new(pool).await;
    let (admin, _) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (access, user) = author(&state, &sales).await;
    sales.draft.revision += 1;
    let stale = sales.save(pool, &access, &user).await;
    assert!(matches!(stale, Err(AppError::Conflict)));
    sales.draft.revision -= 1;
    sales.draft.tab_id = Some(777);
    let wrong_tab = sales.save(pool, &access, &user).await;
    assert!(matches!(wrong_tab, Err(AppError::InvalidInput)));
    sales.draft.tab_id = None;
    sales.source.row_stamp = "c".repeat(64);
    let changed = sales.save(pool, &access, &user).await;
    assert!(matches!(changed, Err(AppError::Conflict)));
    sales.source.row_stamp = sales.published.model.definition.row_stamp.clone();
    pins::schedule_on(pool, sales.board.id, admin.id).await;
    assert!(sales.save(pool, &access, &user).await.is_err());
    assert!(
        widgets::list(pool, sales.board.id)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn a_builder_cannot_use_a_known_metric_without_the_origin_and_database_grants() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let sales = Sales::new(pool).await;
    let destination = (sales.board.folder_id, true);
    let origin = (sales.origin, true);
    let project = sales.source.project.id;
    let body = json!({
        "metric_id": sales.published.metric.id, "revision": sales.published.metric.revision,
        "dashboard_id": sales.board.id, "title": "Net sales", "bindings": {}
    });
    for (name, folders, databases) in [
        ("NoOrigin", vec![destination], vec![project]),
        ("NoDatabase", vec![destination, origin], vec![]),
    ] {
        let role = roles::role(pool, name, &folders, &databases).await;
        let (_, cookie) = roles::holder(pool, &format!("{name}@example.test"), role).await;
        let sent = test_support::call(
            &state,
            Method::POST,
            "/api/v1/catalog/place",
            &cookie,
            Some(body.clone()),
        )
        .await
        .unwrap();
        assert_eq!(sent.body, json!({"code":"not_found"}));
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
    assert!(
        widgets::list(pool, sales.board.id)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn revoking_access_before_commit_discards_the_placement() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let sales = Sales::new(pool).await;
    let (access, user) = author(&state, &sales).await;
    let reader = roles::role(pool, "Reader", &[(sales.board.folder_id, false)], &[]).await;
    bi_store::repos::users::update(pool, user.user.id, reader, true)
        .await
        .unwrap();
    assert!(sales.save(pool, &access, &user).await.is_err());
    assert!(
        widgets::list(pool, sales.board.id)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn the_run_helper_rejects_a_reader_of_the_source_without_the_destination() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let sales = Sales::new(pool).await;
    let (access, user) = author(&state, &sales).await;
    let (placed, _) = sales.save(pool, &access, &user).await.unwrap();
    let card = widgets::get(pool, placed.widget_id).await.unwrap().widget;
    let role = roles::role(
        pool,
        "Origin reader",
        &[(sales.origin, false)],
        &[sales.source.project.id],
    )
    .await;
    let (_, cookie) = roles::holder(pool, "reader@example.test", role).await;
    let reader = browser(&state, &cookie).await;
    let denied = run(&state, &reader, &card, &Default::default()).await;
    assert!(matches!(denied, Err(AppError::Forbidden)));
    assert!(fixtures::query_logs(pool).await.is_empty());
}
