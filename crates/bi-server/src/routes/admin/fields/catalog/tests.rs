use super::*;
use crate::test_support::{self, api_request, fixtures, signed_in};
use axum::{extract::FromRequestParts, http::Method};
use bi_engine::{explorer::selected::ChoiceColumn, limits::QueryLimiter};
use bi_store::models::Role;
use futures_util::FutureExt;
use std::{sync::Arc, time::Duration};

fn explicit(project: &mut Project) {
    project.env_url_key = None;
    project.db_host = Some("generated".into());
    project.db_port = Some(1);
    project.db_user = Some("reader".into());
}

#[tokio::test]
async fn only_environment_sources_issue_random_revision_bound_proofs() {
    let (_dir, state) = test_support::state_with_key(test_support::SECRET_KEY)
        .await
        .unwrap();
    let mut project = fixtures::project(&state.pool, "sample", true).await;
    let issue = |rev| proof(&state, &project, rev, |_| Some("generated".into()));
    let first = issue(1).unwrap().unwrap();
    assert!(Some(first) != issue(1).unwrap());
    let key = state.config.secret_key.as_ref().unwrap();
    let mut input = OriginInput {
        project_id: project.id,
        source_revision: 1,
        kind: &project.kind,
        db_name: &project.db_name,
        env_url_key: project.env_url_key.as_deref().unwrap(),
        value: "generated",
    };
    assert!(key.verify_origin(&input, &first));
    input.source_revision = 2;
    assert!(!key.verify_origin(&input, &first));
    assert!(issue(0).is_err());
    for value in [None, Some(" ".into()), Some("a".repeat(65537))] {
        assert!(proof(&state, &project, 1, |_| value).is_err());
    }
    project.db_port = Some(1);
    assert!(proof(&state, &project, 1, |_| panic!()).is_err());
    explicit(&mut project);
    assert!(origin(&state, &project, 1).unwrap().is_none());
    project.kind = "postgres".into();
    assert!(matches!(
        origin(&state, &project, 1),
        Err(AppError::Engine(EngineError::SourceKindUnsupported))
    ));
}

#[tokio::test]
async fn missing_key_prevents_environment_enrollment() {
    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "sample", true).await;
    assert!(matches!(
        proof(&state, &project, 1, |_| Some("generated".into())),
        Err(AppError::SecretKeyMissing)
    ));
}

#[tokio::test]
async fn catalog_binds_exact_identifiers_types_order_and_target() {
    let (_dir, state) = test_support::state().await.unwrap();
    let mut project = fixtures::project(&state.pool, "sample", true).await;
    explicit(&mut project);
    let choices = |table: &str, name: &str, ty: &str| {
        vec![ChoiceTable {
            name: table.into(),
            columns: vec![
                ChoiceColumn {
                    name: "id".into(),
                    column_type: "int".into(),
                },
                ChoiceColumn {
                    name: name.into(),
                    column_type: ty.into(),
                },
            ],
        }]
    };
    let make = |p: &Project, rev, table: &str, name: &str, ty: &str| {
        catalog(p, rev, choices(table, name, ty))
    };
    let baseline = |p: &Project| make(p, 1, "ab", "c", "bigint unsigned");
    let result = baseline(&project);
    assert_eq!(result.tables[0].columns[1].column_type, "bigint unsigned");
    let stamp = result.fingerprint;
    let mut reversed = choices("ab", "c", "bigint unsigned");
    reversed[0].columns.reverse();
    assert!(stamp != catalog(&project, 1, reversed).fingerprint);
    assert!(stamp == baseline(&project).fingerprint);
    assert!(stamp != make(&project, 1, "a", "bc", "bigint unsigned").fingerprint);
    assert!(stamp != make(&project, 1, "ab", "c", "bigint").fingerprint);
    assert!(stamp != make(&project, 2, "ab", "c", "bigint unsigned").fingerprint);
    project.db_port = Some(2);
    assert!(stamp != baseline(&project).fingerprint);
}

