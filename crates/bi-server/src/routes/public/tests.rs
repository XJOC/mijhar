//! The public routes in the server's own process, with a fake result in the
//! cache where a run would need a database. The same rules, with a real
//! server and real sockets, are in `tests/public_links.rs`.

use std::time::Duration;

use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bi_engine::limits::Output;
use bi_store::json_fields::PublicFilters;
use bi_store::models::Role;
use bi_store::repos::{dashboards, public_links, tabs};
use serde_json::{Value, json};

use super::*;
use crate::log_capture::Capture;
use crate::query::cache::Owner;
use crate::query::filters::FilterValues;
use crate::test_support::{self, Sent, api_request, call, fixtures, send, signed_in};

#[test]
fn only_64_lowercase_hex_characters_have_the_shape() {
    let token = "0123456789abcdef".repeat(4);
    assert!(has_token_shape(&token));
    for bad in [
        "",
        &token[..63],
        &format!("{token}0"),
        &token.to_uppercase(),
        &token.replacen('0', "g", 1),
        &token.replacen('0', " ", 1),
        &token.replacen('0', "é", 1),
    ] {
        assert!(!has_token_shape(bad), "{bad:?}");
    }
}

/// A dashboard with a `city` filter and one card, in project "alpha". Returns
/// (project id, dashboard id, widget id).
async fn board(state: &AppState) -> (i64, i64, i64) {
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let filters = vec![fixtures::text_filter("city")];
    let dashboard = fixtures::dashboard_with_filters(&state.pool, folder.id, filters).await;
    let widget = fixtures::sql_widget(&state.pool, dashboard.id, "SELECT 1 AS n").await;
    (project.id, dashboard.id, widget.id)
}

