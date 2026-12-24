//! The reader follows a mark from a real result. No shared tables or seeded cache.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::DashboardFilter;
use bi_store::models::{Role, User};
use futures_util::StreamExt;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::state::AppState;
use crate::test_support::{self, Sent, api_request, call, fixtures, roles, signed_in};

#[tokio::test]
async fn a_live_mark_opens_shipping_only_while_the_reader_can_see_it() {
    let (_dir, state) = test_support::state().await.unwrap();
    let shop = Shop::new(&state).await;
    let mut page = shop.page(shop.source, &shop.reader).await;
    assert_eq!(page["widgets"][0]["id"], shop.orders);
    let visual = page["widgets"][0]["visual_config"].as_object_mut().unwrap();
    let link = visual.remove("board_link").unwrap();
    assert_eq!(link, shop.card["visual_config"]["board_link"]);

    let filters = json!({"order_month": ["2026-11"], "channel": ["web", "store"]});
    let orders = shop.run(shop.orders, &filters).await;
    assert_eq!(
        orders["rows"],
        json!([
            ["الرياض", 1200],
            ["جدة", 900],
            ["الدمام", 700],
            ["أبها", 500]
        ])
    );
    let click = mark(&orders, 1, &filters);
    let expected = json!({"delivery_city": ["جدة"], "purchase_month": ["2026-11"]});
    let mapped = shop.open(&click, expected).await;
    let destination = link["dashboard_id"].as_i64().unwrap();
    let target = shop.page(destination, &shop.reader).await;
    let title = target["title"].as_str().unwrap();
    assert_eq!(title, "متابعة الشحن");
    assert_eq!(target["widgets"][0]["id"], shop.shipping);
    // The click can read the city list. It must not run the destination card.
    let logs = fixtures::query_logs(&state.pool).await;
    assert_eq!(logs.len(), 2);
    assert_eq!(logs[0].widget_id, Some(shop.orders));
    assert_eq!((logs[1].widget_id, logs[1].row_count), (None, 3));
    assert!(logs.iter().all(|log| log.user_id == Some(shop.user.id)));
    shop.assert_shipping(&mapped, 810, 90).await;

    shop.revoke_during_delivery(&click, &mapped).await;
    // The complete source response must match the original minus just the link.
    let redacted = shop.page(shop.source, &shop.reader).await;
    assert_eq!(redacted, page);
    let response = redacted.to_string();
    for hidden in ["board_link", "delivery_city", "purchase_month", title] {
        assert!(!response.contains(hidden), "{hidden}");
    }
    let author = shop.page(shop.source, &shop.author).await;
    assert_eq!(author["widgets"][0]["visual_config"]["board_link"], link);
    let local = json!({"order_month": ["2026-11"], "city": [click["value"]]});
    let filtered = shop.run(shop.orders, &local).await;
    assert_eq!(filtered["rows"], json!([["جدة", 900]]));
}

#[tokio::test]
async fn a_click_needs_the_current_source_selection_and_the_live_delivery_list() {
    let (_dir, state) = test_support::state().await.unwrap();
    let shop = Shop::new(&state).await;
    let filters = json!({"order_month": ["2026-10"]});
    let orders = shop.run(shop.orders, &filters).await;
    assert_eq!(
        orders["rows"],
        json!([
            ["الرياض", 1080],
            ["جدة", 800],
            ["الدمام", 600],
            ["أبها", 400]
        ])
    );
    let click = mark(&orders, 1, &filters);
    let expected = json!({"delivery_city": ["جدة"], "purchase_month": ["2026-10"]});
    let mapped = shop.open(&click, expected).await;
    shop.assert_shipping(&mapped, 720, 80).await;

    // Abha really appeared but is not offered for delivery. Jeddah is offered,
    // but its old mark cannot prove a click after filtering to store orders.
    let store = json!({"order_month": ["2026-10"], "channel": ["store"]});
    for invalid in [mark(&orders, 3, &filters), mark(&orders, 1, &store)] {
        let sent = shop.post_link(&invalid).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(sent.body, json!({"code": "invalid_input"}));
    }
    let logs = fixtures::query_logs(&state.pool).await;
    let proof = logs.last().unwrap();
    assert_eq!((proof.widget_id, proof.row_count), (Some(shop.orders), 2));

    shop.stop_mapping_month().await;
    let city = shop.open(&click, json!({"delivery_city": ["جدة"]})).await;
    shop.assert_shipping(&city, 1530, 170).await;
    assert_eq!(shop.run(shop.orders, &filters).await, orders);
}

