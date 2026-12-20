//! What an alert reply says about its card, so a list needs no dashboard:
//! `card_title`, `dashboard_id` and `filter_labels`. They are read only.

use bi_store::json_fields::DashboardFilter;

use super::*;

/// A KPI card on a dashboard with a date filter and a text filter, whose
/// labels differ from their names. Returns (dashboard id, widget id).
async fn filtered_card(state: &AppState) -> (i64, i64) {
    let day = DashboardFilter {
        label: "اليوم".to_owned(),
        depends_on: None,
        ..fixtures::date_filter("day")
    };
    let city = DashboardFilter {
        label: "المدينة".to_owned(),
        depends_on: None,
        ..fixtures::text_filter("city")
    };
    let dashboard = fixtures::dashboard_with_filters(&state.pool, 1, vec![day, city]).await;
    let card = cards::widget_of(&state.pool, dashboard.id, 1, ChartType::Kpi).await;
    (dashboard.id, card.id)
}

fn assert_fields(alert: &Value, dashboard: i64, labels: &Value) {
    assert_eq!(alert["card_title"], json!("Card"), "{alert}");
    assert_eq!(alert["dashboard_id"], json!(dashboard), "{alert}");
    assert_eq!(&alert["filter_labels"], labels, "{alert}");
}

#[tokio::test]
async fn every_alert_reply_names_the_card_its_dashboard_and_the_set_filters() {
    let (_smtp, _dir, state, cookie, viewer, _widget) = seed().await;
    let (dashboard, card) = filtered_card(&state).await;
    let mut draft = body(card, &[viewer]);
    // A filter left blank is not set, so it has no label.
    draft["filters"] = json!({ "day": ["@day:0"], "city": [""] });
    let day = json!({ "day": "اليوم" });

    let made = create(&state, &cookie, draft.clone()).await;
    assert_eq!(made.status, StatusCode::CREATED, "{}", made.body);
    assert_fields(&made.body, dashboard, &day);
    let id = made.body["id"].as_i64().unwrap();
    let uri = format!("/api/v1/admin/alerts/{id}");
    let got = send(&state, Method::GET, &uri, &cookie, None).await;
    assert_fields(&got.body, dashboard, &day);
    let listed = send(&state, Method::GET, "/api/v1/admin/alerts", &cookie, None).await;
    assert_fields(&listed.body[0], dashboard, &day);

    draft["filters"] = json!({ "city": ["Riyadh"] });
    let city = json!({ "city": "المدينة" });
    let updated = send(&state, Method::PUT, &uri, &cookie, Some(draft)).await;
    assert_fields(&updated.body, dashboard, &city);
    let check = format!("{uri}/check");
    let checked = send(&state, Method::POST, &check, &cookie, None).await;
    assert_fields(&checked.body, dashboard, &city);
}

#[tokio::test]
async fn a_body_that_carries_a_read_only_field_is_refused_like_any_unknown_one() {
    let (_smtp, _dir, state, cookie, viewer, widget) = seed().await;
    let id = create(&state, &cookie, body(widget, &[viewer])).await.body["id"]
        .as_i64()
        .unwrap();
    let routes = [
        (Method::POST, "/api/v1/admin/alerts".to_owned()),
        (Method::PUT, format!("/api/v1/admin/alerts/{id}")),
        (Method::POST, "/api/v1/admin/alerts/preview".to_owned()),
        (Method::POST, "/api/v1/admin/alerts/test".to_owned()),
    ];
    for (field, value) in [
        ("card_title", json!("Card")),
        ("dashboard_id", json!(1)),
        ("filter_labels", json!({})),
    ] {
        for (method, uri) in &routes {
            let mut draft = body(widget, &[viewer]);
            draft[field] = value.clone();
            let sent = send(&state, method.clone(), uri, &cookie, Some(draft)).await;
            assert_eq!(
                sent.status,
                StatusCode::UNPROCESSABLE_ENTITY,
                "{field} {uri}"
            );
            assert_eq!(sent.body, invalid(), "{field} {uri}");
        }
    }
}