/// Makes a link through the admin route, as the page does, and returns its
/// id and token.
async fn make_link(state: &AppState, dashboard: i64, filters: Value) -> (i64, String) {
    let (_admin, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let uri = format!("/api/v1/admin/dashboards/{dashboard}/public-links");
    let body = json!({ "filters": filters });
    let sent = call(state, Method::POST, &uri, &cookie, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    let id = sent.body["id"].as_i64().unwrap();
    let token = sent.body["token"].as_str().unwrap().to_owned();
    (id, token)
}

async fn open(state: &AppState, token: &str) -> Sent {
    let uri = format!("/api/v1/public/{token}");
    send(state, api_request(Method::GET, &uri, None, None))
        .await
        .unwrap()
}

async fn run(state: &AppState, token: &str, widget: i64) -> Sent {
    let uri = format!("/api/v1/public/{token}/widgets/{widget}/run");
    send(state, api_request(Method::POST, &uri, None, None))
        .await
        .unwrap()
}

fn cached(owner: Owner, filters: FilterValues, state: &AppState) {
    let output = Output {
        chunks: vec![br#"{"columns":["n"],"rows":[[7]],"truncated":false}"#.to_vec()],
        rows: 1,
        truncated: false,
    };
    state.cache.keep(owner, filters, output);
}

#[tokio::test]
async fn a_link_with_a_relative_date_moves_with_the_days() {
    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let filters = vec![fixtures::date_filter("day"), fixtures::text_filter("city")];
    let dashboard = fixtures::dashboard_with_filters(&state.pool, folder.id, filters).await;
    let widget = fixtures::sql_widget(&state.pool, dashboard.id, "SELECT 1 AS n").await;

    // The words are kept as the admin wrote them, and must be well formed.
    let (_admin, cookie) = signed_in(&state.pool, "b@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let uri = format!("/api/v1/admin/dashboards/{}/public-links", dashboard.id);
    for bad in [
        json!({ "city": ["@day:1"] }),
        json!({ "day": ["@day:400"] }),
    ] {
        let body = json!({ "filters": bad });
        let sent = call(&state, Method::POST, &uri, &cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    let (id, token) = make_link(&state, dashboard.id, json!({ "day": ["@day:0"] })).await;
    let stored = public_links::list(&state.pool, Some(dashboard.id))
        .await
        .unwrap();
    assert_eq!(stored[0].id, id);
    assert_eq!(stored[0].filters.0["day"], ["@day:0"]);

    // The visitor sees today's date, and the run's cache key holds it.
    let today =
        crate::dates::Relative::Day(0).resolve(crate::dates::now(), state.config.utc_offset);
    let sent = open(&state, &token).await;
    assert_eq!(
        sent.body["filters"],
        json!([{ "label": "day", "values": [today] }])
    );
    let owner = Owner {
        widget_id: widget.id,
        dashboard_id: dashboard.id,
        project_id: project.id,
    };
    cached(
        owner,
        FilterValues::from([("day".to_owned(), vec![today])]),
        &state,
    );
    let sent = run(&state, &token, widget.id).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([[7]]));
}

#[tokio::test]
async fn a_link_opens_a_page_of_its_own_fields_only() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_project, dashboard, widget) = board(&state).await;
    tabs::add(&state.pool, dashboard, "Second", Some("First"))
        .await
        .unwrap();
    let (_id, token) = make_link(&state, dashboard, json!({ "city": ["Riyadh", ""] })).await;

    let sent = open(&state, &token).await;
    assert_eq!(sent.status, StatusCode::OK);
    let page = sent.body.as_object().unwrap();
    let mut keys: Vec<_> = page.keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(
        keys,
        [
            "description",
            "filters",
            "layout",
            "tabs",
            "title",
            "widgets"
        ]
    );
    // The filter is shown by its title and its saved values; its name, which
    // is a SQL variable, is not.
    assert_eq!(
        sent.body["filters"],
        json!([{ "label": "city", "values": ["Riyadh"] }])
    );
    let card = sent.body["widgets"][0].as_object().unwrap();
    let mut keys: Vec<_> = card.keys().map(String::as_str).collect();
    keys.sort_unstable();
    assert_eq!(
        keys,
        [
            "body",
            "chart_type",
            "height",
            "id",
            "position",
            "tab_id",
            "title",
            "visual_config",
            "width"
        ]
    );
    assert_eq!(card["id"], json!(widget));
    assert_eq!(sent.body["tabs"][0]["name"], json!("First"));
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
    cached(owner, key, &state);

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

#[tokio::test]
async fn a_filter_deleted_from_the_dashboard_is_ignored_and_a_new_card_shows() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_project, dashboard, widget) = board(&state).await;
    let (id, token) = make_link(&state, dashboard, json!({ "city": ["Riyadh"] })).await;

    let current = dashboards::get(&state.pool, dashboard).await.unwrap();
    let input = dashboards::DashboardInput {
        title: current.title,
        description: current.description,
        filters: Vec::new(),
    };
    dashboards::update(&state.pool, dashboard, current.folder_id, &input)
        .await
        .unwrap();
    let added = fixtures::widget(&state.pool, dashboard, "Later", 1).await;

    let sent = open(&state, &token).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["filters"], json!([]));
    assert_eq!(sent.body["widgets"].as_array().unwrap().len(), 2);
    // The link is not saved again, and the card still runs, with no filter.
    let stored = public_links::list(&state.pool, None).await.unwrap();
    assert_eq!(stored[0].id, id);
    assert_eq!(
        stored[0].filters,
        PublicFilters([("city".to_owned(), vec!["Riyadh".to_owned()])].into())
    );
    let sent = run(&state, &token, widget).await;
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    assert_eq!(
        run(&state, &token, added.id).await.status,
        StatusCode::SERVICE_UNAVAILABLE
    );
}

#[tokio::test]
async fn a_card_of_an_inactive_project_is_unavailable_not_inactive() {
    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", false).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
    let widget = fixtures::sql_widget(&state.pool, dashboard.id, "SELECT 1").await;
    let (_id, token) = make_link(&state, dashboard.id, json!({})).await;
    let sent = run(&state, &token, widget.id).await;
    assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(sent.body, json!({ "code": "unavailable" }));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_public_run_is_logged_with_the_public_source_and_no_user() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (project, dashboard, widget) = board(&state).await;
    let (_id, token) = make_link(&state, dashboard, json!({})).await;
    run(&state, &token, widget).await;
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        logs,
        [fixtures::LogRow {
            user_id: None,
            project_id: project,
            widget_id: Some(widget),
            source: "public".to_owned(),
            status: "error".to_owned(),
            error_code: Some("source_not_configured".to_owned()),
            row_count: 0,
        }]
    );
}

