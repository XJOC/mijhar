//! The rows routes against the database `just test-db` starts: the clicked
//! value picks its rows, the board's filters narrow them, a value is data
//! and never SQL, and the read stops at its limits.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::FilterKind;
use bi_store::models::Role;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

/// An admin cookie and a card whose rows source is `rows_sql`, on a
/// dashboard with a number filter `upto`, reading at most `max_rows`.
async fn seed(state: &AppState, rows_sql: &str, max_rows: i64) -> (String, i64) {
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::live_project(&state.pool, max_rows).await;
    let folder = fixtures::folder(&state.pool, "A", 0).await;
    let mut upto = fixtures::text_filter("upto");
    upto.kind = FilterKind::Number;
    upto.multiple = false;
    let dashboard = fixtures::dashboard_with_filters(&state.pool, folder.id, vec![upto]).await;
    let sql = "SELECT customer_id, COUNT(*) AS orders FROM orders GROUP BY customer_id";
    let widget = fixtures::rows_widget(&state.pool, dashboard.id, project.id, sql, rows_sql).await;
    (cookie, widget.id)
}

const ORDERS: &str =
    "SELECT id, customer_id, note FROM orders [[WHERE id <= {{upto}}]] ORDER BY id";

fn click(column: &str, value: &str, upto: Option<&str>) -> Value {
    let filters = upto.map_or_else(|| json!({}), |upto| json!({ "upto": [upto] }));
    json!({ "filters": filters, "by": { "column": column, "value": value } })
}

async fn rows(state: &AppState, cookie: &str, widget: i64, body: Value) -> Sent {
    let uri = format!("/api/v1/widgets/{widget}/rows");
    call(state, Method::POST, &uri, cookie, Some(body))
        .await
        .unwrap()
}

fn ids(sent: &Sent) -> Vec<i64> {
    let rows = sent.body["rows"].as_array().unwrap();
    rows.iter().map(|row| row[0].as_i64().unwrap()).collect()
}

#[tokio::test]
async fn the_clicked_value_returns_its_rows_alone_and_the_board_filter_narrows_them() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, widget) = seed(&state, ORDERS, 5000).await;

    let sent = rows(&state, &cookie, widget, click("customer_id", "3", None)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["columns"], json!(["id", "customer_id", "note"]));
    assert_eq!(sent.body["truncated"], json!(false));
    assert_eq!(ids(&sent), [2, 12, 22, 32, 42, 52, 62, 72, 82, 92]);

    let sent = rows(
        &state,
        &cookie,
        widget,
        click("customer_id", "3", Some("50")),
    )
    .await;
    assert_eq!(ids(&sent), [2, 12, 22, 32, 42]);

    let sent = rows(&state, &cookie, widget, click("customer_id", "99", None)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([]));
    assert_eq!(sent.body["columns"], json!(["id", "customer_id", "note"]));

    let logs = fixtures::query_logs(&state.pool).await;
    let seen: Vec<_> = logs
        .iter()
        .map(|log| (log.source.as_str(), log.status.as_str(), log.row_count))
        .collect();
    assert_eq!(
        seen,
        [("drill", "ok", 10), ("drill", "ok", 5), ("drill", "ok", 0)]
    );
}

#[tokio::test]
async fn a_mark_of_a_split_chart_returns_the_rows_of_both_its_values() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, widget) = seed(&state, ORDERS, 5000).await;
    for (customer, note, upto, expected) in [
        ("6", "50% off", None, vec![25, 75]),
        ("1", "50% off", None, vec![50, 100]),
        ("1", "50% off", Some("60"), vec![50]),
        ("6", "a_b", None, vec![]),
        ("1", "x' OR '1'='1", None, vec![]),
    ] {
        let mut body = click("customer_id", customer, upto);
        body["split"] = json!({ "column": "note", "value": note });
        let sent = rows(&state, &cookie, widget, body).await;
        assert_eq!(sent.status, StatusCode::OK, "{customer} {note}");
        assert_eq!(ids(&sent), expected, "{customer} {note}");
    }
}

#[tokio::test]
async fn a_value_with_quotes_and_comment_marks_is_data_and_never_sql() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, widget) = seed(&state, ORDERS, 5000).await;

    for value in [
        "x' OR '1'='1",
        "'; DROP TABLE orders; --",
        "1 -- ",
        "\\",
        "'",
        "%",
        "`",
    ] {
        let sent = rows(&state, &cookie, widget, click("note", value, None)).await;
        assert_eq!(sent.status, StatusCode::OK, "{value}");
        assert_eq!(sent.body["rows"], json!([]), "{value}");
    }
    // The values that really are in the table still match exactly.
    let sent = rows(&state, &cookie, widget, click("note", "a_b", None)).await;
    assert_eq!(ids(&sent), [20, 40, 60, 80]);
    let sent = rows(&state, &cookie, widget, click("note", "50% off", None)).await;
    assert_eq!(ids(&sent), [25, 50, 75, 100]);
}

