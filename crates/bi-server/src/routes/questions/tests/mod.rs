//! Saved questions, asked through the router.
//!
//! Project "Retail" holds "Boards", with the dashboards `a` and `b`, and
//! "Library" for questions. `viewer` sees "Boards" alone. The database
//! `sales` has no URL, so a run that passes every check answers
//! `source_not_configured`.

mod boards;
mod crud;
mod runs;

use axum::http::{Method, StatusCode};
use bi_store::json_fields::DashboardFilter;
use bi_store::models::{Role, Widget};
use bi_store::repos::dashboards::{self, DashboardInput};
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};

struct World {
    _dir: tempfile::TempDir,
    state: AppState,
    admin: String,
    admin_id: i64,
    viewer: String,
    sales: i64,
    boards: i64,
    library: i64,
    a: i64,
    b: i64,
}

async fn world() -> World {
    let (dir, mut state) = test_support::state().await.unwrap();
    let exports = dir.path().join("exports");
    std::fs::create_dir(&exports).unwrap();
    state.exports = crate::query::exports::Exports::new(exports);
    let pool = &state.pool;
    let (admin_user, admin) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let sales = fixtures::project(pool, "sales", true).await.id;
    let root = fixtures::folder(pool, "Retail", 0).await.id;
    let boards = fixtures::subfolder(pool, root, "Boards", 0).await.id;
    let library = fixtures::subfolder(pool, root, "Library", 1).await.id;
    let a = fixtures::dashboard(pool, boards, "A").await.id;
    let b = fixtures::dashboard(pool, boards, "B").await.id;
    let (seeing, viewer) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, seeing.id, boards).await;
    World {
        _dir: dir,
        state,
        admin,
        admin_id: admin_user.id,
        viewer,
        sales,
        boards,
        library,
        a,
        b,
    }
}

impl World {
    async fn send(&self, cookie: &str, method: Method, uri: &str, body: Option<Value>) -> Sent {
        call(&self.state, method, uri, cookie, body).await.unwrap()
    }

    async fn get(&self, uri: &str) -> Value {
        let sent = self.send(&self.admin, Method::GET, uri, None).await;
        assert_eq!(sent.status, StatusCode::OK, "{uri}: {sent:?}");
        sent.body
    }

    /// The body of `POST /admin/questions`, in "Library" on `sales`.
    fn body(&self, title: &str, sql: &str) -> Value {
        json!({
            "folder_id": self.library, "title": title, "chart_type": "table",
            "project_id": self.sales, "sql_query": sql,
            "visual_config": { "x": null, "y": [] }, "filters": []
        })
    }

    async fn make(&self, body: Value) -> i64 {
        let uri = "/api/v1/admin/questions";
        let sent = self.send(&self.admin, Method::POST, uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
        sent.body["id"].as_i64().unwrap()
    }

    async fn change(&self, question: i64, body: Value) {
        let uri = format!("/api/v1/admin/questions/{question}");
        let sent = self.send(&self.admin, Method::PUT, &uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    }

    /// Puts the question on the dashboard and returns the card's id.
    async fn place(&self, dashboard: i64, question: i64) -> i64 {
        let body = placing(dashboard, question);
        let uri = "/api/v1/admin/widgets";
        let sent = self.send(&self.admin, Method::POST, uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
        sent.body["id"].as_i64().unwrap()
    }

    /// A SQL card with content of its own.
    async fn card(&self, dashboard: i64, sql: &str) -> Widget {
        fixtures::sql_widget(&self.state.pool, dashboard, self.sales, sql).await
    }

    async fn run(&self, card: i64, filters: Value) -> Sent {
        let uri = format!("/api/v1/widgets/{card}/run");
        let body = json!({ "filters": filters });
        self.send(&self.admin, Method::POST, &uri, Some(body)).await
    }

    async fn filters_of(&self, dashboard: i64) -> Vec<DashboardFilter> {
        dashboards::get(&self.state.pool, dashboard)
            .await
            .unwrap()
            .filters
    }

    async fn give_filters(&self, dashboard: i64, filters: Vec<DashboardFilter>) {
        let input = DashboardInput {
            title: "A".to_owned(),
            description: String::new(),
            filters,
        };
        dashboards::update(&self.state.pool, dashboard, self.boards, &input)
            .await
            .unwrap();
    }

    /// The ids of the questions there are, saved and not.
    async fn questions(&self) -> Vec<i64> {
        sqlx::query_scalar("SELECT id FROM questions ORDER BY id")
            .fetch_all(&self.state.pool)
            .await
            .unwrap()
    }
}

fn placing(dashboard: i64, question: i64) -> Value {
    json!({
        "dashboard_id": dashboard, "question_id": question, "tab_id": null,
        "position": 0, "width": 2, "height": 2
    })
}

/// A text filter as the question and dashboard routes take it.
fn filter(name: &str) -> Value {
    json!({ "name": name, "label": name, "kind": "text", "multiple": false, "allowed_values": [] })
}

fn assert_code(sent: &Sent, status: StatusCode, code: &str, what: &str) {
    assert_eq!(sent.status, status, "{what}: {sent:?}");
    assert_eq!(sent.body, json!({ "code": code }), "{what}");
}