fn mark(result: &Value, row: usize, filters: &Value) -> Value {
    json!({
        "column": result["columns"][0],
        "value": result["rows"][row][0],
        "filters": filters
    })
}

// Both engines read the same eight groups without writing to the shared live database.
const SHIPMENTS: &str = "(
    SELECT '2026-10' AS ym, 'الرياض' AS city, 'store' AS sale_channel,
           960 AS delivered, 120 AS pending
    UNION ALL SELECT '2026-10', 'جدة', 'web', 720, 80
    UNION ALL SELECT '2026-10', 'الدمام', 'store', 540, 60
    UNION ALL SELECT '2026-10', 'أبها', 'web', 360, 40
    UNION ALL SELECT '2026-11', 'الرياض', 'store', 1080, 120
    UNION ALL SELECT '2026-11', 'جدة', 'web', 810, 90
    UNION ALL SELECT '2026-11', 'الدمام', 'store', 630, 70
    UNION ALL SELECT '2026-11', 'أبها', 'web', 450, 50
) AS shipments";

fn orders_card(project: i64, source: i64, target: i64) -> Value {
    let selection = "WHERE ym = {{order_month}}
                     [[AND sale_channel IN ({{channel}})]] [[AND city = {{city}}]]";
    let sql = format!(
        "SELECT city, CAST(SUM(delivered + pending) AS SIGNED) AS total FROM {SHIPMENTS}
         {selection} GROUP BY city ORDER BY total DESC"
    );
    json!({
        "dashboard_id": source, "project_id": project, "title": "Orders", "chart_type": "bar",
        "width": 2, "height": 2, "position": 0, "sql_query": sql,
        "visual_config": {"x": "city", "y": ["total"], "board_link": {
            "dashboard_id": target, "column": "city", "target": "delivery_city",
            "filters": [{"source": "order_month", "target": "purchase_month"}]
        }}
    })
}

fn shipping_card(project: i64, target: i64) -> Value {
    let selection = "WHERE city = {{delivery_city}} [[AND ym = {{purchase_month}}]]";
    let sql = format!(
        "SELECT CAST(SUM(delivered) AS SIGNED) AS delivered,
                CAST(SUM(pending) AS SIGNED) AS pending FROM {SHIPMENTS} {selection}"
    );
    json!({
        "dashboard_id": target, "project_id": project, "title": "Shipping", "chart_type": "table",
        "width": 2, "height": 2, "position": 0, "sql_query": sql,
        "visual_config": {"x": null, "y": []}
    })
}

const BOARDS: &str = "/api/v1/admin/dashboards";
const CARDS: &str = "/api/v1/admin/widgets";

async fn create(state: &AppState, author: &str, path: &str, body: Value) -> i64 {
    let sent = call(state, Method::POST, path, author, Some(body))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::CREATED, "{path}: {sent:?}");
    sent.body["id"].as_i64().unwrap()
}

struct Shop<'a> {
    state: &'a AppState,
    author: String,
    reader: String,
    user: User,
    sales: i64,
    source: i64,
    target: i64,
    orders: i64,
    shipping: i64,
    card: Value,
}

