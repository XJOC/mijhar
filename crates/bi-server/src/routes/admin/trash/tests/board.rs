//! A dashboard with everything that can point at it, every route that reads or
//! writes it by an id, and what the pages that show it answer.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters, VisualConfig};
use bi_store::models::{ChartType, Role};
use bi_store::repos::alerts::{self, AlertInput, Frequency, Op, Repeat};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::reports::{RunStatus, RunTrigger};
use bi_store::repos::tabs;
use bi_store::repos::widgets::{self, WidgetInput};
use serde_json::{Value, json};

use crate::test_support::reports::{Db, World, at, world};
use crate::test_support::{Sent, api_request, call, fixtures, send, signed_in};

pub(super) const DUE: &str = "2026-12-13 08:00:00";

pub(super) struct Board {
    pub w: World,
    pub dashboard: i64,
    pub card: i64,
    pub question: i64,
    pub first_tab: i64,
    pub token: String,
    pub report: i64,
    pub run: i64,
    pub alert: i64,
    /// The recipient of the report and the alert.
    pub viewer: String,
}

/// A dashboard with a filter whose values come from a query, a card with rows
/// behind its marks, a saved question's card, two tabs, the admin's favorite,
/// a public link, a report with a past run and an alert, both due at `DUE`.
pub(super) async fn board() -> Board {
    let w = world(Db::Unconfigured, 0).await;
    let pool = &w.state.pool;
    let (viewer, cookie) = signed_in(pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, viewer.id, w.folder).await;
    let (dashboard, card, question) = cards(&w).await;
    let first_tab = tabs::list(&w.state.pool, dashboard).await.unwrap()[0].id;
    let token = shared(&w, dashboard).await;
    let (report, run) = reported(&w, dashboard, viewer.id).await;
    let alert = watched(&w, card, viewer.id).await;
    ran(&w, card).await;
    Board {
        w,
        dashboard,
        card,
        question,
        first_tab,
        token,
        report,
        run,
        alert,
        viewer: cookie,
    }
}

/// The dashboard, its card with rows, and the saved question on it.
async fn cards(w: &World) -> (i64, i64, i64) {
    let pool = &w.state.pool;
    let filters = vec![fixtures::values_filter("city", w.project.id, "SELECT 'a'")];
    let dashboard = w.dashboard(filters).await.id;
    let card = fixtures::rows_widget(pool, dashboard, w.project.id, "SELECT 1 AS v", "SELECT 1")
        .await
        .id;
    let saved = QuestionInput {
        folder_id: w.folder,
        project_id: w.project.id,
        title: "Saved".to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 2".to_owned(),
        builder: None,
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: Vec::new(),
    };
    let question = questions::create(pool, &saved).await.unwrap().id;
    let placed = WidgetInput::placing(question, None, 1, 2, 2);
    widgets::create(pool, dashboard, &placed).await.unwrap();
    tabs::add(pool, dashboard, "Second", Some("First"))
        .await
        .unwrap();
    (dashboard, card, question)
}

/// The admin's favorite and a public link; returns the link's token.
async fn shared(w: &World, dashboard: i64) -> String {
    let favorite = format!("/api/v1/me/favorites/{dashboard}");
    let sent = request(w, Method::PUT, &favorite, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT);
    let links = format!("/api/v1/admin/dashboards/{dashboard}/public-links");
    let sent = request(w, Method::POST, &links, Some(json!({ "filters": {} }))).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    let token = sent.body["token"].as_str().unwrap().to_owned();
    // Opened once, so the link's last opening reads the same from then on.
    let page = visit(w, Method::GET, &format!("/api/v1/public/{token}")).await;
    assert_eq!(page.status, StatusCode::OK, "{}", page.body);
    token
}

async fn reported(w: &World, dashboard: i64, recipient: i64) -> (i64, i64) {
    let report = w
        .report(dashboard, DUE, |input| input.recipients = vec![recipient])
        .await
        .id;
    let run = w
        .open_run(report, RunTrigger::Manual, "2026-12-01 08:00:00")
        .await;
    w.close_run(run, RunStatus::Sent, "2026-12-01 08:00:10")
        .await;
    (report, run)
}

