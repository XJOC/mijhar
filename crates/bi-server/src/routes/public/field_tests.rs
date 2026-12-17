use std::time::Duration;

use axum::extract::State;
use axum::http::StatusCode;
use bi_engine::limits::Output;
use bi_store::repos::public_links;
use futures_util::StreamExt;
use serde_json::json;

use super::tests::{board, cached, make_link, open, run};
use crate::query::cache::Owner;
use crate::query::filters::FilterValues;
use crate::routes::input::PathParams;
use crate::test_support::{self, fixtures};

#[tokio::test]
async fn an_unrelated_lock_preserves_the_link_and_cache_until_revocation() {
    use bi_store::models::Role;
    use bi_store::repos::trash;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin, _) = test_support::signed_in(pool, "locks@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (project_id, dashboard_id, widget_id) = board(&state).await;
    let folder = fixtures::folder(pool, "Other", 1).await;
    let other = fixtures::dashboard(pool, folder.id, "Independent").await;
    let (id, token) = make_link(&state, dashboard_id, json!({})).await;
    let owner = Owner {
        project_id,
        dashboard_id,
        widget_id,
    };
    let (revision, key) = cached(owner, FilterValues::new(), &state).await;
    let before = trash::access_revision(pool).await.unwrap();
    test_support::locks::public_link(pool, other.id, admin.id).await;
    assert!(trash::access_revision(pool).await.unwrap() > before);
    assert_eq!(
        crate::query::cache::generation(pool).await.unwrap(),
        revision
    );
    assert_eq!(open(&state, &token).await.status, StatusCode::OK);
    let hit = run(&state, &token, widget_id).await;
    assert_eq!(hit.status, StatusCode::OK);
    assert_eq!(hit.body["rows"], json!([[7]]));

    public_links::delete(pool, id).await.unwrap();
    assert_eq!(
        crate::query::cache::generation(pool).await.unwrap(),
        revision
    );
    assert!(state.cache.get_at(revision, widget_id, &key).is_some());
    assert_eq!(open(&state, &token).await.status, StatusCode::NOT_FOUND);
    let denied = run(&state, &token, widget_id).await;
    assert_eq!(denied.status, StatusCode::NOT_FOUND);
    assert_eq!(denied.body, json!({"code":"public_link_not_found"}));
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn a_cached_result_stops_with_the_link() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (project, dashboard, widget) = board(&state).await;
    let (id, token) = make_link(&state, dashboard, json!({ "city": ["Riyadh"] })).await;
    let owner = Owner {
        widget_id: widget,
        dashboard_id: dashboard,
        project_id: project,
    };
    let key: FilterValues = [("city".to_owned(), vec!["Riyadh".to_owned()])].into();
    cached(owner, key, &state).await;

    let sent = run(&state, &token, widget).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([[7]]));

    public_links::delete(&state.pool, id).await.unwrap();
    let sent = run(&state, &token, widget).await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({ "code": "public_link_not_found" }));
    assert_eq!(open(&state, &token).await.status, StatusCode::NOT_FOUND);
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

