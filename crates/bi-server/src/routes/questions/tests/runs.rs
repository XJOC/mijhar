//! Running a question, from its page and as a card of a dashboard.

use std::sync::Arc;

use axum::http::{Method, StatusCode};
use bi_engine::limits::QueryLimiter;
use bi_store::models::QuerySource;
use bi_store::repos::trash;
use serde_json::{Value, json};

use super::*;
use crate::query::cache::Owner;
use crate::query::filters::FilterValues;
use crate::query::slot::Slots;
use crate::routes::card::Card;
use crate::routes::widgets::Target;
use crate::test_support::counting::Counted;
use crate::test_support::{api_request, queued};

const NOT_CONFIGURED: StatusCode = StatusCode::SERVICE_UNAVAILABLE;

#[tokio::test]
async fn a_run_takes_the_questions_filters_and_is_logged_as_question() {
    let world = world().await;
    let sql = "SELECT 1 [[WHERE c = {{city}}]] [[AND d = {{day}}]]";
    let mut body = world.body("Orders", sql);
    let mut day = filter("day");
    day["kind"] = json!("date");
    body["filters"] = json!([filter("city"), day]);
    let id = world.make(body).await;

    let uri = format!("/api/v1/questions/{id}/run");
    let run = async |filters: Value| {
        let body = json!({ "filters": filters });
        world
            .send(&world.admin, Method::POST, &uri, Some(body))
            .await
    };
    let sent = run(json!({ "city": ["x"], "day": ["@day:0"] })).await;
    assert_code(&sent, NOT_CONFIGURED, "source_not_configured", "run");
    for bad in [json!({ "other": ["x"] }), json!({ "city": ["@day:0"] })] {
        let sent = run(bad.clone()).await;
        let status = StatusCode::UNPROCESSABLE_ENTITY;
        assert_code(&sent, status, "invalid_input", &bad.to_string());
    }
    let logs = fixtures::query_logs(&world.state.pool).await;
    assert_eq!(logs.len(), 1);
    assert_eq!(
        (logs[0].source.as_str(), logs[0].widget_id, logs[0].user_id),
        ("question", None, Some(world.admin_id))
    );
    let log = world.get("/api/v1/admin/query-logs/groups").await;
    let group = &log["groups"][0];
    assert_eq!(group["key"], json!(format!("question:{}", world.sales)));
    assert_eq!(group["source"], json!("question"));
    assert_eq!(group["card"], Value::Null);

    // A database that is off runs nothing, for the admin too.
    let off = fixtures::project(&world.state.pool, "off", false).await;
    let mut body = world.body("Old", "SELECT 1");
    body["project_id"] = json!(off.id);
    let old = world.make(body).await;
    let uri = format!("/api/v1/questions/{old}/run");
    let body = json!({ "filters": {} });
    let sent = world
        .send(&world.admin, Method::POST, &uri, Some(body))
        .await;
    assert_code(&sent, StatusCode::CONFLICT, "project_inactive", "off");
}

#[tokio::test]
async fn a_file_follows_the_rules_of_a_run_and_is_logged_as_export() {
    let world = world().await;
    let mut body = world.body("Orders", "SELECT 1 [[WHERE c = {{city}}]]");
    body["filters"] = json!([filter("city")]);
    let id = world.make(body).await;
    let export = async |who: &str, format: &str, filters: Value| {
        let uri = format!("/api/v1/questions/{id}/export.{format}");
        let body = json!({ "filters": filters });
        world.send(who, Method::POST, &uri, Some(body)).await
    };

    // "viewer" does not see the question's folder; a format or a filter that
    // does not exist is refused. None of them reaches the database.
    let sent = export(&world.viewer, "csv", json!({})).await;
    let run = world
        .send(
            &world.viewer,
            Method::POST,
            &format!("/api/v1/questions/{id}/run"),
            Some(json!({ "filters": {} })),
        )
        .await;
    assert_eq!((sent.status, &sent.body), (run.status, &run.body));
    assert!(sent.status.is_client_error(), "{sent:?}");
    let invalid = StatusCode::UNPROCESSABLE_ENTITY;
    let sent = export(&world.admin, "pdf", json!({})).await;
    assert_code(&sent, invalid, "invalid_input", "pdf");
    let sent = export(&world.admin, "csv", json!({ "other": ["x"] })).await;
    assert_code(&sent, invalid, "invalid_input", "other");
    assert!(fixtures::query_logs(&world.state.pool).await.is_empty());

    for format in ["csv", "xlsx", "json"] {
        let sent = export(&world.admin, format, json!({ "city": ["x"] })).await;
        assert_code(&sent, NOT_CONFIGURED, "source_not_configured", format);
    }
    let logs = fixtures::query_logs(&world.state.pool).await;
    assert_eq!(logs.len(), 3);
    for log in logs {
        assert_eq!(
            (log.source.as_str(), log.widget_id, log.user_id),
            ("export", None, Some(world.admin_id))
        );
    }
}