async fn watched(w: &World, card: i64, recipient: i64) -> i64 {
    let input = AlertInput {
        widget_id: card,
        name: "Watched".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: at(DUE),
        recipients: vec![recipient],
    };
    alerts::create(&w.state.pool, &input, w.admin.id)
        .await
        .unwrap()
        .id
}

/// One run of the card in the query log.
async fn ran(w: &World, card: i64) {
    sqlx::query(
        "INSERT INTO query_logs (project_id, widget_id, source, duration_ms, status) \
         VALUES (?, ?, 'dashboard', 5, 'ok')",
    )
    .bind(w.project.id)
    .bind(card)
    .execute(&w.state.pool)
    .await
    .unwrap();
}

/// A request of the admin's.
pub(super) async fn request(w: &World, method: Method, uri: &str, body: Option<Value>) -> Sent {
    call(&w.state, method, uri, &w.admin_cookie, body)
        .await
        .unwrap()
}

/// A request with no session, as a visitor of a public link sends it.
pub(super) async fn visit(w: &World, method: Method, uri: &str) -> Sent {
    send(&w.state, api_request(method, uri, None, None))
        .await
        .unwrap()
}

pub(super) async fn trash(b: &Board) {
    let uri = format!("/api/v1/admin/dashboards/{}", b.dashboard);
    let sent = request(&b.w, Method::DELETE, &uri, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT, "{}", sent.body);
}

pub(super) async fn restore(b: &Board) {
    let uri = format!("/api/v1/admin/trash/dashboard/{}/restore", b.dashboard);
    let sent = request(&b.w, Method::POST, &uri, None).await;
    assert_eq!(sent.status, StatusCode::NO_CONTENT, "{}", sent.body);
}

/// What the pages that show the dashboard answer.
pub(super) async fn shown(b: &Board) -> Vec<(String, Value)> {
    let mut out = Vec::new();
    // The dashboard first: opening it writes the recent view.
    for uri in [
        format!("/api/v1/dashboards/{}", b.dashboard),
        "/api/v1/workspace/tree".to_owned(),
        "/api/v1/search/index".to_owned(),
        "/api/v1/admin/public-links".to_owned(),
        "/api/v1/admin/schedules".to_owned(),
        "/api/v1/admin/alerts".to_owned(),
        "/api/v1/admin/query-logs".to_owned(),
        format!("/api/v1/admin/schedules/{}", b.report),
        format!("/api/v1/admin/alerts/{}", b.alert),
    ] {
        let sent = request(&b.w, Method::GET, &uri, None).await;
        assert_eq!(sent.status, StatusCode::OK, "{uri}: {}", sent.body);
        out.push((uri, sent.body));
    }
    let page = format!("/api/v1/public/{}", b.token);
    let sent = visit(&b.w, Method::GET, &page).await;
    assert_eq!(sent.status, StatusCode::OK, "{}", sent.body);
    out.push((page, sent.body));
    out
}

/// Every route that reads or runs the dashboard, its report or its alert by an
/// id, with a body that would pass.
pub(super) fn reads_by_id(b: &Board) -> Vec<(Method, String, Option<Value>)> {
    let (d, card, report, alert, run) = (b.dashboard, b.card, b.report, b.alert, b.run);
    let none = json!({ "filters": {} });
    let rows = json!({ "filters": {}, "by": { "column": "v", "value": "1" } });
    let whole = json!({ "filters": {}, "tab_id": b.first_tab });
    let get = |path: String| (Method::GET, format!("/api/v1/{path}"), None);
    let post = |path: String, body| (Method::POST, format!("/api/v1/{path}"), body);
    vec![
        get(format!("dashboards/{d}")),
        post(format!("widgets/{card}/run"), Some(none.clone())),
        post(format!("widgets/{card}/export.csv"), Some(none.clone())),
        post(format!("widgets/{card}/export.xlsx"), Some(none)),
        post(format!("widgets/{card}/rows"), Some(rows.clone())),
        post(format!("widgets/{card}/rows.csv"), Some(rows)),
        post(format!("dashboards/{d}/export.xlsx"), Some(whole)),
        get(format!("dashboards/{d}/filters/city/values")),
        get(format!("admin/schedules/{report}")),
        get(format!("admin/schedules/{report}/runs/{run}/html")),
        post(format!("admin/schedules/{report}/send"), None),
        get(format!("admin/alerts/{alert}")),
        post(format!("admin/alerts/{alert}/check"), None),
    ]
}

