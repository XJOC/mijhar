mod unreachable;

use super::*;

#[tokio::test]
async fn catalog_failure_does_not_block_local_revoke_or_suspension() {
    let mut live = Live::new().await;
    let revision = live.commit(live.review().await).await;
    let schema = live.project_uri("schema");
    live.read(&live.sales.cookie, &schema, StatusCode::OK).await;

    // Withhold the proof key so the catalog fails without changing the project.
    let mut alternate = crate::test_support::config(&live.dir).unwrap().into();
    std::mem::swap(&mut live.state.config, &mut alternate);
    live.state.sources.invalidate(live.project).await;
    let failed = live
        .read(
            &live.admin,
            &live.fields("/catalog"),
            StatusCode::SERVICE_UNAVAILABLE,
        )
        .await;
    assert_eq!(failed["code"], "secret_key_missing");
    let next = live.remove_amount(revision).await;
    live.assert_city(next).await;
    std::mem::swap(&mut live.state.config, &mut alternate);
    live.city_outputs().await;
    std::mem::swap(&mut live.state.config, &mut alternate);
    let request = json!({"revision":next});
    let paused = live
        .write(Method::POST, "/suspend", request.clone(), StatusCode::OK)
        .await;
    assert!(paused["revision"].as_i64().unwrap() > next);
    live.write(Method::POST, "/suspend", request, StatusCode::CONFLICT)
        .await;

    live.state.config = alternate;
    let settings = live.get("").await;
    assert_eq!(settings["state"], "suspended");
    assert_eq!(settings["revision"], paused["revision"]);
    for reader in [&live.sales, &live.matching] {
        live.read(&reader.cookie, &schema, StatusCode::FORBIDDEN)
            .await;
    }
    let remove = json!({"revision":paused["revision"],"role_id":live.sales.id,"remove":"all"});
    let result = live
        .write(Method::POST, "/revoke", remove, StatusCode::OK)
        .await;
    let settings = live.get("").await;
    assert_eq!(settings["revision"], result["revision"]);
    assert_eq!(settings["state"], "suspended");
    assert_eq!(role(&settings, live.sales.id)["mode"], "none");
    assert_eq!(role(&settings, live.matching.id)["mode"], "selected");
}

#[tokio::test]
async fn engine_catalog_rejection_with_key_keeps_local_removal_and_suspend_available() {
    let live = Live::new().await;
    let pool = &live.state.pool;
    assert!(live.state.config.secret_key.is_some());
    // A generated local connection and an invalid MySQL identifier reach the
    // catalog engine but fail its identifier check before any network lookup.
    sqlx::query(
        "UPDATE projects SET env_url_key=NULL,db_host='generated.invalid',db_port=3306,
         db_user='reader',db_name='*' WHERE id=?",
    )
    .bind(live.project)
    .execute(pool)
    .await
    .unwrap();
    seed_selected(&live).await;

    let revision = live.get("").await["revision"].as_i64().unwrap();
    assert_eq!(columns(&live).await, ["city", "amount"]);
    catalog_rejected(&live).await;
    let next = live.remove_amount(revision).await;
    live.assert_city(next).await;
    assert_eq!(columns(&live).await, ["city"]);
    catalog_rejected(&live).await;
    let paused = live
        .write(
            Method::POST,
            "/suspend",
            json!({"revision":next}),
            StatusCode::OK,
        )
        .await;
    assert!(paused["revision"].as_i64().unwrap() > next);
    assert_eq!(live.get("").await["state"], "suspended");
    for reader in [&live.sales, &live.matching] {
        live.read(
            &reader.cookie,
            &live.project_uri("schema"),
            StatusCode::FORBIDDEN,
        )
        .await;
    }
}

async fn seed_selected(live: &Live) {
    let pool = &live.state.pool;
    sqlx::query("INSERT INTO field_sources VALUES(?,7,0)")
        .bind(live.project)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("UPDATE role_projects SET builder_only=1 WHERE project_id=?")
        .bind(live.project)
        .execute(pool)
        .await
        .unwrap();
    let tables = json!([{"name":"sales_orders","columns":[
        {"name":"city","column_type":"varchar(80)"},{"name":"amount","column_type":"int"}
    ]}]);
    sqlx::query(
        "INSERT INTO role_field_scopes SELECT role_id,project_id,'selected',?
         FROM role_projects WHERE project_id=?",
    )
    .bind(tables.to_string())
    .bind(live.project)
    .execute(pool)
    .await
    .unwrap();
}

async fn catalog_rejected(live: &Live) {
    let error = live
        .read(&live.admin, &live.fields("/catalog"), StatusCode::NOT_FOUND)
        .await;
    assert_eq!(error["code"], "explorer_unknown_table");
}

async fn columns(live: &Live) -> Vec<String> {
    let mut conn = live.state.pool.acquire().await.unwrap();
    let user = sqlx::query_scalar("SELECT user_id FROM user_roles WHERE role_id=?")
        .bind(live.sales.id)
        .fetch_one(&mut *conn)
        .await
        .unwrap();
    let grant = bi_store::repos::permissions::selection::selected_in(&mut conn, user, live.project)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(grant.tables.len(), 1);
    assert_eq!(grant.tables[0].name, "sales_orders");
    grant.tables[0]
        .columns
        .iter()
        .map(|c| c.name.clone())
        .collect()
}
