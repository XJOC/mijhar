use super::*;

#[tokio::test]
async fn rows_appear_sends_the_head_of_the_table() {
    let w = world().await;
    let card = w
        .card(
            ChartType::Table,
            "SELECT n, n * 2 AS twice FROM numbers WHERE n <= {{upto}} ORDER BY n",
            vec![number_filter("upto", FilterKind::Number)],
        )
        .await;
    let alert = w
        .alert(card.id, |a| {
            a.op = Op::Rows;
            a.limit = None;
            a.filters = PublicFilters([("upto".to_owned(), vec!["0".to_owned()])].into());
        })
        .await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00")
        .await;
    assert_eq!(w.get(alert.id).await.state, State::Ok);
    assert!(w.mail().is_empty());

    w.set_filter(alert.id, "upto", "30").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 11:00:00")
        .await;
    let after = w.get(alert.id).await;
    assert_eq!(
        (after.state, after.last_value.as_deref()),
        (State::Met, Some("5"))
    );
    let message = &w.mail()[0];
    assert!(message.data.contains("multipart/alternative"));
    let html = message.part("text/html");
    assert!(html.contains("<th"), "{html}");
    assert!(html.contains(">5<"), "{html}");
    assert!(message.part("text/plain").contains("twice"));
}

#[tokio::test]
async fn a_null_a_missing_column_and_no_rows_fail_the_check_with_their_codes() {
    let w = world().await;
    let null = w.card(ChartType::Kpi, "SELECT NULL AS v", vec![]).await;
    let none = w
        .card(
            ChartType::Kpi,
            "SELECT n AS v FROM numbers WHERE n < 0",
            vec![],
        )
        .await;
    let table = w
        .card(
            ChartType::Table,
            "SELECT n FROM numbers WHERE n <= 3",
            vec![],
        )
        .await;
    let column = |name: &str| {
        AlertValue::Column(ColumnPick {
            column: name.to_owned(),
            pick: Pick::Sum,
        })
    };

    let a = w.alert(null.id, |_| {}).await;
    let b = w.alert(none.id, |_| {}).await;
    let c = w.alert(table.id, |a| a.value = column("nope")).await;
    for id in [a.id, b.id, c.id] {
        w.check(id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    }
    for (id, code) in [
        (a.id, "alert_value_empty"),
        (b.id, "alert_value_empty"),
        (c.id, "alert_column_missing"),
    ] {
        let after = w.get(id).await;
        assert_eq!(
            (after.state, after.last_error_code.as_deref()),
            (State::Failed, Some(code))
        );
        assert_eq!(after.retry_at, None);
        assert_eq!(w.kinds(id).await, [EventKind::Failed]);
    }
    assert!(w.mail().is_empty());

    // The same alert recovers by itself once the card gives a number.
    sqlx::query(
        "UPDATE questions SET sql_query = 'SELECT 70 AS v' \
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
        .bind(null.id)
        .execute(&w.state.pool)
        .await
        .unwrap();
    w.check(a.id, Trigger::Scheduled, "2026-12-09 11:00:00")
        .await;
    assert_eq!(w.get(a.id).await.state, State::Met);
    assert_eq!(
        w.kinds(a.id).await,
        [EventKind::Failed, EventKind::Resumed, EventKind::Fired]
    );
    assert_eq!(w.mail().len(), 1);
}

#[tokio::test]
async fn decimals_are_summed_and_compared_without_rounding() {
    let w = world().await;
    let card = w
        .card(
            ChartType::Table,
            "SELECT c_dec AS v FROM types ORDER BY id",
            vec![],
        )
        .await;
    let sum = AlertValue::Column(ColumnPick {
        column: "v".to_owned(),
        pick: Pick::Sum,
    });
    let last = AlertValue::Column(ColumnPick {
        column: "v".to_owned(),
        pick: Pick::Last,
    });
    let below = w
        .alert(card.id, |a| {
            a.value = sum;
            a.op = Op::Lt;
            a.limit = Some("-1234567890123456.7890".to_owned());
        })
        .await;
    let at_the_limit = w
        .alert(card.id, |a| {
            a.value = AlertValue::Column(ColumnPick {
                column: "v".to_owned(),
                pick: Pick::Sum,
            });
            a.op = Op::Lt;
            a.limit = Some("-1234567890123456.7891".to_owned());
        })
        .await;
    let null_last = w.alert(card.id, |a| a.value = last).await;
    for id in [below.id, at_the_limit.id, null_last.id] {
        w.check(id, Trigger::Scheduled, "2026-12-09 10:00:00").await;
    }
    // A NULL row is skipped by a sum, and 4 decimals decide.
    assert_eq!(
        w.get(below.id).await.last_value.as_deref(),
        Some("-1234567890123456.7891")
    );
    assert_eq!(w.get(below.id).await.state, State::Met);
    assert_eq!(w.get(at_the_limit.id).await.state, State::Ok);
    // The last row's NULL is no number.
    assert_eq!(
        w.get(null_last.id).await.last_error_code.as_deref(),
        Some("alert_value_empty")
    );
}

#[tokio::test]
async fn relative_dates_are_resolved_by_the_clock_and_the_offset_of_the_check() {
    let w = world().await;
    let card = w
        .card(
            ChartType::Kpi,
            "SELECT DATEDIFF({{day}}, '2026-12-01') AS c",
            vec![number_filter("day", FilterKind::Date)],
        )
        .await;
    let alert = w
        .alert(card.id, |a| {
            a.op = Op::Lt;
            a.limit = Some("100".to_owned());
            a.filters = PublicFilters([("day".to_owned(), vec!["@day:3".to_owned()])].into());
        })
        .await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00")
        .await;
    assert_eq!(w.get(alert.id).await.last_value.as_deref(), Some("5"));
    w.check(alert.id, Trigger::Scheduled, "2026-12-10 10:00:00")
        .await;
    assert_eq!(w.get(alert.id).await.last_value.as_deref(), Some("6"));
    // The saved filters keep the relative value, not the date it gave.
    assert_eq!(w.get(alert.id).await.filters.0["day"], ["@day:3"]);
}
