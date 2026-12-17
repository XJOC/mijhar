use super::*;
use crate::test_support::api_request;
use axum::body::to_bytes;
use tower::ServiceExt;

#[tokio::test]
async fn only_confirmation_hides_the_board_and_revoke_narrows_one_live_session() {
    let live = Live::new().await;
    let board = format!("/api/v1/dashboards/{}?peek=1", live.board);
    live.read(&live.folder.cookie, &board, StatusCode::OK).await;
    live.check_catalog().await;
    let confirm = live.review().await;
    live.read(&live.folder.cookie, &board, StatusCode::OK).await;
    let revision = live.commit(confirm).await;
    for reader in [&live.folder, &live.sales, &live.matching] {
        live.read(&reader.cookie, &board, StatusCode::FORBIDDEN)
            .await;
    }
    live.read(&live.admin, &board, StatusCode::OK).await;
    live.read(
        &live.folder.cookie,
        &live.project_uri("schema"),
        StatusCode::FORBIDDEN,
    )
    .await;
    live.matching_outputs().await;
    live.outputs(
        &live.sales.cookie,
        "sort_by=amount&sort_dir=asc",
        &["city", "amount"],
        json!([["ألف", 50], ["باء", 70], ["ألف", 100]]),
        "ألف,50\r\nباء,70\r\nألف,100\r\n",
    )
    .await;

    let next = live.remove_amount(revision).await;
    live.assert_city(next).await;
    for path in ["rows?page=1&per_page=3&", "export.csv?"] {
        let uri = live.project_uri(&format!(
            "tables/sales_orders/{path}sort_by=amount&sort_dir=asc"
        ));
        live.read(&live.sales.cookie, &uri, StatusCode::FORBIDDEN)
            .await;
    }
    live.city_outputs().await;
    live.matching_outputs().await;
}

impl Live {
    async fn check_catalog(&self) {
        let catalog = self.get("/catalog").await;
        let table = catalog["tables"]
            .as_array()
            .unwrap()
            .iter()
            .find(|t| t["name"] == "sales_orders")
            .unwrap();
        assert!(
            table["columns"]
                .as_array()
                .unwrap()
                .iter()
                .any(|c| c["name"] == "amount" && c["column_type"].is_string())
        );
        assert!(table.get("rows").is_none());
    }

    pub(super) async fn city_outputs(&self) {
        self.outputs(
            &self.sales.cookie,
            "filter_col=city&filter_val=%D8%A3%D9%84%D9%81",
            &["city"],
            json!([["ألف"], ["ألف"]]),
            "ألف\r\nألف\r\n",
        )
        .await;
    }

    async fn matching_outputs(&self) {
        self.outputs(
            &self.matching.cookie,
            "sort_by=amount&sort_dir=asc",
            &["id", "city", "amount", "cost"],
            json!([[2, "ألف", 50, 20], [3, "باء", 70, 35], [1, "ألف", 100, 40]]),
            "2,ألف,50,20\r\n3,باء,70,35\r\n1,ألف,100,40\r\n",
        )
        .await;
    }

    async fn outputs(&self, cookie: &str, query: &str, names: &[&str], rows: Value, csv: &str) {
        let schema = self
            .read(cookie, &self.project_uri("schema"), StatusCode::OK)
            .await;
        let columns: Vec<_> = names.iter().map(|&name| json!({
            "name":name,"type":if name=="city" {"varchar"} else {"int"},"primary_key":name=="id"
        })).collect();
        assert_eq!(
            schema,
            json!({"tables":[{"name":"sales_orders","columns":columns,"relations":[],"approx_rows":null}]})
        );
        let base = self.project_uri("tables/sales_orders");
        let page = self
            .read(
                cookie,
                &format!("{base}/rows?page=1&per_page=3&{query}"),
                StatusCode::OK,
            )
            .await;
        assert_eq!(page, json!({"columns":names,"rows":rows,"truncated":false}));
        let uri = format!("{base}/export.csv?{query}");
        let response = crate::routes::router(self.state.clone())
            .oneshot(api_request(Method::GET, &uri, Some(cookie), None))
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()["cache-control"], "private, no-store");
        assert_eq!(
            response.headers()["x-row-count"]
                .to_str()
                .unwrap()
                .parse::<usize>()
                .unwrap(),
            rows.as_array().unwrap().len()
        );
        let bytes = to_bytes(response.into_body(), 65536).await.unwrap();
        assert_eq!(
            &bytes[..],
            format!("\u{feff}{}\r\n{csv}", names.join(",")).as_bytes()
        );
    }
}

#[tokio::test]
async fn confirmation_limits_a_warm_card_and_new_roles_start_without_source_access() {
    use crate::test_support::roles;

    let live = Live::new().await;
    let board = format!("/api/v1/dashboards/{}?peek=1", live.board);
    let page = live.read(&live.folder.cookie, &board, StatusCode::OK).await;
    let widget = page["widgets"][0]["id"].as_i64().unwrap();
    let uri = format!("/api/v1/widgets/{widget}/run");
    live.card_result(&live.folder.cookie, &uri, StatusCode::OK)
        .await;
    let mut draft = keep_matching_access(&live).await;
    let preview = live
        .write(Method::POST, "/preview", draft.clone(), StatusCode::OK)
        .await;
    assert!(preview["next"].is_null());
    live.card_result(&live.folder.cookie, &uri, StatusCode::OK)
        .await;
    draft["review"] = preview["review"].clone();
    draft["confirm_losses"] = json!(true);
    live.write(Method::PUT, "", draft, StatusCode::OK).await;
    for cookie in [&live.admin, &live.matching.cookie] {
        live.card_result(cookie, &uri, StatusCode::OK).await;
    }
    for reader in [&live.folder, &live.sales] {
        live.card_result(&reader.cookie, &uri, StatusCode::FORBIDDEN)
            .await;
    }

    let pool = &live.state.pool;
    let folder: i64 = sqlx::query_scalar("SELECT folder_id FROM dashboards WHERE id=?")
        .bind(live.board)
        .fetch_one(pool)
        .await
        .unwrap();
    let id = roles::role(pool, "Later", &[(folder, true)], &[]).await;
    let (_, cookie) = roles::holder(pool, "later@example.test", id).await;
    assert_eq!(role(&live.get("").await, id)["mode"], "none");
    live.read(&cookie, &live.project_uri("schema"), StatusCode::FORBIDDEN)
        .await;
    live.card_result(&cookie, &uri, StatusCode::FORBIDDEN).await;
}

impl Live {
    async fn card_result(&self, cookie: &str, uri: &str, status: StatusCode) {
        let sent = call(
            &self.state,
            Method::POST,
            uri,
            cookie,
            Some(json!({"filters":{}})),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, status);
        if status == StatusCode::OK {
            assert_eq!(sent.body["rows"], json!([[1]]));
        } else {
            assert_eq!(sent.body, json!({"code":"forbidden"}));
        }
    }
}

async fn keep_matching_access(live: &Live) -> Value {
    let settings = live.get("").await;
    let decisions: Vec<_> = settings["roles"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| {
            let id = r["id"].as_i64().unwrap();
            if id == live.matching.id {
                json!({"role_id":id,"mode":"all","builder_only":false})
            } else if id == live.sales.id {
                json!({"role_id":id,"mode":"selected","builder_only":true,
                "tables":[{"name":"sales_orders","columns":["city"]}]})
            } else {
                json!({"role_id":id,"mode":"none"})
            }
        })
        .collect();
    json!({"revision":settings["revision"],"roles":decisions})
}
