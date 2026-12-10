//! What a body must meet to make a report: the days and hour, the cards and
//! filters, and the recipients.

use axum::http::StatusCode;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use serde_json::{Value, json};

use super::tests::{body, create, invalid, seed};
use crate::test_support::fixtures;
use crate::test_support::reports::{Db, world};

/// `body` with `edits` applied: key and value pairs.
fn edited(dashboard: i64, ids: &[i64], edits: &[(&str, Value)]) -> Value {
    let mut draft = body(dashboard, ids);
    for (key, value) in edits {
        draft[*key] = value.clone();
    }
    draft
}

#[tokio::test]
async fn the_days_must_fit_the_cadence_and_the_hour_the_clock() {
    let (w, dashboard, _) = seed().await;
    let ids = w.viewer_ids();
    let monthly = |extra: &[(&str, Value)]| {
        let mut edits = vec![("cadence", json!("monthly")), ("weekdays", json!([]))];
        edits.extend_from_slice(extra);
        edited(dashboard, &ids, &edits)
    };
    let bad = [
        edited(dashboard, &ids, &[("name", json!("  "))]),
        edited(dashboard, &ids, &[("name", json!("x".repeat(121)))]),
        edited(dashboard, &ids, &[("weekdays", json!([0, 1]))]),
        edited(dashboard, &ids, &[("weekdays", json!([]))]),
        edited(dashboard, &ids, &[("weekdays", json!([7]))]),
        edited(dashboard, &ids, &[("month_day", json!(3))]),
        edited(dashboard, &ids, &[("hour", json!(24))]),
        edited(dashboard, &ids, &[("hour", json!(-1))]),
        edited(dashboard, &ids, &[("cadence", json!("monthly"))]),
        monthly(&[]),
        monthly(&[("month_day", json!(29))]),
        monthly(&[("month_day", json!(0))]),
        edited(
            dashboard,
            &ids,
            &[("cadence", json!("daily")), ("weekdays", json!([]))],
        ),
        edited(dashboard, &ids, &[("cadence", json!("yearly"))]),
        edited(dashboard, &ids, &[("extra", json!(1))]),
    ];
    for draft in bad {
        let sent = create(&w, draft.clone()).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{draft}");
        assert_eq!(sent.body, invalid(), "{draft}");
    }
    let weekdays = json!([0, 1, 2, 3, 4]);
    for good in [
        edited(
            dashboard,
            &ids,
            &[("cadence", json!("daily")), ("weekdays", weekdays)],
        ),
        monthly(&[("month_day", json!(-1))]),
        monthly(&[("month_day", json!(28))]),
    ] {
        assert_eq!(
            create(&w, good.clone()).await.status,
            StatusCode::CREATED,
            "{good}"
        );
    }
}

#[tokio::test]
async fn the_cards_and_filters_must_belong_to_the_dashboard() {
    let (w, dashboard, cards) = seed().await;
    let ids = w.viewer_ids();
    let with = |key: &str, value: Value| {
        let mut draft = body(dashboard, &ids);
        draft[key] = value;
        draft
    };
    for draft in [
        // A card that is not on the dashboard, and a repeat.
        with("hidden_widgets", json!([99_999])),
        with("hidden_widgets", json!([cards[0], cards[0]])),
        // Every query card hidden leaves nothing to send.
        with("hidden_widgets", json!(cards)),
    ] {
        let sent = create(&w, draft.clone()).await;
        assert_eq!(sent.body, invalid(), "{draft}");
    }
    // A filter the board lacks says so, whatever its value.
    for value in ["SA", "@day:1"] {
        let draft = with("filters", json!({ "country": [value] }));
        let sent = create(&w, draft.clone()).await;
        assert_eq!(
            sent.body,
            json!({ "code": "saved_filter_missing" }),
            "{draft}"
        );
    }
    let one_hidden = create(&w, with("hidden_widgets", json!([cards[0]]))).await;
    assert_eq!(one_hidden.status, StatusCode::CREATED);
    assert_eq!(one_hidden.body["hidden_widgets"], json!([cards[0]]));
    let missing = create(&w, body(99_999, &ids)).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn relative_dates_are_taken_in_a_date_filter_only() {
    let w = world(Db::Unconfigured, 1).await;
    let mut from = crate::test_support::fixtures::text_filter("from");
    from.kind = bi_store::json_fields::FilterKind::Date;
    from.multiple = false;
    let dashboard = w
        .dashboard(vec![
            from,
            crate::test_support::fixtures::text_filter("city"),
        ])
        .await
        .id;
    w.card(
        dashboard,
        ChartType::Kpi,
        "Revenue",
        "SELECT 1",
        VisualConfig::default(),
    )
    .await;
    let mut draft = body(dashboard, &w.viewer_ids());
    draft["filters"] = json!({ "from": ["@day:7"], "city": ["Riyadh"] });
    assert_eq!(create(&w, draft.clone()).await.status, StatusCode::CREATED);
    draft["filters"] = json!({ "city": ["@day:7"] });
    assert_eq!(create(&w, draft.clone()).await.body, invalid());
    draft["filters"] = json!({ "from": ["@day:999"] });
    assert_eq!(create(&w, draft).await.body, invalid());
}

#[tokio::test]
async fn recipients_are_one_to_fifty_active_and_allowed_to_run_every_card() {
    let (w, dashboard, _) = seed().await;
    let ids = w.viewer_ids();
    let with = |recipients: Value| {
        let mut draft = body(dashboard, &ids);
        draft["recipients"] = recipients;
        draft
    };
    assert_eq!(create(&w, with(json!([]))).await.body, invalid());
    assert_eq!(
        create(&w, with(json!([ids[0], ids[0]]))).await.body,
        invalid()
    );
    assert_eq!(create(&w, with(json!([99_999]))).await.body, invalid());
    let many: Vec<i64> = (1000..1051).collect();
    assert_eq!(
        create(&w, with(json!(many))).await.status,
        StatusCode::CONFLICT
    );

    // A viewer with no grant on the project may not run its cards.
    let stranger = fixtures::user(
        &w.state.pool,
        "s@x.com",
        "S",
        bi_store::models::Role::Viewer,
    )
    .await
    .unwrap();
    let denied = create(&w, with(json!([ids[0], stranger.id]))).await;
    assert_eq!(denied.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(denied.body, json!({ "code": "recipient_forbidden" }));
    // And one who is deactivated.
    sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
        .bind(ids[1])
        .execute(&w.state.pool)
        .await
        .unwrap();
    let off = create(&w, with(json!([ids[1]]))).await;
    assert_eq!(off.body, json!({ "code": "recipient_forbidden" }));
}
