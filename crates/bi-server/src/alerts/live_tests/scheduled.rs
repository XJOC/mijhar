use super::*;

#[tokio::test]
async fn the_routes_check_preview_and_test_against_the_real_number() {
    let w = world().await;
    let card = counting(&w).await;
    let draft = json!({
        "widget_id": card.id, "name": "Orders", "value": {}, "op": "gt", "limit": "50",
        "filters": { "upto": ["100"] }, "frequency": "hourly", "hour": null, "repeat": "once",
        "recipients": [w.viewer.id],
    });
    let cookie = &w.admin_cookie;
    let preview = call(
        &w.state,
        Method::POST,
        "/api/v1/admin/alerts/preview",
        cookie,
        Some(draft.clone()),
    )
    .await
    .unwrap();
    assert_eq!(preview.status, StatusCode::OK, "{}", preview.body);
    assert_eq!(preview.body["value"], json!("100"));
    assert!(preview.body["html"].as_str().unwrap().contains("100"));
    assert!(preview.body["subject"].as_str().unwrap().contains("Orders"));
    assert!(w.mail().is_empty());

    let test = call(
        &w.state,
        Method::POST,
        "/api/v1/admin/alerts/test",
        cookie,
        Some(draft.clone()),
    )
    .await
    .unwrap();
    assert_eq!(test.status, StatusCode::NO_CONTENT);
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.mail()[0].to, ["a@x.com"]);

    let made = call(
        &w.state,
        Method::POST,
        "/api/v1/admin/alerts",
        cookie,
        Some(draft),
    )
    .await
    .unwrap();
    let id = made.body["id"].as_i64().unwrap();
    let uri = format!("/api/v1/admin/alerts/{id}/check");
    let checked = call(&w.state, Method::POST, &uri, cookie, None)
        .await
        .unwrap();
    assert_eq!(checked.status, StatusCode::OK);
    assert_eq!(checked.body["state"], json!("met"));
    assert_eq!(checked.body["last_value"], json!("100"));
    assert_eq!(w.mail().len(), 2);
    assert_eq!(w.mail()[1].to, ["v@x.com"]);
    let events = alerts::events(&w.state.pool, id, 5).await.unwrap();
    assert!(events[0].manual);
    // A second manual check changes nothing and sends nothing.
    call(&w.state, Method::POST, &uri, cookie, None)
        .await
        .unwrap();
    assert_eq!(w.mail().len(), 2);
}

#[tokio::test]
async fn a_scheduled_tick_runs_the_whole_path_and_the_password_stays_out_of_the_log() {
    let (capture, _guard) = crate::log_capture::Capture::start();
    let marker = "tick-marker-secret-pw";
    let mut w = world_with(Behaviour {
        login: Some(("reports".to_owned(), marker.to_owned())),
        ..Behaviour::default()
    })
    .await;
    let card = counting(&w).await;
    let alert = w
        .alert(card.id, |a| {
            a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into())
        })
        .await;

    crate::schedule::tick(&w.state, at("2026-12-09 10:30:00")).await;
    assert_eq!(w.get(alert.id).await.state, State::Met);
    assert_eq!(w.mail().len(), 1);

    // Now the same login is refused: the check fails, and says so.
    let wrong = w
        .alert(card.id, |a| {
            a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into())
        })
        .await;
    let mut config = w.state.config.as_ref().clone();
    if let Some(mail) = config.mail.as_mut() {
        mail.login = Some(crate::mail::config::Login {
            user: "reports".to_owned(),
            password: crate::mail::config::SmtpPassword::new(format!("{marker}-changed")),
        });
    }
    w.state.config = std::sync::Arc::new(config);
    crate::schedule::tick(&w.state, at("2026-12-09 10:31:00")).await;
    let failed = w.get(wrong.id).await;
    assert_eq!(
        (failed.state, failed.last_error_code.as_deref()),
        (State::Failed, Some("smtp_auth_failed"))
    );
    assert_eq!(failed.retry_at, None);

    let log = capture.text();
    assert!(log.contains("alert checked"), "{log}");
    assert!(!log.contains(marker), "{log}");
    let seen = format!("{:?}", w.state.config);
    assert!(!seen.contains(marker), "{seen}");
}