#[tokio::test]
async fn a_filters_values_are_read_from_the_question() {
    let world = world().await;
    let mut queried = filter("city");
    queried["values_query"] = json!({ "project_id": world.sales, "sql": "SELECT 1" });
    let mut body = world.body("Orders", "SELECT 1");
    body["filters"] = json!([queried, filter("plain")]);
    let id = world.make(body).await;
    let values = async |name: &str| {
        let uri = format!("/api/v1/questions/{id}/filters/{name}/values");
        world.send(&world.admin, Method::GET, &uri, None).await
    };
    let sent = values("city").await;
    assert_code(&sent, NOT_CONFIGURED, "source_not_configured", "values");
    for name in ["plain", "gone"] {
        let sent = values(name).await;
        assert_code(&sent, StatusCode::NOT_FOUND, "not_found", name);
    }
    let logs = fixtures::query_logs(&world.state.pool).await;
    assert_eq!(
        (logs.len(), logs[0].source.as_str(), logs[0].widget_id),
        (1, "question", None)
    );
}

/// Every way a question's page reads its database.
const READS: [&str; 5] = [
    "run",
    "export.csv",
    "export.xlsx",
    "export.json",
    "filters/city/values",
];

/// A question of "Boards", which `viewer` sees, asked for by `viewer`, and
/// changed by the admin while the request holds its place for the permit
/// `take` gives. Moved, it is in a folder the viewer does not see. Answers how
/// many of the requests reached their database.
async fn changed_while_waiting<T, E: std::fmt::Debug, F: Future<Output = Result<T, E>>>(
    world: &World,
    take: impl Fn() -> F,
) -> usize {
    let forbidden = (StatusCode::FORBIDDEN, "forbidden");
    let missing = (StatusCode::NOT_FOUND, "not_found");
    for read in READS {
        for (moved, (status, code)) in [(true, forbidden), (false, missing)] {
            let mut city = filter("city");
            city["values_query"] = json!({ "project_id": world.sales, "sql": "SELECT 1" });
            let mut body = world.body("Orders", "SELECT 1");
            body["folder_id"] = json!(world.boards);
            body["filters"] = json!([city]);
            let id = world.make(body.clone()).await;
            let uri = format!("/api/v1/questions/{id}/{read}");
            let (method, asked) = if read.starts_with("filters") {
                (Method::GET, None)
            } else {
                (Method::POST, Some(json!({ "filters": {} })))
            };
            let pending = world.send(&world.viewer, method, &uri, asked);
            tokio::pin!(pending);
            queued(&take, pending.as_mut()).await;

            let before = trash::access_revision(&world.state.pool).await.unwrap();
            if moved {
                body["folder_id"] = json!(world.library);
                world.change(id, body).await;
            } else {
                let uri = format!("/api/v1/admin/questions/{id}");
                let sent = world.send(&world.admin, Method::DELETE, &uri, None).await;
                assert_eq!(sent.status, StatusCode::NO_CONTENT, "{sent:?}");
            }
            let after = trash::access_revision(&world.state.pool).await.unwrap();
            assert_eq!(after, before, "the session alone would refuse it");
            assert_code(
                &pending.await,
                status,
                code,
                &format!("{read}, moved {moved}"),
            );
        }
    }
    fixtures::query_logs(&world.state.pool).await.len()
}

#[tokio::test]
async fn a_question_moved_or_deleted_while_its_run_waits_is_not_read() {
    let mut world = world().await;
    world.state.slots = Slots::new(1);
    let ran = changed_while_waiting(&world, || world.state.slots.take()).await;
    assert_eq!(ran, 0);
}

#[tokio::test]
async fn a_question_moved_or_deleted_during_its_query_is_not_answered() {
    let mut world = world().await;
    world.state.limiter = Arc::new(QueryLimiter::new(1));
    let ran = changed_while_waiting(&world, || world.state.limiter.acquire()).await;
    assert_eq!(ran, 2 * READS.len());
}