impl<'a> Shop<'a> {
    async fn new(state: &'a AppState) -> Self {
        let pool = &state.pool;
        let (_, author) = signed_in(pool, "author@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::live_project(pool, 32).await.id;
        let root = fixtures::folder(pool, "Shop", 0).await.id;
        let sales = fixtures::subfolder(pool, root, "Sales", 0).await.id;
        let shipping_folder = fixtures::subfolder(pool, root, "Delivery", 1).await.id;
        let grants = [(sales, false), (shipping_folder, false)];
        let role = roles::role(pool, "Readers", &grants, &[]).await;
        let (user, reader) = roles::holder(pool, "reader@example.test", role).await;

        let single = |name| DashboardFilter {
            multiple: false,
            ..fixtures::text_filter(name)
        };
        let orders_board = json!({
            "folder_id": sales, "title": "Orders", "description": "",
            "filters": [single("order_month"), single("city"), fixtures::text_filter("channel")]
        });
        let source = create(state, &author, BOARDS, orders_board).await;
        let cities = format!("SELECT DISTINCT city FROM {SHIPMENTS} WHERE city <> 'أبها'");
        let delivery = DashboardFilter {
            multiple: false,
            default_values: vec!["الرياض".into()],
            ..fixtures::values_filter("delivery_city", project, &cities)
        };
        let shipping_board = json!({
            "folder_id": shipping_folder, "title": "متابعة الشحن", "description": "",
            "filters": [delivery, single("purchase_month")]
        });
        let target = create(state, &author, BOARDS, shipping_board).await;
        let shipping = create(state, &author, CARDS, shipping_card(project, target)).await;
        let card = orders_card(project, source, target);
        let orders = create(state, &author, CARDS, card.clone()).await;
        Self {
            state,
            author,
            reader,
            user,
            sales,
            source,
            target,
            orders,
            shipping,
            card,
        }
    }

    async fn page(&self, id: i64, cookie: &str) -> Value {
        let uri = format!("/api/v1/dashboards/{id}");
        let sent = call(self.state, Method::GET, &uri, cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        sent.body
    }

    async fn run(&self, id: i64, filters: &Value) -> Value {
        let uri = format!("/api/v1/widgets/{id}/run");
        let body = json!({"filters": filters});
        let sent = call(self.state, Method::POST, &uri, &self.reader, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        assert_eq!(sent.body["truncated"], json!(false));
        sent.body
    }

    async fn post_link(&self, click: &Value) -> Sent {
        let uri = format!("/api/v1/widgets/{}/board-link", self.orders);
        let body = Some(click.clone());
        call(self.state, Method::POST, &uri, &self.reader, body)
            .await
            .unwrap()
    }

    async fn open(&self, click: &Value, expected: Value) -> Value {
        let mut sent = self.post_link(click).await;
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        assert_eq!(
            sent.body,
            json!({"dashboard_id": self.target, "filters": expected})
        );
        sent.body["filters"].take()
    }

    async fn assert_shipping(&self, filters: &Value, delivered: i64, pending: i64) {
        let result = self.run(self.shipping, filters).await;
        assert_eq!(result["columns"], json!(["delivered", "pending"]));
        assert_eq!(result["rows"], json!([[delivered, pending]]));
    }

    async fn stop_mapping_month(&self) {
        let uri = format!("{CARDS}/{}", self.orders);
        let mut update = self.card.clone();
        update.as_object_mut().unwrap().remove("dashboard_id");
        update["visual_config"]["board_link"]["filters"] = json!([]);
        let sent = call(self.state, Method::PUT, &uri, &self.author, Some(update))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    }

    async fn revoke_during_delivery(&self, click: &Value, mapped: &Value) {
        let pool = &self.state.pool;
        let before = fixtures::query_logs(pool).await;
        let run = format!("/api/v1/widgets/{}/run", self.shipping);
        let body = json!({"filters": mapped});
        let request = api_request(Method::POST, &run, Some(&self.reader), Some(body.clone()));
        let response = crate::routes::router(self.state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        // A cached shipping result has passed authorization, but no bytes have left yet.
        let role = format!("/api/v1/admin/roles/{}", self.user.role_id);
        let grants = json!({
            "name": "Readers", "databases": [],
            "folders": [{"folder_id": self.sales, "can_build": false}]
        });
        let saved = call(self.state, Method::PUT, &role, &self.author, Some(grants))
            .await
            .unwrap();
        assert_eq!(saved.status, StatusCode::OK, "{saved:?}");
        let mut data = response.into_body().into_data_stream();
        assert!(matches!(data.next().await, Some(Err(_))));

        let denied = self.post_link(click).await;
        assert_eq!(denied.status, StatusCode::NOT_FOUND);
        assert_eq!(denied.body, json!({"code": "not_found"}));
        let board = format!("/api/v1/dashboards/{}", self.target);
        let cities = format!("{board}/filters/delivery_city/values");
        for (method, uri, payload) in [
            (Method::GET, format!("{board}?peek=1"), None),
            (Method::GET, board, None),
            (Method::GET, cities, None),
            (Method::POST, run, Some(body)),
        ] {
            let sent = call(self.state, method, &uri, &self.reader, payload)
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::FORBIDDEN, "{uri}");
            assert_eq!(sent.body, json!({"code": "forbidden"}));
        }
        assert_eq!(fixtures::query_logs(pool).await, before);
    }
}