#[tokio::test]
async fn the_wait_for_the_public_turn_ends_in_server_busy() {
    let (_dir, state) = test_support::state().await.unwrap();
    let held = state.public_turn.take().await.unwrap();
    let waited = run::take_turn(&state, Duration::from_millis(50)).await;
    assert!(matches!(waited, Err(AppError::ServerBusy)));
    // The shared slots are untouched: visitors wait on the turn first.
    assert!(state.slots.take().await.is_ok());
    drop(held);
    assert!(
        run::take_turn(&state, Duration::from_millis(50))
            .await
            .is_ok()
    );
}

/// A run of the card from another origin, and one with a session cookie and
/// no `Origin`: both are refused by the `Origin` check, which logs them.
async fn refused_posts(state: &AppState, token: &str, widget: i64, cookie: &str) {
    let uri = format!("/api/v1/public/{token}/widgets/{widget}/run");
    let other_origin = Request::builder()
        .method(Method::POST)
        .uri(&uri)
        .header(header::ORIGIN, "https://evil.example")
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        send(state, other_origin).await.unwrap().status,
        StatusCode::FORBIDDEN
    );
    let no_origin = Request::builder()
        .method(Method::POST)
        .uri(&uri)
        .header(header::COOKIE, cookie)
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        send(state, no_origin).await.unwrap().status,
        StatusCode::FORBIDDEN
    );
}

/// Every way a token reaches the server (the page, a run, a refused `POST`,
/// an unknown token, a cancelled link) at every log level.
#[tokio::test]
async fn no_log_line_holds_a_token() {
    let (capture, _guard) = Capture::start();
    let (_dir, state) = test_support::state().await.unwrap();
    let (project, dashboard, widget) = board(&state).await;
    let (id, token) = make_link(&state, dashboard, json!({ "city": ["Riyadh"] })).await;
    let key: FilterValues = [("city".to_owned(), vec!["Riyadh".to_owned()])].into();
    cached(
        Owner {
            widget_id: widget,
            dashboard_id: dashboard,
            project_id: project,
        },
        key,
        &state,
    );
    let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();

    open(&state, &token).await;
    run(&state, &token, widget).await;
    run(&state, &token, 999).await;
    refused_posts(&state, &token, widget, &cookie).await;
    let page = Request::builder()
        .uri(format!("/p/{token}"))
        .body(Body::empty())
        .unwrap();
    send(&state, page).await.ok();
    public_links::delete(&state.pool, id).await.unwrap();
    open(&state, &token).await;
    run(&state, &token, widget).await;

    let log = capture.text();
    assert!(!log.contains(&token), "the token reached the log:\n{log}");
    assert!(
        !log.contains(&stored_id(&token)),
        "its hash did too:\n{log}"
    );
    // The refusals did log, as `public` and not as their path.
    assert!(
        log.contains("cross-origin request rejected"),
        "nothing was logged:\n{log}"
    );
    assert!(!log.contains("/public/"), "{log}");
    assert!(!log.contains("/p/"), "{log}");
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
    );
    drop(turn);

    let sent = waiting.await.unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([[7]]));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn the_page_takes_its_layout_from_the_organization_setting() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_project, dashboard, _widget) = board(&state).await;
    let (_id, token) = make_link(&state, dashboard, json!({})).await;
    assert_eq!(open(&state, &token).await.body["layout"], json!("seamed"));

    bi_store::repos::settings::set_board_layout(&state.pool, bi_store::models::Layout::Spaced)
        .await
        .unwrap();
    assert_eq!(open(&state, &token).await.body["layout"], json!("spaced"));
}
