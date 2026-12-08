//! Needs `just test-db`. The dashboard's project has no URL, so only a run
//! on the widget's own project can answer rows, and only its `max_rows` can
//! cut them.

use super::*;

const NUMBERS: &str = "SELECT n FROM numbers WHERE n <= 3 ORDER BY n";

/// A dashboard in project "alpha" (no URL) with a widget reading the
/// live database through a project that allows `max_rows`, and a widget
/// of alpha itself. Returns (alpha, live project, live widget, alpha widget).
async fn live_board(pool: &SqlitePool, max_rows: i64) -> (i64, i64, i64, i64) {
    let alpha = fixtures::project(pool, "alpha", true).await;
    let live = fixtures::live_project(pool, max_rows).await;
    let folder = fixtures::folder(pool, alpha.id, "A", 0).await;
    let dashboard = fixtures::dashboard(pool, folder.id, "Mixed").await;
    let away = fixtures::sql_widget_on(pool, dashboard.id, NUMBERS, live.id).await;
    let home = fixtures::sql_widget(pool, dashboard.id, NUMBERS).await;
    (alpha.id, live.id, away.id, home.id)
}

#[tokio::test]
async fn a_widget_runs_on_its_own_project_within_that_project_limits() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (alpha, live, away, home) = live_board(pool, 2).await;
    grant(pool, viewer.id, alpha, true).await;
    grant(pool, viewer.id, live, false).await;

    let sent = run(&state, &cookie, away).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body,
        json!({ "columns": ["n"], "rows": [[1], [2]], "truncated": true })
    );
    // The dashboard's own widget has 5000 rows to spend, on a project
    // that cannot connect: it did not borrow the other one's pool.
    let sent = run(&state, &cookie, home).await;
    assert_eq!(sent.body, json!({ "code": "source_not_configured" }));

    let logs = fixtures::query_logs(pool).await;
    let seen: Vec<_> = logs
        .iter()
        .map(|log| (log.project_id, log.widget_id, log.status.as_str()))
        .collect();
    assert_eq!(
        seen,
        [
            (live, Some(away), "truncated"),
            (alpha, Some(home), "error")
        ]
    );
}

#[tokio::test]
async fn changing_a_project_drops_what_its_widgets_on_other_dashboards_cached() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_admin, cookie) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let (_alpha, live, away, _home) = live_board(pool, 5000).await;
    let whole = json!({ "columns": ["n"], "rows": [[1], [2], [3]], "truncated": false });
    for _ in 0..2 {
        let sent = run(&state, &cookie, away).await;
        assert_eq!(sent.body, whole);
    }
    assert_eq!(fixtures::query_logs(pool).await.len(), 1);

    let project = bi_store::repos::projects::get(pool, live).await.unwrap();
    let mut fields = fixtures::project_fields(&project);
    fields["max_rows"] = json!(2);
    let uri = format!("/api/v1/admin/projects/{live}");
    let sent = call(&state, Method::PUT, &uri, &cookie, Some(fields))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);

    let sent = run(&state, &cookie, away).await;
    assert_eq!(
        sent.body,
        json!({ "columns": ["n"], "rows": [[1], [2]], "truncated": true })
    );
}