async fn setup(state: &AppState) -> (BrowserAccess, Snapshot) {
    let mut project = fixtures::project(&state.pool, "sample", true).await;
    explicit(&mut project);
    let (_, cookie) = signed_in(&state.pool, "admin@example.com", Role::Admin, 3600)
        .await
        .unwrap();
    let request = api_request(Method::GET, "/", Some(&cookie), None);
    let access = BrowserAccess::from_request_parts(&mut request.into_parts().0, state)
        .await
        .unwrap();
    let (revision, write_revision) =
        sqlx::query_as("SELECT revision,write_revision FROM field_state WHERE id=1")
            .fetch_one(&state.pool)
            .await
            .unwrap();
    let before = Snapshot {
        project,
        revision,
        write_revision,
        source_revision: 0,
        state: super::super::model::State::Legacy,
        roles: vec![],
    };
    (access, before)
}

#[tokio::test]
async fn stale_write_or_unsupported_source_never_waits_for_a_permit() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.limiter = Arc::new(QueryLimiter::new(1));
    let (access, mut before) = setup(&state).await;
    let _held = state.limiter.acquire().await.unwrap();
    tokio::time::timeout(Duration::from_secs(5), async {
        for kind in ["sqlite", "postgres", "unknown"] {
            before.project.kind = kind.into();
            assert!(matches!(
                fresh(&state, &access, &before).await,
                Err(AppError::Engine(EngineError::SourceKindUnsupported))
            ));
        }
        before.project.kind = "mysql".into();
        before.project.is_active = false;
        assert!(matches!(
            fresh(&state, &access, &before).await,
            Err(AppError::ProjectInactive)
        ));
        before.project.is_active = true;
        sqlx::query("UPDATE field_state SET lock_revision=lock_revision+1 WHERE id=1")
            .execute(&state.pool)
            .await
            .unwrap();
        assert!(matches!(
            fresh(&state, &access, &before).await,
            Err(AppError::Conflict)
        ));
    })
    .await
    .unwrap();
}

#[tokio::test]
async fn revision_change_while_queued_blocks_discovery() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.limiter = Arc::new(QueryLimiter::new(1));
    let (access, before) = setup(&state).await;
    let mut slot = state.limiter.acquire().await.unwrap();
    let pending = fresh(&state, &access, &before);
    tokio::pin!(pending);
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            tokio::select! {
                biased;
                _ = &mut pending => panic!("skipped queue"),
                _ = tokio::task::yield_now()=>{}
            }
            drop(slot);
            match tokio::task::unconstrained(state.limiter.acquire()).now_or_never() {
                Some(next) => slot = next.unwrap(),
                None => break,
            }
        }
    })
    .await
    .unwrap();
    sqlx::query("UPDATE field_state SET revision=revision+1 WHERE id=1")
        .execute(&state.pool)
        .await
        .unwrap();
    assert!(matches!(pending.await, Err(AppError::Forbidden)));
    let _held = state.limiter.acquire().await.unwrap();
    assert!(matches!(
        tokio::time::timeout(Duration::from_secs(5), fresh(&state, &access, &before))
            .await
            .unwrap(),
        Err(AppError::Forbidden)
    ));
}

#[tokio::test]
async fn only_confirmation_reports_stale_access_as_conflict_before_waiting() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.limiter = Arc::new(QueryLimiter::new(1));
    let (access, before) = setup(&state).await;
    let _held = state.limiter.acquire().await.unwrap();
    sqlx::query("UPDATE field_state SET revision=revision+1 WHERE id=1")
        .execute(&state.pool)
        .await
        .unwrap();
    tokio::time::timeout(Duration::from_secs(5), async {
        assert!(matches!(
            for_commit(&state, &access, &before).await,
            Err(AppError::Conflict)
        ));
        assert!(matches!(
            fresh(&state, &access, &before).await,
            Err(AppError::Forbidden)
        ));
    })
    .await
    .unwrap();
}
