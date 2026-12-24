//! Exercise the catalog router on the generated orders of the database test suite.

use axum::body::to_bytes;
use axum::http::{Method, StatusCode, header};
use bi_store::builder::{BuilderDef, generate_sql};
use bi_store::models::{ChartType, Role};
use bi_store::repos::catalog::{self, Model, ModelQuestion};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::roles::{self, RoleDatabase, RoleFolder, RoleGrants, RoleInput};
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::state::AppState;
use crate::test_support::{self, api_request, call, fixtures, signed_in};

const ROOT: &str = "/api/v1/catalog/questions";

fn orders(project_id: i64, folder_id: i64, revised: bool) -> QuestionInput {
    let customer = json!({"table": "orders", "name": "customer_id"});
    let measure = if revised {
        json!({
            "fn":"distinct", "column":{"table":"orders", "name":"note"}, "as":"verified"
        })
    } else {
        json!({"fn": "count", "as": "volume"})
    };
    let builder: BuilderDef = serde_json::from_value(json!({
        "version": 1, "table": "orders", "joins": [], "computed": [], "conditions": [],
        "measures": [measure], "breakdowns": [{"column": customer, "as": "customer"}],
        "columns": [], "sort": [], "limit": null
    }))
    .unwrap();
    QuestionInput {
        folder_id,
        project_id,
        title: "Orders per customer".into(),
        chart_type: ChartType::Table,
        sql_query: generate_sql(&builder).unwrap(),
        builder: Some(builder),
        rows_sql: None,
        visual_config: Default::default(),
        filters: vec![],
    }
}

async fn approve(state: &AppState, admin: &str, question: i64) -> Model {
    let pool = &state.pool;
    let original = questions::get(pool, question).await.unwrap();
    let prior = catalog::model_for_question(pool, question).await.unwrap();
    let mut draft = json!({
        "name":"Orders", "grain":"One row per customer", "description":"Customer totals",
        "question_id":question, "folder_id":original.folder_id,
        "project_id":original.project_id, "revision":0,
        "fields":[
            {"column":"customer", "label":"Customer", "description":"Account",
             "meaning":"identifier"},
            {"column":"volume", "label":"Volume", "description":"Order count",
             "meaning":"quantity", "unit":"orders"}
        ]
    });
    if let Some(model) = prior {
        draft["revision"] = json!(model.revision);
        for (index, field) in model.definition.fields.iter().enumerate() {
            draft["fields"][index]["key"] = json!(field.key);
        }
        draft["fields"][1]["column"] = json!("verified");
    }
    let uri = "/api/v1/catalog/models/preview";
    let review = call(state, Method::POST, uri, admin, Some(draft.clone()))
        .await
        .unwrap();
    assert_eq!(review.status, StatusCode::OK, "{review:?}");
    let body = json!({"draft": draft, "review_id":review.body["review_id"]});
    let uri = "/api/v1/catalog/models/apply";
    let saved = call(state, Method::POST, uri, admin, Some(body))
        .await
        .unwrap();
    assert_eq!(saved.status, StatusCode::OK, "{saved:?}");
    serde_json::from_value(saved.body).unwrap()
}

async fn save(
    state: &AppState,
    cookie: &str,
    model: &Model,
    folder: i64,
    name: &str,
    step: Value,
) -> ModelQuestion {
    let body = json!({
        "model_id":model.id, "revision":model.revision, "folder_id":folder,
        "name":name, "step":step
    });
    let sent = call(state, Method::POST, ROOT, cookie, Some(body))
        .await
        .unwrap();
    assert!(sent.status.is_success(), "{sent:?}");
    let question: ModelQuestion = serde_json::from_value(sent.body).unwrap();
    assert_eq!(serde_json::to_value(&question.step).unwrap(), step);
    question
}

async fn answer(state: &AppState, cookie: &str, id: i64, expected: Option<i64>) {
    let uri = format!("{ROOT}/{id}/run");
    let sent = call(state, Method::POST, &uri, cookie, None).await.unwrap();
    let Some(expected) = expected else {
        assert_eq!(sent.status, StatusCode::CONFLICT);
        assert_eq!(sent.body, json!({"code":"conflict"}));
        return;
    };
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    assert_eq!(sent.body["columns"], json!(["value"]));
    assert_eq!(sent.body["truncated"], false);
    let value = &sent.body["rows"][0][0];
    let number = value.as_i64().or_else(|| value.as_str()?.parse().ok());
    assert_eq!(number, Some(expected), "{value}");
}

