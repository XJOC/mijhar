use super::*;

#[tokio::test]
async fn a_different_valid_selection_consumes_the_review_without_activating() {
    let live = Live::new().await;
    let original = live.review().await;
    let mut changed = original.clone();
    let sales = changed["roles"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|r| r["role_id"] == live.sales.id)
        .unwrap();
    sales["tables"][0]["columns"] = json!(["city"]);
    for input in [changed, original] {
        live.write(Method::PUT, "", input, StatusCode::CONFLICT)
            .await;
        assert_eq!(live.get("").await["state"], "legacy");
    }
    let fresh = live.review().await;
    let revision = live.commit(fresh.clone()).await;
    live.write(Method::PUT, "", fresh, StatusCode::CONFLICT)
        .await;
    assert_eq!(live.get("").await["revision"], revision);
}

#[tokio::test]
async fn folder_builders_cannot_manage_fields_even_with_the_admin_review() {
    let live = Live::new().await;
    let confirm = live.review().await;
    let revision = confirm["revision"].as_i64().unwrap();
    let draft = json!({"revision":revision,"roles":confirm["roles"]});
    for (method, suffix, input) in [
        (Method::GET, "", None),
        (Method::GET, "/catalog", None),
        (Method::POST, "/preview", Some(draft)),
        (Method::PUT, "", Some(confirm.clone())),
        (
            Method::POST,
            "/revoke",
            Some(json!({"revision":revision,"role_id":live.sales.id,"remove":"all"})),
        ),
        (Method::POST, "/suspend", Some(json!({"revision":revision}))),
    ] {
        let sent = call(
            &live.state,
            method,
            &live.fields(suffix),
            &live.sales.cookie,
            input,
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
    live.commit(confirm).await;
}
