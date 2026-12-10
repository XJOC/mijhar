//! A small organization and the runs of its log, for the query-log tests.

use axum::http::{Method, StatusCode};
use bi_store::models::{Role, User, Widget};
use serde_json::Value;
use sqlx::types::chrono::NaiveDateTime;
use tempfile::TempDir;

use crate::dates;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

pub const HOUR: i64 = 3_600;
pub const DAY: i64 = 24 * HOUR;

/// Databases "alpha" and "beta" (both with a 10 s timeout), the cards
/// "Revenue" of alpha and "Orders" of beta on the dashboard "Month" in the
/// folder "Sales", an admin to ask with and two people who ran things.
pub struct World {
    pub state: AppState,
    pub admin: String,
    pub alpha: i64,
    pub beta: i64,
    pub revenue: Widget,
    pub orders: Widget,
    pub dashboard: i64,
    pub sara: User,
    pub omar: User,
    /// The time the runs are counted back from.
    pub now: NaiveDateTime,
    _dir: TempDir,
}

pub async fn world() -> World {
    let (dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_me, admin) = signed_in(pool, "admin@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (sara, _) = signed_in(pool, "sara@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (omar, _) = signed_in(pool, "omar@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let alpha = fixtures::project(pool, "alpha", true).await.id;
    let beta = fixtures::project(pool, "beta", true).await.id;
    let root = fixtures::folder(pool, "Retail", 0).await;
    let folder = fixtures::subfolder(pool, root.id, "Sales", 0).await;
    let dashboard = fixtures::dashboard(pool, folder.id, "Month").await.id;
    let revenue = fixtures::widget(pool, dashboard, alpha, "Revenue", 0).await;
    let orders = fixtures::widget(pool, dashboard, beta, "Orders", 1).await;
    World {
        admin,
        alpha,
        beta,
        revenue,
        orders,
        dashboard,
        sara,
        omar,
        now: dates::now(),
        state,
        _dir: dir,
    }
}

/// One row of the log. `ago` is in seconds before `World::now`.
#[derive(Clone, Copy)]
pub struct Entry {
    pub user: Option<i64>,
    pub project: i64,
    pub widget: Option<i64>,
    pub source: &'static str,
    pub status: &'static str,
    pub code: Option<&'static str>,
    pub ms: i64,
    pub ago: i64,
}

impl World {
    /// A successful dashboard run of 100 ms on alpha, by nobody, of no card.
    pub fn run(&self, ago: i64) -> Entry {
        Entry {
            user: None,
            project: self.alpha,
            widget: None,
            source: "dashboard",
            status: "ok",
            code: None,
            ms: 100,
            ago,
        }
    }

    /// The same run, of the "Revenue" card.
    pub fn revenue_run(&self, ago: i64) -> Entry {
        Entry {
            widget: Some(self.revenue.id),
            ..self.run(ago)
        }
    }

    /// Writes the row and returns its id.
    pub async fn log(&self, entry: Entry) -> i64 {
        let at = dates::timestamp(dates::plus_seconds(self.now, -entry.ago));
        sqlx::query_scalar(
            "INSERT INTO query_logs (user_id, project_id, widget_id, source, duration_ms, \
             row_count, status, error_code, created_at) \
             VALUES (?, ?, ?, ?, ?, 7, ?, ?, ?) RETURNING id",
        )
        .bind(entry.user)
        .bind(entry.project)
        .bind(entry.widget)
        .bind(entry.source)
        .bind(entry.ms)
        .bind(entry.status)
        .bind(entry.code)
        .bind(at)
        .fetch_one(&self.state.pool)
        .await
        .unwrap()
    }

    /// `GET /api/v1/admin/query-logs{path}` as the admin.
    pub async fn get(&self, path: &str) -> Sent {
        let uri = format!("/api/v1/admin/query-logs{path}");
        call(&self.state, Method::GET, &uri, &self.admin, None)
            .await
            .unwrap()
    }

    /// The body of a request that must succeed.
    pub async fn ok(&self, path: &str) -> Value {
        let sent = self.get(path).await;
        assert_eq!(sent.status, StatusCode::OK, "{path}: {}", sent.body);
        sent.body
    }
}

/// The ids in a list of objects.
pub fn ids(list: &Value) -> Vec<i64> {
    list.as_array()
        .unwrap()
        .iter()
        .map(|item| item["id"].as_i64().unwrap())
        .collect()
}