/// `POST` of a public link to dashboard `a` that runs with `filters`.
async fn public_link(world: &World, filters: Value) -> Sent {
    let uri = format!("/api/v1/admin/dashboards/{}/public-links", world.a);
    let body = json!({ "filters": filters });
    world
        .send(&world.admin, Method::POST, &uri, Some(body))
        .await
}

/// A question gains a variable after it is on a dashboard: every way the card
/// runs takes it without a value, and none takes a value for it.
#[tokio::test]
async fn a_variable_added_to_a_question_runs_without_a_value_everywhere() {
    let world = world().await;
    world
        .give_filters(world.a, vec![fixtures::text_filter("city")])
        .await;
    let mut body = world.body("Orders", "SELECT 1");
    body["rows_sql"] = json!("SELECT 2");
    let id = world.make(body.clone()).await;
    let card = world.place(world.a, id).await;

    body["sql_query"] = json!("SELECT 1 [[WHERE r = {{region}}]] [[AND c = {{city}}]]");
    body["rows_sql"] = json!("SELECT 2 [[WHERE r = {{region}}]]");
    body["filters"] = json!([filter("region")]);
    world.change(id, body).await;
    let names: Vec<_> = world.filters_of(world.a).await;
    assert_eq!(names.len(), 1, "the dashboard keeps its filters");

    let link = public_link(&world, json!({ "city": ["x"] })).await;
    let link = link.body["token"].as_str().unwrap().to_owned();
    let city = json!({ "filters": { "city": ["x"] } });
    let rows = json!({ "filters": {}, "by": { "column": "c", "value": "1" } });
    for (uri, body) in [
        (format!("/api/v1/widgets/{card}/run"), Some(city.clone())),
        (
            format!("/api/v1/widgets/{card}/export.csv"),
            Some(city.clone()),
        ),
        (
            format!("/api/v1/widgets/{card}/export.xlsx"),
            Some(city.clone()),
        ),
        (format!("/api/v1/widgets/{card}/rows"), Some(rows.clone())),
        (format!("/api/v1/widgets/{card}/rows.csv"), Some(rows)),
        (format!("/api/v1/public/{link}/widgets/{card}/run"), None),
    ] {
        let sent = world.send(&world.admin, Method::POST, &uri, body).await;
        assert_code(&sent, NOT_CONFIGURED, "source_not_configured", &uri);
    }
    // The one way a report and an alert run a card.
    let loaded = Card::load(&world.state.pool, card).await.unwrap();
    let target = Target::of(&world.state, &loaded).await.unwrap();
    let ran = crate::query::unattended::run(
        &world.state,
        &target,
        QuerySource::Alert,
        &FilterValues::new(),
        1,
    )
    .await;
    assert_eq!(ran.unwrap_err().code(), "source_not_configured");

    let sent = world.run(card, json!({ "region": ["x"] })).await;
    let status = StatusCode::UNPROCESSABLE_ENTITY;
    assert_code(&sent, status, "invalid_input", "a value for it");
    let sent = public_link(&world, json!({ "region": ["x"] })).await;
    assert_code(&sent, status, "invalid_input", "a link's value for it");
}

#[tokio::test]
async fn a_saved_card_runs_with_the_queries_of_any_card() {
    let world = world().await;
    let id = world.make(world.body("Orders", "SELECT 1")).await;
    let saved = world.place(world.a, id).await;
    let own = world.card(world.a, "SELECT 1").await.id;
    for card in [saved, own] {
        let owner = Owner {
            widget_id: card,
            dashboard_id: world.a,
            project_id: world.sales,
        };
        let output = bi_engine::limits::Output {
            chunks: vec![br#"{"columns":["c"],"rows":[],"truncated":false}"#.to_vec()],
            rows: 0,
            truncated: false,
        };
        crate::test_support::warm_widget(&world.state, owner, FilterValues::new(), output).await;
    }
    let counted = Counted::new(&world.state, "run-count").await;
    let count = async |card: i64| {
        let uri = format!("/api/v1/widgets/{card}/run");
        let body = json!({ "filters": {} });
        let request = api_request(Method::POST, &uri, Some(&world.admin), Some(body));
        counted.statements_of(request).await
    };
    // The first request on a new pool also opens connections.
    count(own).await;
    let of_own = count(own).await;
    assert!(of_own > 0, "the capture saw no statement");
    assert_eq!(count(saved).await, of_own);
}