fn builder(project_id: i64, folders: &[i64]) -> RoleInput {
    RoleInput {
        name: "Builders".into(),
        grants: RoleGrants {
            folders: folders
                .iter()
                .map(|&folder_id| RoleFolder {
                    folder_id,
                    can_build: true,
                })
                .collect(),
            databases: vec![RoleDatabase {
                project_id,
                builder_only: true,
            }],
        },
    }
}

#[tokio::test]
async fn saved_steps_follow_approved_keys_but_never_follow_a_revoked_grant() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let project = fixtures::live_project(pool, 100).await.id;
    let source = fixtures::folder(pool, "Origin", 0).await.id;
    let folder = fixtures::folder(pool, "Derived", 1).await.id;
    let (_, admin) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let role = roles::create(pool, &builder(project, &[source, folder]))
        .await
        .unwrap();
    let (user, cookie) = test_support::roles::holder(pool, "author@example.test", role.id).await;
    let original = questions::create(pool, &orders(project, source, false))
        .await
        .unwrap();
    let model = approve(&state, &admin, original.id).await;
    let fields = &model.definition.fields;
    let count = json!({
        "operation":"count", "filter_field":fields[0].key, "filter_value":"1"
    });
    let sum = json!({"operation":"sum", "field":fields[1].key});
    let a = save(&state, &cookie, &model, folder, "Orders", sum).await;
    let b = save(&state, &cookie, &model, folder, "One customer", count).await;
    save(
        &state,
        &admin,
        &model,
        source,
        "Other",
        json!({"operation":"count"}),
    )
    .await;
    let uri = format!("{ROOT}?model_id={}&folder_id={folder}", model.id);
    let list = call(&state, Method::GET, &uri, &cookie, None)
        .await
        .unwrap();
    assert_eq!(list.body, json!([a, b]));
    answer(&state, &cookie, a.id, Some(100)).await;
    answer(&state, &cookie, b.id, Some(1)).await;
    let logs = fixtures::query_logs(pool).await;
    let run = logs.last().unwrap();
    assert_eq!(run.source, "question");
    assert_eq!(run.user_id, Some(user.id));
    assert_eq!(run.project_id, project);
    assert_eq!(run.widget_id, None);

    questions::update(pool, original.id, &orders(project, source, true))
        .await
        .unwrap();
    answer(&state, &cookie, a.id, None).await;
    answer(&state, &cookie, b.id, Some(1)).await;
    let approved = approve(&state, &admin, original.id).await;
    assert_eq!(approved.definition.fields[1].key, fields[1].key);
    // The 100 generated orders include five repeat notes within a customer.
    answer(&state, &cookie, a.id, Some(95)).await;
    answer(&state, &cookie, b.id, Some(1)).await;

    revoke_before_delivery(&state, &cookie, a.id, role.id, project, source).await;
}

async fn revoke_before_delivery(
    state: &AppState,
    cookie: &str,
    id: i64,
    role: i64,
    project: i64,
    source: i64,
) {
    let uri = format!("{ROOT}/{id}/run");
    let pending = async || {
        let request = api_request(Method::POST, &uri, Some(cookie), None);
        let response = crate::routes::router(state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers()[header::CACHE_CONTROL],
            "private, no-store"
        );
        response.into_body()
    };
    let before_lock = pending().await;
    sqlx::query("UPDATE field_state SET lock_revision = lock_revision + 1 WHERE id = 1")
        .execute(&state.pool)
        .await
        .unwrap();
    assert!(to_bytes(before_lock, 1024).await.is_err());

    let before_revocation = pending().await;
    roles::update(&state.pool, role, &builder(project, &[source]))
        .await
        .unwrap();
    assert!(to_bytes(before_revocation, 1024).await.is_err());
    let revoked = call(state, Method::POST, &uri, cookie, None).await.unwrap();
    assert_eq!(revoked.status, StatusCode::NOT_FOUND);
    assert_eq!(revoked.body, json!({"code":"not_found"}));
}
