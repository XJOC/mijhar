use super::*;
use std::net::Ipv4Addr;
use tokio::net::TcpListener;

#[tokio::test]
async fn unreachable_catalog_with_valid_key_allows_local_revoke_and_suspension() {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
    let live = Live::new().await;
    let key = live.state.config.secret_key.as_ref().unwrap();
    let password = key.seal("generated-reader-password").unwrap();
    sqlx::query(
        "UPDATE projects SET env_url_key=NULL,db_host='127.0.0.1',db_port=?,
         db_user='reader',db_password_enc=?,db_name='projection_race',query_timeout_ms=1000
         WHERE id=?",
    )
    .bind(i64::from(listener.local_addr().unwrap().port()))
    .bind(password.as_bytes())
    .bind(live.project)
    .execute(&live.state.pool)
    .await
    .unwrap();
    seed_selected(&live).await;
    let settings = live.get("").await;
    assert_eq!(settings["state"], "protected");
    assert_eq!(columns(&live).await, ["city", "amount"]);

    // Keep the socket open without a MySQL greeting until acquisition times out.
    let path = live.fields("/catalog");
    let request = live.read(&live.admin, &path, StatusCode::SERVICE_UNAVAILABLE);
    tokio::pin!(request);
    let (socket, peer) = tokio::select! {
        accepted = listener.accept() => accepted.unwrap(),
        _ = &mut request => panic!("catalog failed before reaching the reserved port"),
    };
    assert!(peer.ip().is_loopback());
    assert_eq!(request.await["code"], "source_unavailable");
    drop(socket);

    tokio::select! {
        biased;
        _ = listener.accept() => panic!("local access changes attempted a catalog connection"),
        () = revoke_and_suspend(&live, &settings) => {}
    }
}

async fn revoke_and_suspend(live: &Live, settings: &Value) {
    assert_eq!(live.get("").await, *settings);
    let next = live
        .remove_amount(settings["revision"].as_i64().unwrap())
        .await;
    live.assert_city(next).await;
    assert_eq!(columns(live).await, ["city"]);
    let paused = live
        .write(
            Method::POST,
            "/suspend",
            json!({"revision":next}),
            StatusCode::OK,
        )
        .await;
    assert!(paused["revision"].as_i64().unwrap() > next);
    let current = live.get("").await;
    assert_eq!(current["revision"], paused["revision"]);
    assert_eq!(current["state"], "suspended");
    for reader in [&live.sales, &live.matching] {
        live.read(
            &reader.cookie,
            &live.project_uri("schema"),
            StatusCode::FORBIDDEN,
        )
        .await;
    }
    let remove = json!({"revision":paused["revision"],"role_id":live.sales.id,"remove":"all"});
    let revoked = live
        .write(Method::POST, "/revoke", remove, StatusCode::OK)
        .await;
    let current = live.get("").await;
    assert_eq!(current["revision"], revoked["revision"]);
    assert_eq!(current["state"], "suspended");
    assert_eq!(role(&current, live.sales.id)["mode"], "none");
    assert_eq!(role(&current, live.matching.id)["mode"], "selected");
}