#[tokio::test]
async fn a_column_the_source_does_not_return_is_the_databases_error_and_names_are_quoted() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, widget) = seed(&state, ORDERS, 5000).await;

    let sent = rows(&state, &cookie, widget, click("nope", "1", None)).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "query_failed" }));
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        (logs[0].source.as_str(), logs[0].status.as_str()),
        ("drill", "error")
    );

    // A name that tries to leave its quotes is only a name nobody has.
    let sent = rows(&state, &cookie, widget, click("id` = 1 OR `1", "1", None)).await;
    assert_eq!(sent.body, json!({ "code": "query_failed" }));
}

#[tokio::test]
async fn an_arabic_column_and_a_backtick_in_a_name_are_found() {
    let (_dir, state) = test_support::state().await.unwrap();
    let sql = "SELECT id, name AS `الاسم`, id AS `a``b` FROM customers ORDER BY id";
    let (cookie, widget) = seed(&state, sql, 5000).await;

    let sent = rows(&state, &cookie, widget, click("الاسم", "عميل 3", None)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"], json!([[3, "عميل 3", 3]]));
    let sent = rows(&state, &cookie, widget, click("a`b", "4", None)).await;
    assert_eq!(sent.body["rows"], json!([[4, "عميل 4", 4]]));
}

#[tokio::test]
async fn a_trailing_semicolon_and_a_last_line_comment_in_the_source_are_harmless() {
    let (_dir, state) = test_support::state().await.unwrap();
    let sql = "SELECT id, customer_id FROM orders ORDER BY id ;\n";
    let (cookie, widget) = seed(&state, sql, 5000).await;
    let sent = rows(&state, &cookie, widget, click("customer_id", "3", None)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(ids(&sent).len(), 10);

    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, widget) = seed(&state, "SELECT id, customer_id FROM orders -- end", 5000).await;
    let sent = rows(&state, &cookie, widget, click("customer_id", "3", None)).await;
    assert_eq!(ids(&sent).len(), 10);
}

#[tokio::test]
async fn the_page_stops_at_a_thousand_rows_and_says_so() {
    let (_dir, state) = test_support::state().await.unwrap();
    // Half of 1000 x 1000 pairs have g = 1: far more than a page.
    let sql = "SELECT a.n % 2 AS g, a.n AS a, b.n AS b FROM numbers a, numbers b";
    let (cookie, widget) = seed(&state, sql, 5000).await;
    let sent = rows(&state, &cookie, widget, click("g", "1", None)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["rows"].as_array().unwrap().len(), 1000);
    assert_eq!(sent.body["truncated"], json!(true));
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        (logs[0].status.as_str(), logs[0].row_count),
        ("truncated", 1000)
    );

    // A project that allows fewer rows than a page keeps its own limit.
    let (_dir, state) = test_support::state().await.unwrap();
    let (cookie, widget) = seed(&state, sql, 7).await;
    let sent = rows(&state, &cookie, widget, click("g", "1", None)).await;
    assert_eq!(sent.body["rows"].as_array().unwrap().len(), 7);
    assert_eq!(sent.body["truncated"], json!(true));
}

#[tokio::test]
async fn the_csv_has_the_exports_shape_and_runs_to_the_projects_max_rows() {
    let (_dir, state) = test_support::state().await.unwrap();
    let sql = "SELECT a.n % 2 AS g, a.n AS a, b.n AS b FROM numbers a, numbers b";
    let (cookie, widget) = seed(&state, sql, 1500).await;
    let uri = format!("/api/v1/widgets/{widget}/rows.csv");
    let request = test_support::api_request(
        Method::POST,
        &uri,
        Some(&cookie),
        Some(click("g", "1", None)),
    );
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let headers = response.headers();
    assert_eq!(headers["content-type"], "text/csv; charset=utf-8");
    assert_eq!(
        headers["content-disposition"],
        format!("attachment; filename=\"widget-{widget}-rows.csv\"")
    );
    assert_eq!(headers["x-truncated"], "true");
    // Past a page's 1000 rows: the file takes what the project allows.
    assert_eq!(headers["x-row-count"], "1500");
    let body = axum::body::to_bytes(response.into_body(), 1 << 20)
        .await
        .unwrap();
    assert!(body.starts_with(b"\xEF\xBB\xBFg,a,b\r\n1,"));

    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(
        (
            logs[0].source.as_str(),
            logs[0].status.as_str(),
            logs[0].row_count
        ),
        ("export", "truncated", 1500)
    );
}

#[tokio::test]
async fn csv_cells_that_start_like_formulas_are_neutralised_as_in_every_export() {
    let (_dir, state) = test_support::state().await.unwrap();
    let sql = "SELECT 1 AS k, '=1+1' AS formula";
    let (cookie, widget) = seed(&state, sql, 5000).await;
    let uri = format!("/api/v1/widgets/{widget}/rows.csv");
    let request = test_support::api_request(
        Method::POST,
        &uri,
        Some(&cookie),
        Some(click("k", "1", None)),
    );
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    let body = axum::body::to_bytes(response.into_body(), 1024)
        .await
        .unwrap();
    assert_eq!(&body[..], b"\xEF\xBB\xBFk,formula\r\n1,'=1+1\r\n");
}
