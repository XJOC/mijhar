use axum::http::{Method, StatusCode};
use bi_engine::limits::Output;
use bi_store::models::{Role, User};
use bi_store::repos::{dashboards, users};
use serde_json::json;

use super::{Target, check_board, check_values};
use crate::error::AppError;
use crate::query::cache::LinkedValues;
use crate::query::filters::FilterValues;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

const REGIONS: &str =
    "SELECT DISTINCT region_id FROM branches WHERE region_id IS NOT NULL ORDER BY region_id";
const CITIES: &str =
    "SELECT DISTINCT city_id, city_name FROM branches WHERE city_id IS NOT NULL ORDER BY city_id";

async fn board(state: &AppState) -> (User, String, i64) {
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "linked", true).await;
    let folder = fixtures::folder(pool, "Branches", 0).await;
    fixtures::grant_folder(pool, user.id, folder.id).await;
    let user = users::get(pool, user.id).await.unwrap();
    let mut region = fixtures::values_filter("region", project.id, REGIONS);
    let mut city = fixtures::values_filter("city", project.id, CITIES);
    region.multiple = false;
    city.multiple = false;
    city.depends_on = Some(region.name.clone());
    let channel = fixtures::values_filter("channel", project.id, "SELECT 'retail'");
    let board =
        fixtures::dashboard_with_filters(pool, folder.id, vec![city, region, channel]).await;
    (user, cookie, board.id)
}

async fn list(state: &AppState, cookie: &str, id: i64, path: &str) -> Sent {
    let uri = format!("/api/v1/dashboards/{id}/filters/{path}");
    call(state, Method::GET, &uri, cookie, None).await.unwrap()
}

