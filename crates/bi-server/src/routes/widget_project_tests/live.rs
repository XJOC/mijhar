//! Needs `just test-db`. The other database has no URL, so only a run on the
//! card's own database can answer rows, and only its `max_rows` can cut them.

use super::*;

const NUMBERS: &str = "SELECT n FROM numbers WHERE n <= 3 ORDER BY n";

/// A dashboard with a widget reading the live database, which allows
/// `max_rows`, and a widget of the database "alpha" (no URL).
struct LiveBoard {
    folder: i64,
    alpha: i64,
    live: i64,
    away: i64,
    home: i64,
}

async fn live_board(pool: &SqlitePool, max_rows: i64) -> LiveBoard {
    let alpha = fixtures::project(pool, "alpha", true).await;
    let live = fixtures::live_project(pool, max_rows).await;
    let folder = fixtures::folder(pool, "A", 0).await;
    let dashboard = fixtures::dashboard(pool, folder.id, "Mixed").await;
    let away = fixtures::sql_widget(pool, dashboard.id, live.id, NUMBERS).await;
    let home = fixtures::sql_widget(pool, dashboard.id, alpha.id, NUMBERS).await;
    LiveBoard {
        folder: folder.id,
        alpha: alpha.id,
        live: live.id,
        away: away.id,
        home: home.id,
    }
}

#[tokio::test]
async fn a_widget_runs_on_its_own_project_within_that_project_limits() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let LiveBoard {
        folder,
        alpha,
        live,
        away,
        home,
    } = live_board(pool, 2).await;
    fixtures::grant_folder(pool, viewer.id, folder).await;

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
    let LiveBoard { live, away, .. } = live_board(pool, 5000).await;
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
