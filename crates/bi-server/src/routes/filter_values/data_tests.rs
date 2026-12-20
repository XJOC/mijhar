//! Signed data requests must prove the selected keys even on a widget hit.

use axum::extract::FromRequestParts;
use axum::http::{Method, StatusCode};
use bi_engine::limits::Output;
use bi_store::models::{Role, User};
use bi_store::repos::{dashboards, widgets};
use serde_json::{Value, json};

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::cache::{self, LinkedValues};
use crate::query::filters::FilterValues;
use crate::query::slot::Slots;
use crate::routes::widgets::Target;
use crate::state::AppState;
use crate::test_support::{self, api_request, call, fixtures, signed_in};

async fn board(state: &AppState, user: &User) -> (Target, i64) {
    let pool = &state.pool;
    let lists = fixtures::project(pool, "branches", true).await;
    let sales = fixtures::project(pool, "sales", true).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    let filter = |name: &str| {
        let sql = format!(
            "SELECT DISTINCT {name}_id FROM branches WHERE {name}_id IS NOT NULL ORDER BY {name}_id"
        );
        let mut filter = fixtures::values_filter(name, lists.id, &sql);
        filter.multiple = false;
        filter
    };
    let mut city = filter("city");
    city.depends_on = Some("region".into());
    let filters = vec![filter("region"), city];
    let board = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    let card = fixtures::rows_widget(pool, board.id, sales.id, "SELECT 1", "SELECT 1 AS n").await;
    let target = Target::open(state, user, card.id).await.unwrap();
    (target, lists.id)
}

fn output(column: &str, value: &str) -> Output {
    let data = json!({"columns":[column],"rows":[[value]],"truncated":false});
    Output {
        chunks: vec![serde_json::to_vec(&data).unwrap()],
        rows: 1,
        truncated: false,
    }
}

async fn west(state: &AppState, user: &User, target: &Target) {
    let list = super::Target::open(state, user, target.widget.dashboard_id, "region")
        .await
        .unwrap();
    let key = LinkedValues {
        owner: list.owner(),
        user_id: user.id,
        revision: list.revision,
        definition: list.definition,
        filter: "region",
        parent: None,
    };
    let parent = state
        .cache
        .keep_linked_at(key, output("region_id", "west"))
        .unwrap();
    let city = LinkedValues {
        filter: "city",
        parent: Some(("region", "west", parent.expires_at)),
        ..key
    };
    state
        .cache
        .keep_linked_at(city, output("city_id", "jeddah"))
        .unwrap();
}

async fn warm(state: &AppState, user: &User, target: &Target, values: &Value) {
    let revision = cache::generation(&state.pool).await.unwrap();
    let values = serde_json::from_value(values.clone()).unwrap();
    let key = target.signed_key(user, &values).unwrap();
    state
        .cache
        .keep_at(revision, target.owner(), key.clone(), output("n", "cached"));
    assert!(
        state
            .cache
            .get_at(revision, target.widget.id, &key)
            .is_some()
    );
}

#[tokio::test]
async fn a_warm_result_never_proves_a_missing_parent_or_a_city_in_another_region() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie) = signed_in(&state.pool, "reader@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (target, _) = board(&state, &user).await;
    west(&state, &user, &target).await;
    let widget = format!("/api/v1/widgets/{}", target.widget.id);
    let dashboard = format!(
        "/api/v1/dashboards/{}/export.xlsx",
        target.widget.dashboard_id
    );
    for values in [
        json!({"city":["khobar"]}),
        json!({"region":["west"],"city":["khobar"]}),
    ] {
        warm(&state, &user, &target, &values).await;
        let body = json!({"filters":values});
        let rows = json!({"filters":values,"by":{"column":"n","value":"1"}});
        for (uri, input) in [
            (format!("{widget}/run"), &body),
            (format!("{widget}/rows"), &rows),
            (format!("{widget}/rows.csv"), &rows),
            (format!("{widget}/export.csv"), &body),
            (format!("{widget}/export.xlsx"), &body),
            (dashboard.clone(), &body),
        ] {
            let sent = call(&state, Method::POST, &uri, &cookie, Some(input.clone()))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{uri}");
            assert_eq!(sent.body, json!({"code":"invalid_input"}), "{uri}");
            assert!(fixtures::query_logs(&state.pool).await.is_empty(), "{uri}");
        }
    }
}