/// A report's and an alert's body for `dashboard` and `widget`.
pub(super) fn mailed(b: &Board, dashboard: i64, widget: i64) -> (Value, Value) {
    let report = json!({
        "dashboard_id": dashboard, "name": "n", "cadence": "weekly", "weekdays": [0],
        "month_day": null, "hour": 8, "filters": {}, "hidden_widgets": [],
        "recipients": [b.w.admin.id]
    });
    let alert = json!({
        "widget_id": widget, "name": "n", "value": {}, "op": "rows", "limit": null,
        "filters": {}, "frequency": "hourly", "hour": null, "repeat": "once",
        "recipients": [b.w.admin.id]
    });
    (report, alert)
}

/// The writes of the dashboard, its tabs, its report, its alert and what the
/// admin keeps of it.
pub(super) fn writes_by_id(b: &Board) -> Vec<(Method, String, Option<Value>)> {
    let (d, tab) = (b.dashboard, b.first_tab);
    let (report, alert) = mailed(b, d, b.card);
    let dashboard = json!({
        "folder_id": b.w.folder, "title": "t", "description": "", "filters": []
    });
    let renamed = json!({ "name": "x", "position": 0 });
    let places = json!({ "tab_id": tab, "widgets": [] });
    let at = |method, path: String, body| (method, format!("/api/v1/{path}"), body);
    vec![
        at(
            Method::PUT,
            format!("admin/schedules/{}", b.report),
            Some(report),
        ),
        at(
            Method::PUT,
            format!("admin/alerts/{}", b.alert),
            Some(alert),
        ),
        at(
            Method::PUT,
            format!("admin/dashboards/{d}"),
            Some(dashboard),
        ),
        at(Method::DELETE, format!("admin/dashboards/{d}"), None),
        at(
            Method::POST,
            format!("admin/dashboards/{d}/tabs"),
            Some(json!({ "name": "x" })),
        ),
        at(Method::PUT, format!("admin/tabs/{tab}"), Some(renamed)),
        at(Method::DELETE, format!("admin/tabs/{tab}"), None),
        at(
            Method::PUT,
            format!("admin/dashboards/{d}/arrangement"),
            Some(places),
        ),
        at(
            Method::POST,
            format!("admin/dashboards/{d}/public-links"),
            Some(json!({ "filters": {} })),
        ),
        at(Method::PUT, format!("me/favorites/{d}"), None),
    ]
}

/// The writes of its cards.
pub(super) fn card_writes_by_id(b: &Board) -> Vec<(Method, String, Option<Value>)> {
    let (d, card, tab) = (b.dashboard, b.card, b.first_tab);
    let content = json!({
        "title": "t", "chart_type": "table", "sql_query": "SELECT 1",
        "visual_config": { "x": null, "y": [] }, "position": 0, "width": 2, "height": 2,
        "project_id": b.w.project.id, "tab_id": tab
    });
    let mut own = content.clone();
    own["dashboard_id"] = json!(d);
    let placement = json!({
        "dashboard_id": d, "question_id": b.question, "tab_id": tab,
        "position": 3, "width": 2, "height": 2
    });
    let folder = json!({ "folder_id": b.w.folder });
    let at = |method, path: String, body| (method, format!("/api/v1/{path}"), body);
    vec![
        at(Method::POST, "admin/widgets".to_owned(), Some(own)),
        at(Method::POST, "admin/widgets".to_owned(), Some(placement)),
        at(Method::PUT, format!("admin/widgets/{card}"), Some(content)),
        at(Method::DELETE, format!("admin/widgets/{card}"), None),
        at(
            Method::POST,
            format!("admin/widgets/{card}/question"),
            Some(folder),
        ),
    ]
}
