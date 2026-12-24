use axum::http::{Method, StatusCode, header};
use bi_store::models::{ChartType, Role, Widget};
use bi_store::repos::widgets;
use serde_json::json;

use super::tests::{board, cached, make_link, open, run};
use crate::query::cache::Owner;
use crate::query::filters::FilterValues;
use crate::state::AppState;
use crate::test_support::{self, api_request, call, fixtures, send, signed_in};

async fn link_card(state: &AppState, id: i64) -> (i64, Widget) {
    let pool = &state.pool;
    let found = widgets::get(pool, id).await.unwrap();
    let filters = vec![
        fixtures::text_filter("delivery_region"),
        fixtures::text_filter("delivery_city"),
    ];
    let dest = fixtures::dashboard_with_filters(pool, found.folder_id, filters).await;
    let mut input = fixtures::input_of(found.widget);
    input.chart_type = ChartType::Bar;
    input.sql_query = "SELECT 'North' AS region, 7 AS n".to_owned();
    input.visual_config = serde_json::from_value(json!({
        "x": "region", "y": ["n"], "money": ["n"], "click": "auto",
        "board_link": {
            "dashboard_id": dest.id, "column": "region", "target": "delivery_region",
            "filters": [{"source": "city", "target": "delivery_city"}]
        }
    }))
    .unwrap();
    let linked = widgets::update(pool, id, &input).await.unwrap();
    assert!(linked.visual_config.board_link.is_some());
    (found.folder_id, linked)
}

#[tokio::test]
async fn public_page_and_run_never_disclose_the_destination() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (project_id, dashboard_id, widget_id) = board(&state).await;
    let (_, token) = make_link(&state, dashboard_id, json!({})).await;
    let (_, linked) = link_card(&state, widget_id).await;

    let page = open(&state, &token).await;
    assert_eq!(page.status, StatusCode::OK);
    assert_eq!(
        page.body["widgets"][0]["visual_config"],
        json!({"x":"region", "y":["n"], "money":["n"], "click":"auto"})
    );
    let (_, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let path = format!("/api/v1/public/{token}");
    let signed = call(&state, Method::GET, &path, &cookie, None)
        .await
        .unwrap();
    assert_eq!(signed.status, StatusCode::OK);
    assert_eq!(signed.body, page.body);

    let owner = Owner {
        widget_id,
        dashboard_id,
        project_id,
    };
    cached(owner, FilterValues::new(), &state).await;
    let result = run(&state, &token, widget_id).await;
    assert_eq!(result.status, StatusCode::OK);
    assert_eq!(
        result.body,
        json!({"columns":["n"], "rows":[[7]], "truncated":false})
    );

    // Even outside visual_config, a visitor cannot tell that the link exists.
    let mut plain = fixtures::input_of(linked);
    plain.visual_config.board_link = None;
    widgets::update(&state.pool, widget_id, &plain)
        .await
        .unwrap();
    let without = open(&state, &token).await;
    assert_eq!(without.status, StatusCode::OK);
    assert_eq!(page.body, without.body);
}

async fn assistant_access(state: &AppState, project: i64, folder: i64) -> (String, String) {
    let (admin, cookie) = signed_in(&state.pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let path = format!("/api/v1/admin/assistant/policies/{}", admin.role_id);
    let policy = json!({"policy": {
        "project_id": project, "folder_id": folder, "table": "orders",
        "fields": [{"label": "Sales", "column": "n", "operation": "sum"}]
    }});
    let saved = call(state, Method::PUT, &path, &cookie, Some(policy))
        .await
        .unwrap();
    assert_eq!(saved.status, StatusCode::NO_CONTENT);
    let path = "/api/v1/admin/assistant/link";
    let options = call(state, Method::GET, path, &cookie, None).await.unwrap();
    assert_eq!(options.status, StatusCode::OK);
    let selection = json!({"revision":options.body["revision"], "fields":[0]});
    let issued = call(state, Method::POST, path, &cookie, Some(selection))
        .await
        .unwrap();
    assert_eq!(issued.status, StatusCode::OK);
    (cookie, issued.body["token"].as_str().unwrap().to_owned())
}

#[tokio::test]
async fn assistant_catalog_excludes_board_links_and_review_rejects_them() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (project, _, widget) = board(&state).await;
    let (folder, linked) = link_card(&state, widget).await;
    let (cookie, token) = assistant_access(&state, project, folder).await;
    let mut req = api_request(Method::POST, "/api/v1/admin/assistant/catalog", None, None);
    req.headers_mut().insert(
        header::AUTHORIZATION,
        format!("Bearer {token}").parse().unwrap(),
    );
    let catalog = send(&state, req).await.unwrap();
    assert_eq!(catalog.status, StatusCode::OK);
    let link = catalog.body["link"].as_str().unwrap();
    assert_eq!(
        catalog.body,
        json!({"link":link, "fields":[{"label":"Sales", "operation":"sum"}]})
    );

    let path = "/api/v1/admin/assistant/review";
    let mut proposal = json!({"title":"Sales", "draft":{
        "version":3, "link":link, "questions":[{"metric":0, "chart_type":"kpi"}]
    }});
    let preview = call(&state, Method::POST, path, &cookie, Some(proposal.clone()))
        .await
        .unwrap();
    assert_eq!(preview.status, StatusCode::OK);
    let body = preview.body.to_string();
    for private in ["visual_config", "board_link", "dashboard_id", "delivery_"] {
        assert!(!body.contains(private), "{private}");
    }

    proposal["draft"]["questions"][0]["visual_config"] = json!(linked.visual_config);
    let review = call(&state, Method::POST, path, &cookie, Some(proposal))
        .await
        .unwrap();
    assert_eq!(review.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(review.body, json!({"code":"invalid_input"}));
}
