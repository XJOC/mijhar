//! A public link that saves relative dates: the admin route keeps the words,
//! and the page and the run count them on the day they are opened.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::public_links;
use serde_json::json;

use super::tests::{cached, make_link, open, run};
use crate::query::cache::Owner;
use crate::query::filters::FilterValues;
use crate::test_support::{self, call, fixtures, signed_in};

#[tokio::test]
async fn a_link_with_a_relative_date_moves_with_the_days() {
    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "alpha", true).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let filters = vec![fixtures::date_filter("day"), fixtures::text_filter("city")];
    let dashboard = fixtures::dashboard_with_filters(&state.pool, folder.id, filters).await;
    let widget = fixtures::sql_widget(&state.pool, dashboard.id, project.id, "SELECT 1 AS n").await;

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
    )
    .await;
    let sent = run(&state, &token, widget.id).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([[7]]));
}
