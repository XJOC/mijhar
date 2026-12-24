//! `POST /widgets/:id/run` and `POST /widgets/:id/export.csv`: a widget's
//! query with the dashboard's filter values. The checks run in a fixed order:
//! the session, dashboard dependencies, folder and card database, then
//! the cache for unprotected runs only, then the engine. The pool, the
//! limits, the cache owner and the log row all follow the database the widget
//! reads from.

pub(super) mod analytics;
pub(super) mod analytics_export;
mod execute;
mod target;

use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::Format;
use bi_engine::limits::Output;
use serde::Deserialize;

use self::analytics::Mode;
pub(crate) use self::target::Target;
pub(super) use self::target::linked_scope;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::query::slot::{Slot, hold};
use crate::query::{self, cache, json_response};
use crate::routes::input::{JsonBody, PathParams};
use crate::routes::periods;
use crate::state::AppState;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RunBody {
    pub(super) filters: FilterValues,
}

pub async fn run(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RunBody>,
) -> Result<Response, AppError> {
    let revision = cache::generation(&state.pool).await?;
    let target = Target::open(&state, &access.user, id).await?;
    if target.mode == Mode::Period {
        return periods::run(&state, access, &target, &body.filters).await;
    }
    let values = target
        .checked_values(&state, &access, &body.filters)
        .await?;
    if target.mode == Mode::Metric {
        return target.run_metric(&state, access, &values).await;
    }
    let key = target.signed_key(&access.user, &values)?;
    if let Some(response) = target.cached(&state, revision, &key)? {
        return access.deliver(&state.pool, response).await;
    }
    let slot = target.checked_slot(&state, &access, &values).await?;
    let output = target
        .execute(&state, &access.user, &values, Format::Json)
        .await?;
    target.check_filters(&state, &access, &values).await?;
    let response = if target.protected {
        query::json_output(output)
    } else {
        json_response(state.cache.keep_at(revision, target.owner(), key, output))
    };
    access.deliver(&state.pool, hold(response, slot)).await
}

/// Never cached: an export is a deliberate fresh read.
pub async fn export(
    access: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<RunBody>,
) -> Result<Response, AppError> {
    let target = Target::open(&state, &access.user, id).await?;
    target.require_sql()?;
    let values = target
        .checked_values(&state, &access, &body.filters)
        .await?;
    let slot = target.checked_slot(&state, &access, &values).await?;
    let output = target
        .execute(&state, &access.user, &values, Format::Csv)
        .await?;
    target.check_filters(&state, &access, &values).await?;
    access
        .deliver(&state.pool, hold(csv_response(id, output)?, slot))
        .await
}

pub(super) async fn checked_slot(
    state: &AppState,
    access: &BrowserAccess,
) -> Result<Slot, AppError> {
    let slot = state.slots.take().await?;
    access.recheck(&state.pool).await?;
    Ok(slot)
}

fn csv_response(widget_id: i64, output: Output) -> Result<Response, AppError> {
    let disposition = format!("attachment; filename=\"widget-{widget_id}.csv\"");
    query::csv_response(&disposition, output)
}

#[cfg(test)]
mod analytics_tests;

#[cfg(test)]
#[path = "widget_field_tests.rs"]
mod field_tests;

#[cfg(test)]
mod tests {
    use axum::http::{Method, StatusCode};
    use bi_store::models::Role;
    use serde_json::{Value, json};
    use sqlx::SqlitePool;

    #[cfg(feature = "live-db")]
    use tower::ServiceExt;

    use super::FilterValues;
    use crate::query::cache::Owner;
    use crate::test_support::{self, Sent, call, fixtures, signed_in};

    /// A widget running `sql` on a dashboard with a `city` text filter, in
    /// folder "A" of project "alpha". Returns the cache owner and folder id.
    async fn seed(pool: &SqlitePool, sql: &str, active: bool) -> (Owner, i64) {
        let project = fixtures::project(pool, "alpha", active).await;
        let folder = fixtures::folder(pool, "A", 0).await;
        let filters = vec![fixtures::text_filter("city")];
        let dashboard = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
        let widget = fixtures::sql_widget(pool, dashboard.id, project.id, sql).await;
        (
            Owner {
                widget_id: widget.id,
                dashboard_id: dashboard.id,
                project_id: project.id,
            },
            folder.id,
        )
    }

    async fn run(state: &crate::state::AppState, cookie: &str, widget: i64, body: Value) -> Sent {
        let uri = format!("/api/v1/widgets/{widget}/run");
        call(state, Method::POST, &uri, cookie, Some(body))
            .await
            .unwrap()
    }