/// Visitors wait for the public turn one by one; the one who gets it after
/// another visitor ran the same card answers from the cache and does not
/// query the database again.
#[tokio::test]
async fn a_visitor_who_waited_for_the_turn_is_served_from_what_the_one_before_left() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (project, dashboard, widget) = board(&state).await;
    let (_id, token) = make_link(&state, dashboard, json!({ "city": ["Riyadh"] })).await;
    let turn = state.public_turn.take().await.unwrap();

    let waiting = {
        let (state, token) = (state.clone(), token.clone());
        tokio::spawn(async move { run(&state, &token, widget).await })
    };
    tokio::time::sleep(Duration::from_millis(100)).await;
    let owner = Owner {
        widget_id: widget,
        dashboard_id: dashboard,
        project_id: project,
    };
    cached(
        owner,
        [("city".to_owned(), vec!["Riyadh".to_owned()])].into(),
        &state,
    )
    .await;
    drop(turn);

    let sent = waiting.await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([[7]]));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn protection_while_waiting_for_a_shared_slot_stops_the_engine() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.slots = crate::query::slot::Slots::new(1);
    let (project, dashboard, widget) = board(&state).await;
    let (_, token) = make_link(&state, dashboard, json!({})).await;
    let slot = state.slots.take().await.unwrap();
    let waiting = run(&state, &token, widget);
    tokio::pin!(waiting);
    assert!(
        tokio::time::timeout(Duration::from_millis(100), &mut waiting)
            .await
            .is_err()
    );
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(project)
        .execute(&state.pool)
        .await
        .unwrap();
    drop(slot);
    let sent = waiting.await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({"code":"public_link_not_found"}));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn protecting_another_card_blocks_waiting_and_cached_runs_and_the_page() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let source = fixtures::project(pool, "alpha", true).await;
    let other = fixtures::project(pool, "beta", true).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    let dashboard = fixtures::dashboard(pool, folder.id, "D").await;
    let card = fixtures::sql_widget(pool, dashboard.id, source.id, "SELECT 1").await;
    fixtures::widget(pool, dashboard.id, other.id, "Other", 1).await;
    let (_, token) = make_link(&state, dashboard.id, json!({})).await;
    let turn = state.public_turn.take().await.unwrap();
    let waiting = run(&state, &token, card.id);
    tokio::pin!(waiting);
    assert!(
        tokio::time::timeout(Duration::from_millis(100), &mut waiting)
            .await
            .is_err()
    );
    let owner = Owner {
        widget_id: card.id,
        dashboard_id: dashboard.id,
        project_id: source.id,
    };
    cached(owner, FilterValues::default(), &state).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other.id)
        .execute(pool)
        .await
        .unwrap();
    drop(turn);

    for sent in [
        waiting.await,
        run(&state, &token, card.id).await,
        open(&state, &token).await,
    ] {
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
        assert_eq!(sent.body, json!({"code":"public_link_not_found"}));
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn a_changed_query_cannot_run_after_waiting_even_without_field_sources() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, dashboard, widget) = board(&state).await;
    let (_, token) = make_link(&state, dashboard, json!({})).await;
    let turn = state.public_turn.take().await.unwrap();
    let waiting = run(&state, &token, widget);
    tokio::pin!(waiting);
    assert!(
        tokio::time::timeout(Duration::from_millis(100), &mut waiting)
            .await
            .is_err()
    );
    sqlx::query("UPDATE questions_all SET sql_query = 'SELECT 2' WHERE id = (SELECT question_id FROM widgets WHERE id = ?)")
        .bind(widget).execute(&state.pool).await.unwrap();
    drop(turn);
    let sent = waiting.await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({"code":"public_link_not_found"}));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn cached_stream_stops_on_revocation_or_revision_change() {
    for revoke in [true, false] {
        let (_dir, state) = test_support::state().await.unwrap();
        let (project_id, dashboard_id, widget_id) = board(&state).await;
        let (id, token) = make_link(&state, dashboard_id, json!({})).await;
        let owner = Owner {
            project_id,
            dashboard_id,
            widget_id,
        };
        let output = Output {
            chunks: vec![b"[1,".to_vec(), b"2]".to_vec()],
            rows: 2,
            truncated: false,
        };
        test_support::warm_widget(&state, owner, FilterValues::default(), output).await;
        let response = super::run::run(State(state.clone()), PathParams((token, widget_id)))
            .await
            .unwrap();
        let mut data = response.into_body().into_data_stream();
        assert_eq!(&data.next().await.unwrap().unwrap()[..], b"[1,");
        if revoke {
            public_links::delete(&state.pool, id).await.unwrap();
        } else {
            sqlx::query("UPDATE field_state SET revision = revision + 1 WHERE id = 1")
                .execute(&state.pool)
                .await
                .unwrap();
        }
        assert!(data.next().await.unwrap().is_err());
        assert!(data.next().await.is_none());
    }
}

#[tokio::test]
async fn moving_the_card_then_protecting_its_old_source_keeps_only_new_requests_valid() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (old, dashboard, widget) = board(&state).await;
    let new = fixtures::project(&state.pool, "beta", true).await;
    let (_, token) = make_link(&state, dashboard, json!({})).await;
    let turn = state.public_turn.take().await.unwrap();
    let waiting = run(&state, &token, widget);
    tokio::pin!(waiting);
    assert!(
        tokio::time::timeout(Duration::from_millis(100), &mut waiting)
            .await
            .is_err()
    );
    sqlx::query("UPDATE questions_all SET project_id = ? WHERE id = (SELECT question_id FROM widgets WHERE id = ?)")
        .bind(new.id).bind(widget).execute(&state.pool).await.unwrap();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(old)
        .execute(&state.pool)
        .await
        .unwrap();
    drop(turn);
    let sent = waiting.await;
    assert_eq!(sent.status, StatusCode::NOT_FOUND);
    assert_eq!(sent.body, json!({"code":"public_link_not_found"}));
    assert_eq!(open(&state, &token).await.status, StatusCode::OK);
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn visitor_uses_the_user_key_only_at_the_current_revision() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (project_id, dashboard_id, widget_id) = board(&state).await;
    let other = fixtures::project(&state.pool, "other", true).await;
    let (_, token) = make_link(&state, dashboard_id, json!({"city": ["Riyadh"]})).await;
    let owner = Owner {
        project_id,
        dashboard_id,
        widget_id,
    };
    let values: FilterValues = [("city".to_owned(), vec!["Riyadh".to_owned()])].into();
    let (old, key) = cached(owner, values.clone(), &state).await;
    assert!(state.cache.get_at(old, widget_id, &key).is_some());

    // An unrelated source changes the revision but leaves the link open.
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other.id)
        .execute(&state.pool)
        .await
        .unwrap();
    let output = Output {
        chunks: vec![br#"{"columns":["n"],"rows":[[8]],"truncated":false}"#.to_vec()],
        rows: 1,
        truncated: false,
    };
    let visitor = crate::routes::widgets::Target::open_public(&state, dashboard_id, widget_id)
        .await
        .unwrap();
    let visitor_key = visitor.resolve(&state, &values).unwrap();
    let revision = crate::query::cache::generation(&state.pool).await.unwrap();
    assert!(
        state
            .cache
            .get_at(revision, widget_id, &visitor_key)
            .is_none()
    );
    let (current, user_key) = test_support::warm_widget(&state, owner, values, output).await;
    assert_eq!(revision, current);
    assert_eq!(visitor_key, user_key);
    assert_ne!(old, current);
    assert_eq!(key, user_key);
    let sent = run(&state, &token, widget_id).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([[8]]));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

mod removal;
