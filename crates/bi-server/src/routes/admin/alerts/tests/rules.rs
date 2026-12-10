use super::*;

#[tokio::test]
async fn a_body_that_breaks_a_rule_is_invalid_input_and_stores_nothing() {
    let (_smtp, _dir, state, cookie, viewer, widget) = seed().await;
    let with = |change: fn(&mut Value)| {
        let mut draft = body(widget, &[viewer]);
        change(&mut draft);
        draft
    };
    let daily = |hour: Value| {
        with(|d| d["frequency"] = json!("daily"))
            .as_object()
            .cloned()
            .map_or(Value::Null, |mut d| {
                d.insert("hour".to_owned(), hour);
                Value::Object(d)
            })
    };
    let cases: Vec<(&str, Value)> = vec![
        ("blank name", with(|d| d["name"] = json!("   "))),
        ("long name", with(|d| d["name"] = json!("x".repeat(121)))),
        ("gt without limit", with(|d| d["limit"] = Value::Null)),
        ("limit not a number", with(|d| d["limit"] = json!("fifty"))),
        ("limit with exponent", with(|d| d["limit"] = json!("1e3"))),
        ("hourly with an hour", with(|d| d["hour"] = json!(3))),
        ("daily without an hour", daily(Value::Null)),
        ("daily with hour 24", daily(json!(24))),
        (
            "rows on a kpi",
            with(|d| {
                d["op"] = json!("rows");
                d["limit"] = Value::Null;
            }),
        ),
        (
            "a column on a kpi",
            with(|d| d["value"] = json!({ "column": "a", "pick": "sum" })),
        ),
        (
            "an unknown pick",
            with(|d| d["value"] = json!({ "column": "a", "pick": "avg" })),
        ),
        ("unknown field", with(|d| d["extra"] = json!(1))),
        ("no recipients", with(|d| d["recipients"] = json!([]))),
        ("duplicate recipients", body(widget, &[viewer, viewer])),
        ("unknown recipient", body(widget, &[999])),
    ];
    assert_all_invalid(&state, &cookie, cases).await;
    let gone = with(|d| d["filters"] = json!({ "city": ["x"] }));
    let sent = create(&state, &cookie, gone).await;
    assert_eq!(sent.body, json!({ "code": "saved_filter_missing" }));
    let missing = create(&state, &cookie, body(9999, &[viewer])).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
    let none = send(&state, Method::GET, "/api/v1/admin/alerts", &cookie, None).await;
    assert_eq!(none.body, json!([]));
}

#[tokio::test]
async fn a_card_that_cannot_carry_the_alert_is_invalid_input() {
    let (_smtp, _dir, state, cookie, viewer, _widget) = seed().await;
    let on = |kind: ChartType, title: &'static str| {
        let state = state.clone();
        async move {
            let dashboard = fixtures::dashboard(&state.pool, 1, title).await;
            cards::widget_of(&state.pool, dashboard.id, 1, kind)
                .await
                .id
        }
    };
    let (table, text, bar) = (
        on(ChartType::Table, "T").await,
        on(ChartType::Text, "X").await,
        on(ChartType::Bar, "B").await,
    );
    let draft = |widget: i64, op: &str, limit: Value| {
        json!({
            "widget_id": widget, "name": "n", "value": {}, "op": op, "limit": limit,
            "filters": {}, "frequency": "hourly", "hour": null, "repeat": "once",
            "recipients": [viewer],
        })
    };
    let cases = vec![
        ("a text card", draft(text, "gt", json!("1"))),
        ("a bar card without a column", draft(bar, "gt", json!("1"))),
        ("rows on a bar card", draft(bar, "rows", Value::Null)),
        (
            "a table with rows and a limit",
            draft(table, "rows", json!("1")),
        ),
    ];
    assert_all_invalid(&state, &cookie, cases).await;
}

#[tokio::test]
async fn a_relative_date_belongs_to_a_date_filter_alone() {
    let (_smtp, _dir, state, cookie, viewer, _widget) = seed().await;
    let mut city = fixtures::text_filter("city");
    city.multiple = false;
    let mut day = fixtures::text_filter("day");
    day.kind = bi_store::json_fields::FilterKind::Date;
    day.multiple = false;
    let dashboard = fixtures::dashboard_with_filters(&state.pool, 1, vec![city, day]).await;
    let card = cards::widget_of(&state.pool, dashboard.id, 1, ChartType::Kpi).await;
    let with = |filters: Value| {
        let mut draft = body(card.id, &[viewer]);
        draft["filters"] = filters;
        draft
    };
    let cases = vec![
        (
            "relative in a text filter",
            with(json!({ "city": ["@day:1"] })),
        ),
        ("too far back", with(json!({ "day": ["@day:367"] }))),
        ("a made-up unit", with(json!({ "day": ["@week:1"] }))),
    ];
    assert_all_invalid(&state, &cookie, cases).await;
    for good in [
        json!({ "day": ["@day:0"] }),
        json!({ "day": ["@month:24"] }),
        json!({ "day": ["2026-12-01"] }),
    ] {
        let sent = create(&state, &cookie, with(good.clone())).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{good}");
        // The stored value stays relative: it is read again at each check.
        assert_eq!(sent.body["filters"], good);
    }
}

#[tokio::test]
async fn a_table_alert_and_a_column_alert_take_what_the_contract_says() {
    let (_smtp, _dir, state, cookie, viewer, _widget) = seed().await;
    let dashboard = fixtures::dashboard(&state.pool, 1, "T").await;
    let table = cards::widget_of(&state.pool, dashboard.id, 1, ChartType::Table).await;
    let rows = json!({
        "widget_id": table.id, "name": "Rows appear", "value": {}, "op": "rows", "limit": null,
        "filters": {}, "frequency": "daily", "hour": 9, "repeat": "daily", "recipients": [viewer],
    });
    let sent = create(&state, &cookie, rows).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    assert_eq!(sent.body["limit"], Value::Null);
    assert_eq!(sent.body["hour"], json!(9));
    let column = json!({
        "widget_id": table.id, "name": "Revenue sum", "value": { "column": "revenue", "pick": "sum" },
        "op": "lt", "limit": "1000.50", "filters": {}, "frequency": "hourly", "hour": null,
        "repeat": "once", "recipients": [viewer],
    });
    let sent = create(&state, &cookie, column).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    assert_eq!(
        sent.body["value"],
        json!({ "column": "revenue", "pick": "sum" })
    );
}

#[tokio::test]
async fn a_recipient_who_may_not_run_the_card_is_recipient_forbidden() {
    let (_smtp, _dir, state, cookie, viewer, widget) = seed().await;
    let (stranger, _) = signed_in(&state.pool, "s@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let sent = create(&state, &cookie, body(widget, &[viewer, stranger.id])).await;
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(sent.body, json!({ "code": "recipient_forbidden" }));

    bi_store::repos::users::update(&state.pool, viewer, Role::Viewer, false, None)
        .await
        .unwrap();
    let off = create(&state, &cookie, body(widget, &[viewer])).await;
    assert_eq!(off.body, json!({ "code": "recipient_forbidden" }));
}

#[tokio::test]
async fn more_than_fifty_recipients_is_a_conflict() {
    let (_smtp, _dir, state, cookie, _viewer, widget) = seed().await;
    let ids: Vec<i64> = (1..=51).collect();
    let sent = create(&state, &cookie, body(widget, &ids)).await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "conflict" }));
}
