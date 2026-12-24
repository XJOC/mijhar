use axum::http::{Method, StatusCode};
use bi_store::builder::generate_sql;
use bi_store::models::{ChartType, Role};
use bi_store::repos::catalog::{self, Model, ModelQuestion};
use bi_store::repos::{edit_reviews, questions, trash};
use serde_json::{Value, json};
use sqlx::SqlitePool;

use super::tests::{jeddah, shipments};
use crate::state::AppState;
use crate::test_support::{self, call, fixtures, roles, signed_in};

const ROOT: &str = "/api/v1/catalog/questions";

struct Saved {
    model: Model,
    question: ModelQuestion,
    origin: i64,
}

impl Saved {
    fn list(&self) -> String {
        format!(
            "{ROOT}?model_id={}&folder_id={}",
            self.model.id, self.question.folder_id
        )
    }

    fn run(&self) -> String {
        format!("{ROOT}/{}/run", self.question.id)
    }

    fn new_question(&self) -> Value {
        json!({
            "model_id": self.model.id, "revision": self.model.revision,
            "folder_id": self.question.folder_id, "step": jeddah(), "name": "Another"
        })
    }

    async fn denied(&self, state: &AppState, cookie: &str) {
        for (method, uri, body) in [
            (Method::GET, self.list(), None),
            (Method::POST, ROOT.to_owned(), Some(self.new_question())),
            (Method::POST, self.run(), None),
            (Method::POST, format!("{ROOT}/999999/run"), None),
        ] {
            let sent = call(state, method, &uri, cookie, body).await.unwrap();
            assert_eq!(sent.status, StatusCode::NOT_FOUND, "{uri}");
            assert_eq!(sent.body, json!({"code": "not_found"}));
        }
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }
}

async fn saved(pool: &SqlitePool) -> Saved {
    let (draft, source) = shipments(pool).await;
    let origin = fixtures::folder(pool, "Origin", 0).await.id;
    let folder = fixtures::folder(pool, "Destination", 1).await.id;
    let input = questions::QuestionInput {
        folder_id: origin,
        project_id: draft.project_id,
        title: "Private source".into(),
        chart_type: ChartType::Table,
        sql_query: generate_sql(&source.def).unwrap(),
        builder: Some(source.def),
        rows_sql: None,
        visual_config: Default::default(),
        filters: vec![],
    };
    let original = questions::create(pool, &input).await.unwrap();
    let mut tx = edit_reviews::begin(pool).await.unwrap();
    let model =
        catalog::save_model_in(&mut tx, original.id, draft.project_id, 0, &draft.definition)
            .await
            .unwrap();
    let question = catalog::create_derived_in(
        &mut tx,
        model.id,
        model.revision,
        folder,
        "Jeddah",
        &jeddah(),
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
    Saved {
        model,
        question,
        origin,
    }
}

#[tokio::test]
async fn a_known_id_never_substitutes_for_either_build_grant_or_the_database() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let saved = saved(pool).await;
    let db = saved.model.project_id;
    for (name, origin, destination, databases) in [
        ("source", false, true, vec![db]),
        ("target", true, false, vec![db]),
        ("database", true, true, vec![]),
    ] {
        let folders = [
            (saved.origin, origin),
            (saved.question.folder_id, destination),
        ];
        let role = roles::role(pool, name, &folders, &databases).await;
        let (_, cookie) = roles::holder(pool, &format!("{name}@example.test"), role).await;
        saved.denied(&state, &cookie).await;
    }
    assert_eq!(
        catalog::derived_for_model(pool, saved.model.id)
            .await
            .unwrap(),
        [saved.question]
    );
}

#[tokio::test]
async fn restoring_a_role_does_not_revive_a_run_started_under_an_old_grant() {
    use axum::extract::{FromRequestParts, State};
    use bi_store::repos::roles::{RoleInput, get, update};

    use crate::auth::BrowserAccess;
    use crate::routes::input::PathParams;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let saved = saved(pool).await;
    let folders = [(saved.origin, true), (saved.question.folder_id, true)];
    let role = roles::role(pool, "Analyst", &folders, &[saved.model.project_id]).await;
    let (_, cookie) = roles::holder(pool, "analyst@example.test", role).await;
    let request = test_support::api_request(Method::POST, &saved.run(), Some(&cookie), None);
    let (mut parts, body) = request.into_parts();
    let access = BrowserAccess::from_request_parts(&mut parts, &state)
        .await
        .unwrap();

    let current = get(pool, role).await.unwrap();
    let mut input = RoleInput {
        name: current.name,
        grants: current.grants,
    };
    let databases = std::mem::take(&mut input.grants.databases);
    update(pool, role, &input).await.unwrap();
    saved.denied(&state, &cookie).await;
    input.grants.databases = databases;
    update(pool, role, &input).await.unwrap();

    let result = super::run(
        access,
        State(state.clone()),
        PathParams(saved.question.id),
        axum::http::Request::from_parts(parts, body),
    )
    .await;
    assert_eq!(result.unwrap_err().code(), "not_found");
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn revocation_hides_even_a_stopped_model_and_a_trashed_origin() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let saved = saved(pool).await;
    let folders = [(saved.origin, true), (saved.question.folder_id, true)];
    let role = roles::role(pool, "Builder", &folders, &[saved.model.project_id]).await;
    let (_, cookie) = roles::holder(pool, "builder@example.test", role).await;
    let mut tx = edit_reviews::begin(pool).await.unwrap();
    catalog::stop_model_in(&mut tx, saved.model.id, saved.model.revision)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    let sent = call(&state, Method::POST, &saved.run(), &cookie, None)
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CONFLICT);
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(saved.model.project_id)
        .execute(pool)
        .await
        .unwrap();
    saved.denied(&state, &cookie).await;

    trash::trash_question(pool, saved.model.question_id)
        .await
        .unwrap();
    let (_, admin) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    saved.denied(&state, &admin).await;
}

#[tokio::test]
async fn rejects_a_stale_save_and_any_attempt_to_override_a_saved_step() {
    let (_dir, state) = test_support::state().await.unwrap();
    let saved = saved(&state.pool).await;
    let (_, admin) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let mut body = saved.new_question();
    body["revision"] = json!(saved.model.revision + 1);
    let stale = call(&state, Method::POST, ROOT, &admin, Some(body))
        .await
        .unwrap();
    assert_eq!(stale.status, StatusCode::CONFLICT);
    let mut extra = saved.new_question();
    extra["step"]["sql"] = json!("SELECT 1");
    for (uri, body) in [
        (ROOT.to_owned(), Some(extra)),
        (saved.run(), Some(json!({"step": jeddah()}))),
        (saved.run(), Some(json!({"sql": "SELECT 1"}))),
        (format!("{}?folder_id={}", saved.run(), saved.origin), None),
    ] {
        let sent = call(&state, Method::POST, &uri, &admin, body)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({"code":"invalid_input"}));
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}
