//! The build routes of a written role (rule 16 of section 7), asked as the
//! people who may and may not use them ask.
//!
//! Folder "Retail" holds "Sales", which holds "Shops", and "People" beside
//! "Sales". Each has one dashboard. The role of `builder` views all of
//! "Retail", builds in "Sales" and uses the database `sales`, not `hr`.
//! `reader` holds a role that views "Retail" and no more, and `viewer` one
//! of their own that views it too.

mod access;
mod builder_grants;
mod cards;
mod databases;
mod field_access;
mod folders;
mod guards;
mod locks;
mod preview;
mod question_locks;
mod question_writes;
mod questions;
mod sql;
mod sql_used;
mod views;

use axum::http::Method;
use bi_store::json_fields::{DashboardFilter, ValuesQuery, VisualConfig};
use bi_store::models::{ChartType, Role, Widget};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::widgets::{self, WidgetInput};
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, roles, signed_in};

struct World {
    _dir: tempfile::TempDir,
    state: AppState,
    admin: String,
    admin_id: i64,
    viewer: String,
    reader: String,
    builder: String,
    builder_role: i64,
    root: i64,
    sales_folder: i64,
    shops: i64,
    people: i64,
    /// The database the builder uses.
    sales: i64,
    /// The one they do not.
    hr: i64,
    on_root: i64,
    on_sales: i64,
    on_shops: i64,
    on_people: i64,
}

async fn world() -> World {
    let (dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (admin_user, admin) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
    let sales = fixtures::project(pool, "sales", true).await.id;
    let hr = fixtures::project(pool, "hr", true).await.id;
    let root = fixtures::folder(pool, "Retail", 0).await.id;
    let sales_folder = fixtures::subfolder(pool, root, "Sales", 0).await.id;
    let shops = fixtures::subfolder(pool, sales_folder, "Shops", 0).await.id;
    let people = fixtures::subfolder(pool, root, "People", 1).await.id;
    let mut boards = Vec::new();
    for folder in [root, sales_folder, shops, people] {
        boards.push(fixtures::dashboard(pool, folder, "Board").await.id);
    }

    let (own, viewer) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, own.id, root).await;
    let reading = roles::role(pool, "Readers", &[(root, false)], &[]).await;
    let (_, reader) = roles::holder(pool, "r@x.com", reading).await;
    let grants = [(root, false), (sales_folder, true)];
    let builder_role = roles::role(pool, "Builders", &grants, &[sales]).await;
    let (_, builder) = roles::holder(pool, "b@x.com", builder_role).await;

    World {
        _dir: dir,
        state,
        admin,
        admin_id: admin_user.id,
        viewer,
        reader,
        builder,
        builder_role,
        root,
        sales_folder,
        shops,
        people,
        sales,
        hr,
        on_root: boards[0],
        on_sales: boards[1],
        on_shops: boards[2],
        on_people: boards[3],
    }
}

impl World {
    async fn send(&self, cookie: &str, method: Method, uri: &str, body: Option<Value>) -> Sent {
        call(&self.state, method, uri, cookie, body).await.unwrap()
    }

    async fn builds(&self, method: Method, uri: &str, body: Option<Value>) -> Sent {
        self.send(&self.builder, method, uri, body).await
    }

    /// The builder's role uses `hr` as well as `sales`.
    async fn browses_hr(&self) {
        let role = json!({
            "name": "Builders",
            "folders": [
                { "folder_id": self.root, "can_build": false },
                { "folder_id": self.sales_folder, "can_build": true }
            ],
            "databases": [{ "project_id": self.sales }, { "project_id": self.hr }],
        });
        let uri = format!("/api/v1/admin/roles/{}", self.builder_role);
        let sent = self.send(&self.admin, Method::PUT, &uri, Some(role)).await;
        assert!(sent.status.is_success(), "{sent:?}");
    }

    /// A SQL card the admin wrote on database `hr`, with a rows source.
    async fn sql_card(&self, dashboard: i64) -> Widget {
        let sql = "SELECT secret FROM salaries";
        let rows = "SELECT secret_rows FROM salaries";
        fixtures::rows_widget(&self.state.pool, dashboard, self.hr, sql, rows).await
    }

    /// A builder card on `database` whose stored SQL the admin then edited by
    /// hand, so keeping it can be told from writing it again.
    async fn question_card(&self, dashboard: i64, database: i64, def: Value) -> Widget {
        let input = WidgetInput {
            question_id: None,
            tab_id: None,
            title: "Orders".to_owned(),
            chart_type: ChartType::Table,
            sql_query: "SELECT hand_written".to_owned(),
            body: None,
            visual_config: VisualConfig::default(),
            rows_sql: Some("SELECT admin_rows".to_owned()),
            position: 0,
            width: 2,
            height: 2,
            project_id: Some(database),
            builder: Some(serde_json::from_value(def).unwrap()),
        };
        widgets::create(&self.state.pool, dashboard, &input)
            .await
            .unwrap()
    }

