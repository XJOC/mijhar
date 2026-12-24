//! Uses the generated types fixture of both test databases.

use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::{Value, json};

use crate::test_support::{self, call, fixtures, signed_in};

const WIDGETS: &str = "/api/v1/admin/widgets";

fn input(board: i64, project: i64) -> Value {
    json!({
        "dashboard_id": board, "project_id": project, "title": "Costs",
        "position": 0, "width": 6, "height": 2, "chart_type": "kpi", "sql_query": "",
        "builder": {
            "version": 1, "table": "types", "joins": [], "computed": [], "columns": [],
            "sort": [], "limit": null,
            "conditions": [
                {"column":{"table":"types","name":"c_varchar"}, "op":"filter", "filter":"city"}
            ],
            "breakdowns": [
                {"column":{"table":"types","name":"c_date"}, "bucket":"day", "as":"day"}
            ],
            "measures": [
                {"column":{"table":"types","name":"c_dec"}, "fn":"sum", "as":"total"}
            ]
        },
        "visual_config": {
            "x":"day", "y":["total"], "kpi_mode":"series", "click":"off",
            "period":{"from":"first","to":"last","time_zone":"UTC","comparison":"previous",
                      "coverage_start":"2023-01-01","coverage_end":"2024-12-31"}
        }
    })
}

#[tokio::test]
async fn only_a_real_date_can_be_saved_and_every_run_fetches_the_bound_days_again() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let project = fixtures::live_project(pool, 100).await;
    let folder = fixtures::folder(pool, "Costs", 0).await;
    let mut first = fixtures::date_filter("first");
    first.range_to = Some("last".into());
    let filters = vec![
        first,
        fixtures::date_filter("last"),
        fixtures::text_filter("city"),
    ];
    let board = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    let (_, admin) = signed_in(pool, "author@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let mut invalid = input(board.id, project.id);
    invalid["builder"]["breakdowns"][0]["column"]["name"] = json!("c_datetime");
    let denied = call(&state, Method::POST, WIDGETS, &admin, Some(invalid))
        .await
        .unwrap();
    assert_eq!(denied.status, StatusCode::UNPROCESSABLE_ENTITY);
    let valid = input(board.id, project.id);
    let saved = call(&state, Method::POST, WIDGETS, &admin, Some(valid))
        .await
        .unwrap();
    assert_eq!(saved.status, StatusCode::CREATED, "{saved:?}");
    let uri = format!("/api/v1/widgets/{}/run", saved.body["id"]);

    // February 29 belongs only to the previous day of March 1.
    for (day, city, included) in [
        ("2024-03-01", "abc", true),
        ("2024-03-01", "abc", true),
        ("2024-03-01", "other", false),
        ("2024-02-28", "abc", false),
    ] {
        let values = json!({"filters":{"first":[day],"last":[day],"city":[city]}});
        let sent = call(&state, Method::POST, &uri, &admin, Some(values))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        let rows = if included {
            json!([["2024-02-29", "-1234567890123456.7891"]])
        } else {
            json!([])
        };
        assert_eq!(sent.body["columns"], json!(["day", "total"]));
        assert_eq!(sent.body["rows"], rows);
        assert_eq!(sent.body["period"]["start"], day);
        assert_eq!(sent.body["truncated"], false);
    }
    assert_eq!(fixtures::query_logs(pool).await.len(), 4);
}