#[tokio::test]
async fn a_hit_needs_current_evidence_for_this_reader_and_this_source() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (reader, cookie) = signed_in(pool, "reader@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (other, _) = signed_in(pool, "other@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (target, lists) = board(&state, &reader).await;
    let values = json!({"region":["west"],"city":["jeddah"]});
    warm(&state, &reader, &target, &values).await;
    let uri = format!("/api/v1/widgets/{}/run", target.widget.id);
    let run = || {
        call(
            &state,
            Method::POST,
            &uri,
            &cookie,
            Some(json!({"filters":values})),
        )
    };
    west(&state, &other, &target).await;
    assert_eq!(run().await.unwrap().status, StatusCode::CONFLICT);
    west(&state, &reader, &target).await;
    assert_eq!(run().await.unwrap().body["rows"], json!([["cached"]]));
    let pair = serde_json::from_value(values.clone()).unwrap();
    let key = target.signed_key(&reader, &pair).unwrap();
    assert_ne!(key, target.signed_key(&other, &pair).unwrap());

    sqlx::query("UPDATE projects SET db_name = 'changed' WHERE id = ?")
        .bind(lists)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(run().await.unwrap().status, StatusCode::CONFLICT);
    let changed = Target::open(&state, &reader, target.widget.id)
        .await
        .unwrap();
    assert_ne!(key, changed.signed_key(&reader, &pair).unwrap());
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn unlinking_while_queued_cannot_turn_a_checked_pair_into_independent_filters() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.slots = Slots::new(1);
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (target, _) = board(&state, &user).await;
    west(&state, &user, &target).await;
    let (mut parts, _) = api_request(Method::POST, "/", Some(&cookie), None).into_parts();
    let access = BrowserAccess::from_request_parts(&mut parts, &state)
        .await
        .unwrap();
    let values: FilterValues =
        serde_json::from_value(json!({"region":["west"],"city":["jeddah"]})).unwrap();
    let revision = cache::generation(pool).await.unwrap();
    target
        .check_filters(&state, &access, &values)
        .await
        .unwrap();
    let held = state.slots.take().await.unwrap();
    let pending = target.checked_slot(&state, &access, &values);
    tokio::pin!(pending);
    tokio::select! {
        biased;
        _ = &mut pending => panic!("the result slot is already held"),
        _ = std::future::ready(()) => {}
    }
    let mut board = dashboards::get(pool, target.widget.dashboard_id)
        .await
        .unwrap();
    board.filters[1].depends_on = None;
    let input = dashboards::DashboardInput {
        title: board.title,
        description: board.description,
        filters: board.filters,
    };
    dashboards::update(pool, board.id, board.folder_id, &input)
        .await
        .unwrap();
    assert_eq!(cache::generation(pool).await.unwrap(), revision);
    drop(held);
    assert!(matches!(pending.await, Err(AppError::Conflict)));
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn changing_the_pair_between_sheets_aborts_the_workbook_before_the_next_query() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (target, _) = board(&state, &user).await;
    let id = target.widget.dashboard_id;
    fixtures::widget(pool, id, target.project_id, "Second", 1).await;
    west(&state, &user, &target).await;
    // A failed query is normally just one failed sheet. Change the relation
    // at the log write so the next card opens under a different definition.
    sqlx::query(
        "CREATE TRIGGER unlink_after_first_sheet AFTER INSERT ON query_logs
         BEGIN
           UPDATE dashboards_all SET filters_json = json_remove(filters_json, '$[1].depends_on')
           WHERE id = (SELECT dashboard_id FROM widgets WHERE id = NEW.widget_id);
         END",
    )
    .execute(pool)
    .await
    .unwrap();
    let body = json!({"filters":{"region":["west"],"city":["jeddah"]}});
    let uri = format!("/api/v1/dashboards/{id}/export.xlsx");
    let sent = call(&state, Method::POST, &uri, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CONFLICT);
    let logs = fixtures::query_logs(pool).await;
    assert_eq!(logs.len(), 1);
    assert_eq!(logs[0].widget_id, Some(target.widget.id));
    assert!(state.exports.try_take().is_ok());
}

#[tokio::test]
async fn unchanged_widget_cache_key_does_not_authorize_replaced_rows_sql() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (target, _) = board(&state, &user).await;
    let (mut parts, _) = api_request(Method::POST, "/", Some(&cookie), None).into_parts();
    let access = BrowserAccess::from_request_parts(&mut parts, &state)
        .await
        .unwrap();
    let values = target
        .checked_values(&state, &access, &FilterValues::new())
        .await
        .unwrap();
    let id = target.widget.id;
    let mut changed = fixtures::input_of(target.widget.clone());
    changed.rows_sql = Some("SELECT 2 AS n".into());
    widgets::update(pool, id, &changed).await.unwrap();
    let current = Target::open(&state, &user, id).await.unwrap();
    assert_eq!(
        target.signed_key(&user, &values).unwrap(),
        current.signed_key(&user, &values).unwrap()
    );
    assert!(matches!(
        target.checked_slot(&state, &access, &values).await,
        Err(AppError::Conflict)
    ));
    assert!(fixtures::query_logs(pool).await.is_empty());
}