    /// `question_card` of `question` with no rows source, as a builder's own
    /// card has none.
    async fn plain_card(&self, dashboard: i64, database: i64) -> Widget {
        let card = self.question_card(dashboard, database, question()).await;
        let id = card.id;
        let input = WidgetInput {
            rows_sql: None,
            ..fixtures::input_of(card)
        };
        widgets::update(&self.state.pool, id, &input).await.unwrap()
    }

    async fn text_card(&self, dashboard: i64) -> Widget {
        let pool = &self.state.pool;
        test_support::cards::widget_of(pool, dashboard, self.sales, ChartType::Text).await
    }

    async fn stored(&self, id: i64) -> Widget {
        widgets::get_with_builder(&self.state.pool, id)
            .await
            .unwrap()
            .widget
    }

    /// Everything the cards of a dashboard hold that a database would run.
    async fn written(&self, dashboard: i64) -> String {
        let cards = widgets::list_with_builder(&self.state.pool, dashboard)
            .await
            .unwrap();
        let board = dashboards::get(&self.state.pool, dashboard).await.unwrap();
        let held: Vec<_> = cards
            .iter()
            .map(|card| (&card.sql_query, &card.rows_sql, &card.builder))
            .collect();
        format!("{held:?}{:?}", board.filters)
    }

    /// The dashboard gets a filter whose values come from the admin's SQL on
    /// `hr`.
    async fn queried_filter(&self, dashboard: i64) {
        let filter = DashboardFilter {
            values_query: Some(ValuesQuery {
                project_id: self.hr,
                sql: "SELECT names FROM salaries".to_owned(),
            }),
            depends_on: None,
            ..fixtures::text_filter("city")
        };
        let folder = dashboards::get(&self.state.pool, dashboard)
            .await
            .unwrap()
            .folder_id;
        let input = DashboardInput {
            title: "Board".to_owned(),
            description: String::new(),
            filters: vec![filter],
        };
        dashboards::update(&self.state.pool, dashboard, folder, &input)
            .await
            .unwrap();
    }
}

/// A count of the rows of `orders`: a question with no computed column.
fn question() -> Value {
    json!({
        "version": 1, "table": "orders", "joins": [], "computed": [], "conditions": [],
        "measures": [{ "fn": "count", "as": "total" }], "breakdowns": [], "columns": [],
        "sort": [], "limit": null
    })
}

/// The SQL the server writes for `question`.
const QUESTION_SQL: &str = "SELECT COUNT(*) AS `total`\nFROM `orders`";

/// `question` listing a computed column.
fn with_computed(expr: &str) -> Value {
    let mut def = question();
    def["measures"] = json!([]);
    def["computed"] = json!([{ "name": "double", "expr": expr, "type": "number" }]);
    def["columns"] = json!([{ "computed": "double" }]);
    def
}

/// The body of `PUT /admin/widgets/:id`.
fn card_body(database: i64, builder: Value) -> Value {
    json!({
        "title": "Orders", "chart_type": "table", "sql_query": "",
        "visual_config": { "x": null, "y": [] }, "position": 0, "width": 2, "height": 2,
        "project_id": database, "tab_id": null, "body": null, "rows_sql": null,
        "builder": builder
    })
}

/// The body of `POST /admin/widgets`.
fn new_card(dashboard: i64, database: i64, builder: Value) -> Value {
    let mut body = card_body(database, builder);
    body["dashboard_id"] = json!(dashboard);
    body
}

fn text_body() -> Value {
    json!({
        "title": "", "chart_type": "text", "sql_query": "",
        "visual_config": { "x": null, "y": [] }, "position": 0, "width": 2, "height": 2,
        "project_id": null, "tab_id": null, "body": "Hello", "rows_sql": null, "builder": null
    })
}

fn board_body(folder: i64, filters: Value) -> Value {
    json!({ "folder_id": folder, "title": "Renamed", "description": "", "filters": filters })
}

fn filter(name: &str) -> Value {
    json!({
        "name": name, "label": name, "kind": "text", "multiple": true, "allowed_values": [],
        "values_query": null
    })
}

fn preview_body(builder: Value) -> Value {
    json!({ "builder": builder, "filters": [], "values": {} })
}

fn widget_uri(id: i64) -> String {
    format!("/api/v1/admin/widgets/{id}")
}

fn board_uri(id: i64) -> String {
    format!("/api/v1/admin/dashboards/{id}")
}

/// The body of `PUT /admin/dashboards/:id/arrangement` for a tab holding
/// `card` alone.
fn places(tab: i64, card: i64) -> Value {
    json!({ "tab_id": tab, "widgets": [{ "id": card, "col": 3, "row": 1, "width": 2, "height": 1 }] })
}

fn arrangement_uri(dashboard: i64) -> String {
    format!("/api/v1/admin/dashboards/{dashboard}/arrangement")
}

fn preview_uri(database: i64) -> String {
    format!("/api/v1/projects/{database}/preview-sql")
}

const WIDGETS: &str = "/api/v1/admin/widgets";
const BOARDS: &str = "/api/v1/admin/dashboards";