#[tokio::test]
async fn a_child_cannot_run_on_its_own_or_read_an_independent_list() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie, id) = board(&state).await;
    let target = Target::open(&state, &user, id, "city").await.unwrap();
    state.cache.keep_values_at(
        target.revision,
        target.definition,
        target.owner(),
        "city",
        output(r#"{"columns":["city_id"],"rows":[["other"]],"truncated":false}"#),
    );
    for path in [
        "city/values",
        "city/values?parent=",
        "city/values?parent=%20",
        "city/values?parent=east&parent=east",
        "city/values?parent=east&unexpected=1",
        "region/values?parent=east",
        "channel/values?parent=east",
    ] {
        let sent = list(&state, &cookie, id, path).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{path}");
        assert_eq!(sent.body, json!({"code":"invalid_input"}));
    }
    let cold = list(&state, &cookie, id, "city/values?parent=east").await;
    assert_eq!(cold.status, StatusCode::CONFLICT);
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

fn output(body: &str) -> Output {
    Output {
        chunks: body.as_bytes().chunks(13).map(<[u8]>::to_vec).collect(),
        rows: 2,
        truncated: false,
    }
}

async fn warm(state: &AppState, user: &User, id: i64) {
    let target = Target::open(state, user, id, "region").await.unwrap();
    let parent = LinkedValues {
        owner: target.owner(),
        user_id: user.id,
        revision: target.revision,
        definition: target.definition,
        filter: "region",
        parent: None,
    };
    let body = r#"{"columns":["region_id"],"rows":[["east"],["west"]],"truncated":false}"#;
    let hit = state.cache.keep_linked_at(parent, output(body)).unwrap();
    for (region, key) in [("east", "khobar"), ("west", "jeddah")] {
        let child = LinkedValues {
            filter: "city",
            parent: Some(("region", region, hit.expires_at)),
            ..parent
        };
        let body = json!({
            "columns": ["city_id", "city_name"],
            "rows": [[key, "label"], ["shared", "الميناء"]],
            "truncated": false
        });
        state
            .cache
            .keep_linked_at(child, output(&body.to_string()))
            .unwrap();
    }
}

fn values(region: &[&str], city: &[&str]) -> FilterValues {
    let keys = |list: &[&str]| list.iter().copied().map(String::from).collect();
    FilterValues::from([("region".into(), keys(region)), ("city".into(), keys(city))])
}

#[tokio::test]
async fn data_runs_need_exact_keys_from_the_same_parent_without_refetching() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie, id) = board(&state).await;
    let check = async |v: FilterValues| check_board(&state, &user, id, &v).await;
    check(FilterValues::new()).await.unwrap();
    check(values(&[], &[])).await.unwrap();
    assert!(matches!(
        check(values(&["east"], &[])).await,
        Err(AppError::Conflict)
    ));
    warm(&state, &user, id).await;
    for v in [
        values(&["east"], &[]),
        values(&["east"], &["khobar"]),
        values(&["east"], &["shared"]),
        values(&["west"], &["shared"]),
    ] {
        check(v).await.unwrap();
    }
    for v in [
        values(&[], &["khobar"]),
        values(&["east", "east"], &["khobar"]),
        values(&["east"], &["khobar", ""]),
        values(&["west"], &["khobar"]),
        values(&["east"], &["label"]),
        values(&["east"], &["share"]),
        values(&["east"], &[" shared"]),
        values(&["east"], &[" "]),
        values(&["gone"], &[]),
    ] {
        assert!(matches!(check(v).await, Err(AppError::InvalidInput)));
    }
    let west = list(&state, &cookie, id, "city/values?parent=west").await;
    assert_eq!(
        west.body["rows"],
        json!([["jeddah", "label"], ["shared", "الميناء"]])
    );
    let gone = list(&state, &cookie, id, "city/values?parent=gone").await;
    assert_eq!(gone.status, StatusCode::UNPROCESSABLE_ENTITY);
    state.cache.forget_dashboard(id);
    assert!(matches!(
        check(values(&["east"], &["khobar"])).await,
        Err(AppError::Conflict)
    ));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_link_checks_every_requested_value_including_independent_defaults() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, _, id) = board(&state).await;
    warm(&state, &user, id).await;
    let channel = Target::open(&state, &user, id, "channel").await.unwrap();
    let seed = |data| {
        state.cache.keep_values_at(
            channel.revision,
            channel.definition,
            channel.owner(),
            "channel",
            data,
        );
    };
    let body = r#"{"columns":["key"],"rows":[["shop"],["web"]],"truncated":false}"#;
    seed(output(body));
    let mut selected = values(&["east"], &["khobar"]);
    selected.insert("channel".into(), vec!["shop".into(), "web".into()]);
    let names = ["city", "region", "channel"].map(String::from);
    check_values(&state, &user, id, &selected, &names)
        .await
        .unwrap();
    selected.insert("channel".into(), vec!["shop".into(), "unknown".into()]);
    let bad = check_values(&state, &user, id, &selected, &names).await;
    assert!(matches!(bad, Err(AppError::InvalidInput)));
    check_values(&state, &user, id, &selected, &names[..2])
        .await
        .unwrap();
    selected.insert("channel".into(), vec!["shop".into()]);
    let mut cut = output(&body.replace("false", "true"));
    cut.truncated = true;
    seed(cut);
    let bad = check_values(&state, &user, id, &selected, &names).await;
    assert!(matches!(bad, Err(AppError::InvalidInput)));
    state.cache.forget_dashboard(id);
    let missing = check_values(&state, &user, id, &selected, &names[2..]).await;
    assert!(matches!(missing, Err(AppError::Conflict)));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_warm_list_cannot_cross_a_reader_or_a_revoked_grant() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie, id) = board(&state).await;
    let (peer, other) = signed_in(pool, "other@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    warm(&state, &user, id).await;
    let path = "city/values?parent=east";
    let selected = values(&["east"], &["khobar"]);
    assert_eq!(
        list(&state, &other, id, path).await.status,
        StatusCode::CONFLICT
    );
    assert!(matches!(
        check_board(&state, &peer, id, &selected).await,
        Err(AppError::Conflict)
    ));
    let folder = dashboards::get(pool, id).await.unwrap().folder_id;
    fixtures::revoke_folder(pool, user.id, folder).await;
    assert_eq!(
        list(&state, &cookie, id, path).await.status,
        StatusCode::FORBIDDEN
    );
    assert!(matches!(
        check_board(&state, &user, id, &selected).await,
        Err(AppError::Forbidden)
    ));
    warm(&state, &peer, id).await;
    let target = Target::open(&state, &peer, id, "region").await.unwrap();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(target.project_id)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(
        list(&state, &other, id, path).await.status,
        StatusCode::FORBIDDEN
    );
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[tokio::test]
async fn the_child_cannot_outlive_its_parent_or_use_a_replaced_source() {
    use tower::ServiceExt;

    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie, id) = board(&state).await;
    warm(&state, &user, id).await;
    let mut ttl = 60_000;
    for path in ["region/values", "city/values?parent=east"] {
        let uri = format!("/api/v1/dashboards/{id}/filters/{path}");
        let request = test_support::api_request(Method::GET, &uri, Some(&cookie), None);
        let response = crate::routes::router(state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let value = response.headers()["x-mijhar-ttl-ms"].to_str().unwrap();
        let remaining = value.parse::<u64>().unwrap();
        assert!((1..=ttl).contains(&remaining));
        ttl = remaining;
    }
    let target = Target::open(&state, &user, id, "region").await.unwrap();
    sqlx::query("UPDATE projects SET db_name = 'replacement' WHERE id = ?")
        .bind(target.project_id)
        .execute(&state.pool)
        .await
        .unwrap();
    let stale = list(&state, &cookie, id, "city/values?parent=east").await;
    assert_eq!(stale.status, StatusCode::CONFLICT);
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn invalidating_the_shape_invalidates_the_pair_even_without_a_selection() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie, id) = board(&state).await;
    warm(&state, &user, id).await;
    let mut board = dashboards::get(&state.pool, id).await.unwrap();
    let child = board.filters[0].values_query.as_mut().unwrap();
    child.sql = CITIES.replace("ORDER BY", "AND orders > 0 ORDER BY");
    let changed = dashboards::DashboardInput {
        title: board.title,
        description: board.description,
        filters: board.filters,
    };
    dashboards::update(&state.pool, id, board.folder_id, &changed)
        .await
        .unwrap();
    for path in ["region/values", "city/values?parent=east"] {
        let sent = list(&state, &cookie, id, path).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    assert!(matches!(
        check_board(&state, &user, id, &FilterValues::new()).await,
        Err(AppError::InvalidInput)
    ));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[cfg(feature = "live-db")]
#[tokio::test]
async fn a_cold_link_reads_two_lists_and_reuses_the_bound_child_for_ten_checks() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let source = fixtures::live_project(pool, 1).await;
    let folder = fixtures::folder(pool, "Generated", 0).await;
    let filter = |name, key| {
        let sql =
            format!("SELECT DISTINCT {key} FROM types WHERE {key} IS NOT NULL ORDER BY {key}");
        let mut filter = fixtures::values_filter(name, source.id, &sql);
        filter.multiple = false;
        filter
    };
    let mut child = filter("city", "c_text");
    child.depends_on = Some("region".into());
    let filters = vec![filter("region", "c_varchar"), child];
    let id = fixtures::dashboard_with_filters(pool, folder.id, filters)
        .await
        .id;
    let selected = values(&["abc"], &["مرحبا بالعالم"]);
    let names = ["city".to_owned(), "region".to_owned()];
    check_values(&state, &user, id, &selected, &names)
        .await
        .unwrap();
    let child = list(&state, &cookie, id, "city/values?parent=abc").await;
    assert_eq!(child.body["rows"], json!([["مرحبا بالعالم"]]));
    for _ in 0..10 {
        check_board(&state, &user, id, &selected).await.unwrap();
    }
    assert_eq!(fixtures::query_logs(pool).await.len(), 2);
}
