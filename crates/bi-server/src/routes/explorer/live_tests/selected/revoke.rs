use super::*;
use bi_store::repos::recent_views;
use futures_util::StreamExt;

#[tokio::test]
async fn restoring_a_grant_after_headers_cannot_release_an_old_body() {
    let live = setup().await;
    for uri in [
        rows_uri(live.project, TABLE, PAGE),
        export_uri(live.project, TABLE, SORT),
        schema_uri(live.project),
        format!("/api/v1/projects/{}/labels", live.project),
        "/api/v1/search/index".into(),
        "/api/v1/workspace/tree".into(),
        "/api/v1/me/recent".into(),
    ] {
        let request = api_request(Method::GET, &uri, Some(&live.sales.cookie), None);
        let response = crate::routes::router(live.state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK, "{uri}");
        assert_eq!(response.headers()["cache-control"], "private, no-store");
        live.change_sales(&["city"]).await;
        live.change_sales(live.sales.names).await;
        let mut data = response.into_body().into_data_stream();
        assert!(data.next().await.unwrap().is_err(), "{uri}");
        assert!(data.next().await.is_none());
    }
    assert!(
        recent_views::list(&live.state.pool, live.sales.user)
            .await
            .unwrap()
            .is_empty()
    );
    live.page(
        &live.sales,
        PAGE,
        json!([["ألف", 50], ["باء", 70], ["ألف", 100]]),
        "false",
    )
    .await;
}

#[tokio::test]
async fn removing_amount_only_narrows_sales_even_with_a_warm_catalog() {
    let mut live = setup().await;
    live.file(&live.sales, SORT, "ألف,50\r\nباء,70\r\nألف,100\r\n", "3")
        .await;
    live.change_sales(&["city"]).await;
    live.sales.names = &["city"];
    for uri in [
        rows_uri(live.project, TABLE, PAGE),
        export_uri(live.project, TABLE, SORT),
    ] {
        live.forbidden(&live.sales, &uri).await;
    }
    let query = "filter_col=city&filter_val=%D8%A3%D9%84%D9%81";
    live.page(
        &live.sales,
        &format!("page=1&per_page=3&{query}"),
        json!([["ألف"], ["ألف"]]),
        "false",
    )
    .await;
    live.file(&live.sales, query, "ألف\r\nألف\r\n", "2").await;
    live.file(
        &live.matching,
        SORT,
        "2,ألف,50,20\r\n3,باء,70,35\r\n1,ألف,100,40\r\n",
        "3",
    )
    .await;
}

impl Live {
    async fn change_sales(&self, names: &[&str]) {
        let result = sqlx::query(
            "UPDATE role_field_scopes SET selection_json=? WHERE role_id=? AND project_id=?",
        )
        .bind(selection(names, &self.integer))
        .bind(self.sales.role)
        .bind(self.project)
        .execute(&self.state.pool)
        .await
        .unwrap();
        assert_eq!(result.rows_affected(), 1);
    }
}
