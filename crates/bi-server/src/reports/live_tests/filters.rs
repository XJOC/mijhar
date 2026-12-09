use bi_store::json_fields::{FilterKind, PublicFilters, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::reports as stored;
use serde_json::Value;

use super::{DUE, config, send_now};
use crate::test_support::fixtures;
use crate::test_support::reports::{Db, world};

#[tokio::test]
async fn relative_dates_are_worked_out_at_send_time_and_saved_with_the_run() {
    let w = world(Db::Live, 1).await;
    let mut day = fixtures::text_filter("day");
    day.kind = FilterKind::Date;
    day.multiple = false;
    let dashboard = w.dashboard(vec![day]).await.id;
    w.card(
        dashboard,
        ChartType::Kpi,
        "Days",
        "SELECT COUNT(*) AS total FROM numbers [[WHERE n <= DAY({{day}})]]",
        config(None, &["total"]),
    )
    .await;
    let report = w
        .report(dashboard, DUE, |r| {
            r.filters = PublicFilters([("day".to_owned(), vec!["@day:3".to_owned()])].into());
        })
        .await;
    // 9 December minus three days: the 6th, so six numbers.
    let run = send_now(&w, &report, "2026-12-09 10:00:00").await;
    assert_eq!(run.resolved_filters.0["day"], ["2026-12-06"]);
    let mail = w.mail();
    let html = mail[0].part("text/html");
    assert!(html.contains("6 ديسمبر"), "{html}");
    assert!(html.contains(">6<"), "{html}");
    assert!(
        html.contains("day=2026-12-06"),
        "the link carries the dates: {html}"
    );
    assert!(mail[0].data.contains("Subject:"), "{}", mail[0].data);

    // The stored report still says "@day:3", and the run says what it came to.
    assert_eq!(w.get(report.id).await.filters.0["day"], ["@day:3"]);

    // "How it arrived" draws the same dates whatever day it is asked on.
    let uri = format!("/api/v1/admin/schedules/{}/runs/{}/html", report.id, run.id);
    let again = crate::test_support::call(
        &w.state,
        axum::http::Method::GET,
        &uri,
        &w.admin_cookie,
        None,
    )
    .await
    .unwrap();
    assert_eq!(again.status, axum::http::StatusCode::OK, "{}", again.body);
    let page = again.body["html"].as_str().unwrap();
    assert!(
        page.contains("6 ديسمبر") && page.contains("day=2026-12-06"),
        "{page}"
    );
    assert_eq!(again.body["subject"], Value::from("Weekly sales: 6 ديسمبر"));
}

#[tokio::test]
async fn a_table_longer_than_the_project_allows_says_more_than() {
    let w = world(Db::Live, 1).await;
    sqlx::query("UPDATE projects SET max_rows = 50")
        .execute(&w.state.pool)
        .await
        .unwrap();
    let dashboard = w.dashboard(Vec::new()).await.id;
    w.card(
        dashboard,
        ChartType::Table,
        "All",
        "SELECT n FROM numbers",
        VisualConfig::default(),
    )
    .await;
    let report = w.report(dashboard, DUE, |_| {}).await;
    send_now(&w, &report, "2026-12-13 09:00:00").await;
    let html = w.mail()[0].part("text/html");
    assert!(
        html.contains("أول 5 صفوف من أكثر من 50. الجدول كاملاً في اللوحة"),
        "{html}"
    );
    assert!(stored::get(&w.state.pool, report.id).await.is_ok());
}

#[tokio::test]
async fn a_number_card_reads_one_row_and_a_series_card_the_last_seven() {
    let w = world(Db::Live, 1).await;
    let dashboard = w.dashboard(Vec::new()).await.id;
    let mut series = config(Some("n"), &["n"]);
    series.kpi_mode = Some(bi_store::json_fields::KpiMode::Series);
    w.card(
        dashboard,
        ChartType::Kpi,
        "Many rows",
        "SELECT n FROM numbers ORDER BY n",
        config(None, &["n"]),
    )
    .await;
    w.card(
        dashboard,
        ChartType::Kpi,
        "Series",
        "SELECT n FROM numbers ORDER BY n",
        series,
    )
    .await;
    w.card(
        dashboard,
        ChartType::Area,
        "Last",
        "SELECT n FROM numbers ORDER BY n",
        config(Some("n"), &["n"]),
    )
    .await;
    let report = w.report(dashboard, "2026-12-13 08:00:00", |_| {}).await;
    send_now(&w, &report, "2026-12-13 09:00:00").await;
    let text = w.mail()[0].part("text/plain").replace("\r\n", "\n");
    // The first row, the last row with its change, and the last seven.
    assert!(text.contains("Many rows\n1\n"), "{text}");
    assert!(text.contains("Series\n1,000\nأعلى بـ 1 من 999"), "{text}");
    assert!(
        text.contains("994: 994") && text.contains("1000: 1,000") && !text.contains("993: 993"),
        "{text}"
    );
}