    fn no_filters() -> Value {
        json!({ "filters": {} })
    }

    #[tokio::test]
    async fn a_viewer_without_the_folder_is_forbidden_and_nothing_runs() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (owner, _folder) = seed(&state.pool, "SELECT 1", true).await;
        let widget = owner.widget_id;
        let sent = run(&state, &cookie, widget, no_filters()).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({ "code": "forbidden" }));
        assert!(fixtures::query_logs(&state.pool).await.is_empty());

        let sent = run(&state, &cookie, 999, no_filters()).await;
        assert_eq!(sent.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn a_filter_the_dashboard_does_not_define_is_refused() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (owner, _folder) = seed(&state.pool, "SELECT 1", true).await;
        let widget = owner.widget_id;
        for body in [
            json!({ "filters": { "country": ["SA"] } }),
            json!({ "filters": {}, "extra": 1 }),
            json!({}),
        ] {
            let sent = run(&state, &cookie, widget, body).await;
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
            assert_eq!(sent.body, json!({ "code": "invalid_input" }));
        }
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }

    #[tokio::test]
    async fn a_write_is_blocked_and_logged() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (owner, folder) = seed(&state.pool, "DELETE FROM orders", true).await;
        let widget = owner.widget_id;
        fixtures::grant_folder(&state.pool, viewer.id, folder).await;
        let sent = run(&state, &cookie, widget, no_filters()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({ "code": "sql_not_select" }));
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!(
            logs,
            [fixtures::LogRow {
                user_id: Some(viewer.id),
                project_id: owner.project_id,
                widget_id: Some(widget),
                source: "dashboard".to_owned(),
                status: "blocked".to_owned(),
                error_code: Some("sql_not_select".to_owned()),
                row_count: 0,
            }]
        );
    }

    #[tokio::test]
    async fn an_engine_error_is_logged_with_its_code() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let sql = "SELECT 1 [[WHERE city = {{city}}]]";
        let (owner, _folder) = seed(&state.pool, sql, true).await;
        let widget = owner.widget_id;
        let sent = run(
            &state,
            &cookie,
            widget,
            json!({ "filters": { "city": ["x"] } }),
        )
        .await;
        assert_eq!(sent.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!(logs.len(), 1);
        assert_eq!(
            (logs[0].status.as_str(), logs[0].error_code.as_deref()),
            ("error", Some("source_not_configured"))
        );
    }

    #[tokio::test]
    async fn an_inactive_project_runs_nothing() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, viewer_cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (_admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (owner, folder) = seed(&state.pool, "SELECT 1", false).await;
        let widget = owner.widget_id;
        fixtures::grant_folder(&state.pool, viewer.id, folder).await;

        for cookie in [&viewer_cookie, &admin_cookie] {
            let sent = run(&state, cookie, widget, no_filters()).await;
            assert_eq!(sent.status, StatusCode::CONFLICT);
            assert_eq!(sent.body, json!({ "code": "project_inactive" }));
        }
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }

    #[test]
    fn a_cut_export_says_so_in_its_headers_and_the_file_starts_with_a_bom() {
        let limits = bi_engine::limits::Limits {
            max_rows: 1,
            max_bytes: 1024,
        };
        let mut writer = bi_engine::csv::CsvWriter::new(limits, ["n"]).unwrap();
        for n in [1, 2] {
            if writer.begin_row() {
                writer.cell(bi_engine::limits::Cell::Int(n));
                writer.end_row();
            }
        }
        let response = super::csv_response(7, writer.finish()).unwrap();
        let headers = response.headers();
        assert_eq!(headers["content-type"], "text/csv; charset=utf-8");
        assert_eq!(
            headers["content-disposition"],
            r#"attachment; filename="widget-7.csv""#
        );
        assert_eq!(headers["x-row-count"], "1");
        assert_eq!(headers["x-truncated"], "true");

        let whole = bi_engine::limits::Output {
            chunks: vec![b"\xEF\xBB\xBFn\r\n".to_vec()],
            rows: 0,
            truncated: false,
        };
        let response = super::csv_response(7, whole).unwrap();
        assert_eq!(response.headers()["x-row-count"], "0");
        assert!(response.headers().get("x-truncated").is_none());
    }

    #[tokio::test]
    async fn a_cut_export_body_is_data_only() {
        let limits = bi_engine::limits::Limits {
            max_rows: 1,
            max_bytes: 1024,
        };
        let mut writer = bi_engine::csv::CsvWriter::new(limits, ["name"]).unwrap();
        for name in ["أ", "ب"] {
            if writer.begin_row() {
                writer.cell(bi_engine::limits::Cell::Text(name));
                writer.end_row();
            }
        }
        let response = super::csv_response(7, writer.finish()).unwrap();
        let body = axum::body::to_bytes(response.into_body(), 1024)
            .await
            .unwrap();
        assert_eq!(&body[..], "\u{feff}name\r\nأ\r\n".as_bytes());
    }

    #[tokio::test]
    async fn an_export_checks_the_folder_and_is_logged_as_export() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (owner, folder) = seed(&state.pool, "SELECT 1", true).await;
        let widget = owner.widget_id;
        let uri = format!("/api/v1/widgets/{widget}/export.csv");
        let sent = call(&state, Method::POST, &uri, &cookie, Some(no_filters()))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);

        fixtures::grant_folder(&state.pool, viewer.id, folder).await;
        let sent = call(&state, Method::POST, &uri, &cookie, Some(no_filters()))
            .await
            .unwrap();
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!((logs.len(), logs[0].source.as_str()), (1, "export"));
    }

    /// Puts a result in the cache as if `widget` had run with `city`. The
    /// project's URL is never set, so a request that reaches the engine
    /// answers `source_not_configured` instead.
    async fn prefill(
        state: &crate::state::AppState,
        owner: Owner,
        city: &str,
    ) -> (i64, FilterValues) {
        let filters = FilterValues::from([("city".to_owned(), vec![city.to_owned()])]);
        prefill_values(state, owner, filters).await
    }

    async fn prefill_values(
        state: &crate::state::AppState,
        owner: Owner,
        filters: FilterValues,
    ) -> (i64, FilterValues) {
        let output = bi_engine::limits::Output {
            chunks: vec![br#"{"columns":["c"],"rows":[["cached"]],"truncated":false}"#.to_vec()],
            rows: 1,
            truncated: false,
        };
        test_support::warm_widget(state, owner, filters, output).await
    }

    fn city(value: &str) -> Value {
        json!({ "filters": { "city": [value] } })
    }

    #[tokio::test]
    async fn a_cached_result_does_not_reach_the_engine_and_is_not_logged() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (owner, _folder) = seed(&state.pool, "SELECT 1", true).await;
        let widget = owner.widget_id;
        prefill(&state, owner, "a").await;
        let sent = run(&state, &cookie, widget, city("a")).await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body["rows"], json!([["cached"]]));
        assert!(fixtures::query_logs(&state.pool).await.is_empty());

        // Other values are another key, so this one reaches the engine.
        let sent = run(&state, &cookie, widget, city("b")).await;
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    }

    #[tokio::test]
    async fn a_relative_date_is_a_date_before_the_cache_key() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(&state.pool, "alpha", true).await;
        let folder = fixtures::folder(&state.pool, "A", 0).await;
        let filters = vec![fixtures::date_filter("day"), fixtures::text_filter("city")];
        let dashboard = fixtures::dashboard_with_filters(&state.pool, folder.id, filters).await;
        let widget = fixtures::sql_widget(&state.pool, dashboard.id, project.id, "SELECT 1").await;

        let on = |relative: crate::dates::Relative| {
            relative.resolve(crate::dates::now(), state.config.utc_offset)
        };
        let key = |day: String| FilterValues::from([("day".to_owned(), vec![day])]);
        prefill_values(
            &state,
            Owner {
                widget_id: widget.id,
                dashboard_id: dashboard.id,
                project_id: project.id,
            },
            key(on(crate::dates::Relative::Day(0))),
        )
        .await;

        let sent = |value: &str| json!({ "filters": { "day": [value] } });
        let hit = run(&state, &cookie, widget.id, sent("@day:0")).await;
        assert_eq!(hit.body["rows"], json!([["cached"]]));
        // The words and the date are one key, and another day is another.
        let again = run(
            &state,
            &cookie,
            widget.id,
            sent(&on(crate::dates::Relative::Day(0))),
        )
        .await;
        assert_eq!(again.body["rows"], json!([["cached"]]));
        let other = run(&state, &cookie, widget.id, sent("@day:1")).await;
        assert_eq!(other.body, json!({ "code": "source_not_configured" }));

        // A relative value belongs to a date filter, and must be well formed.
        for body in [
            json!({ "filters": { "city": ["@day:0"] } }),
            sent("@day:367"),
            sent("@month_end:0"),
        ] {
            let refused = run(&state, &cookie, widget.id, body).await;
            assert_eq!(refused.status, StatusCode::UNPROCESSABLE_ENTITY);
            assert_eq!(refused.body, json!({ "code": "invalid_input" }));
        }
        let end = run(&state, &cookie, widget.id, sent("@month_end:1")).await;
        assert_eq!(end.body, json!({ "code": "source_not_configured" }));
    }

    #[tokio::test]
    async fn the_folder_check_comes_before_the_cache() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_viewer, cookie) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
            .await
            .unwrap();
        let (owner, _folder) = seed(&state.pool, "SELECT 1", true).await;
        let widget = owner.widget_id;
        prefill(&state, owner, "a").await;
        let sent = run(&state, &cookie, widget, city("a")).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn editing_the_widget_drops_its_cached_result() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let (owner, _folder) = seed(&state.pool, "SELECT 1", true).await;
        let widget = owner.widget_id;
        let (revision, key) = prefill(&state, owner, "a").await;
        assert!(state.cache.get_at(revision, widget, &key).is_some());
        let edit = json!({
            "title": "Query", "chart_type": "table", "sql_query": "SELECT 2",
            "visual_config": { "x": null, "y": [] }, "position": 0, "width": 2, "height": 2,
            "project_id": owner.project_id
        });
        let uri = format!("/api/v1/admin/widgets/{widget}");
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(edit))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        assert!(state.cache.get_at(revision, widget, &key).is_none());
        let sent = run(&state, &cookie, widget, city("a")).await;
        assert_eq!(sent.body, json!({ "code": "source_not_configured" }));
    }

    /// Needs `just test-db`: the result is the engine's output as is, and
    /// its run is logged `ok` with the row count.
    #[cfg(feature = "live-db")]
    #[tokio::test]
    async fn a_live_run_returns_the_rows_and_logs_them() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::live_project(&state.pool, 5000).await;
        let folder = fixtures::folder(&state.pool, "A", 0).await;
        let mut filter = fixtures::text_filter("max");
        filter.kind = bi_store::json_fields::FilterKind::Number;
        let dashboard =
            fixtures::dashboard_with_filters(&state.pool, folder.id, vec![filter]).await;
        let sql = "SELECT n FROM numbers WHERE n <= {{max}} ORDER BY n";
        let widget = fixtures::sql_widget(&state.pool, dashboard.id, project.id, sql).await;

        let sent = run(
            &state,
            &cookie,
            widget.id,
            json!({ "filters": { "max": ["3"] } }),
        )
        .await;
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(
            sent.body,
            json!({ "columns": ["n"], "rows": [[1], [2], [3]], "truncated": false })
        );
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!((logs[0].status.as_str(), logs[0].row_count), ("ok", 3));

        // The same values again come from the cache: same body, no new row.
        let again = run(
            &state,
            &cookie,
            widget.id,
            json!({ "filters": { "max": ["3"] } }),
        )
        .await;
        assert_eq!(again.body, sent.body);
        assert_eq!(fixtures::query_logs(&state.pool).await.len(), 1);
    }

    /// Needs `just test-db`: an export past `max_rows` is cut, says so in its
    /// headers, and the file holds the BOM, the header line and the rows only.
    #[cfg(feature = "live-db")]
    #[tokio::test]
    async fn a_live_export_past_max_rows_is_cut() {
        let (_dir, state) = test_support::state().await.unwrap();
        let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::live_project(&state.pool, 2).await;
        let folder = fixtures::folder(&state.pool, "A", 0).await;
        let dashboard = fixtures::dashboard(&state.pool, folder.id, "D").await;
        let sql = "SELECT n FROM numbers ORDER BY n";
        let widget = fixtures::sql_widget(&state.pool, dashboard.id, project.id, sql).await;

        let uri = format!("/api/v1/widgets/{}/export.csv", widget.id);
        let request =
            test_support::api_request(Method::POST, &uri, Some(&cookie), Some(no_filters()));
        let response = crate::routes::router(state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()["x-truncated"], "true");
        assert_eq!(response.headers()["x-row-count"], "2");
        let body = axum::body::to_bytes(response.into_body(), 1024)
            .await
            .unwrap();
        assert_eq!(&body[..], b"\xEF\xBB\xBFn\r\n1\r\n2\r\n");
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!(
            (logs[0].source.as_str(), logs[0].status.as_str()),
            ("export", "truncated")
        );
    }
}
