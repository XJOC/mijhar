use super::*;

#[tokio::test]
async fn the_alert_fires_once_stays_quiet_recovers_and_fires_again() {
    let w = world().await;
    let card = counting(&w).await;
    let alert = w
        .alert(card.id, |a| {
            a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into())
        })
        .await;

    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00")
        .await;
    let fired = w.get(alert.id).await;
    assert_eq!(fired.state, State::Met);
    assert_eq!(fired.last_value.as_deref(), Some("100"));
    assert_eq!(fired.last_sent_at, Some(at("2026-12-09 10:00:00")));
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.mail()[0].to, ["v@x.com"]);
    assert_eq!(w.smtp.connections(), 1);
    let events = alerts::events(&w.state.pool, alert.id, 5).await.unwrap();
    assert_eq!(
        (
            events[0].kind,
            events[0].sent_count,
            events[0].recipient_count
        ),
        (EventKind::Fired, 1, 1)
    );

    // Still above the limit: nothing is sent and nothing is written.
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 11:00:00")
        .await;
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.kinds(alert.id).await, [EventKind::Fired]);
    assert_eq!(
        w.get(alert.id).await.state_since,
        Some(at("2026-12-09 10:00:00"))
    );

    // Back inside the limit: recovered, with no message about it.
    w.set_filter(alert.id, "upto", "10").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 12:00:00")
        .await;
    assert_eq!(w.get(alert.id).await.state, State::Ok);
    assert_eq!(
        w.kinds(alert.id).await,
        [EventKind::Fired, EventKind::Recovered]
    );
    assert_eq!(w.mail().len(), 1);

    // The limit itself is not above it.
    w.set_filter(alert.id, "upto", "50").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 13:00:00")
        .await;
    assert_eq!(w.get(alert.id).await.state, State::Ok);
    assert_eq!(w.mail().len(), 1);

    w.set_filter(alert.id, "upto", "51").await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 14:00:00")
        .await;
    assert_eq!(w.get(alert.id).await.state, State::Met);
    assert_eq!(w.mail().len(), 2);
}

#[tokio::test]
async fn a_daily_reminder_goes_after_24_hours_and_a_manual_check_never_reminds() {
    let w = world().await;
    let card = counting(&w).await;
    let alert = w
        .alert(card.id, |a| {
            a.repeat = Repeat::Daily;
            a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
        })
        .await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00")
        .await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-10 09:59:00")
        .await;
    assert_eq!(w.mail().len(), 1);
    w.check(alert.id, Trigger::Manual, "2026-12-10 10:30:00")
        .await;
    assert_eq!(w.mail().len(), 1);
    w.check(alert.id, Trigger::Scheduled, "2026-12-10 10:00:00")
        .await;
    assert_eq!(w.mail().len(), 2);
    assert_eq!(
        w.kinds(alert.id).await,
        [EventKind::Fired, EventKind::Reminded]
    );
    assert_eq!(
        w.get(alert.id).await.last_sent_at,
        Some(at("2026-12-10 10:00:00"))
    );
}

#[tokio::test]
async fn recipients_are_judged_at_send_time() {
    let w = world().await;
    let card = counting(&w).await;
    let (left, _) = signed_in(&w.state.pool, "left@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (off, _) = signed_in(&w.state.pool, "off@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let (stripped, _) = signed_in(&w.state.pool, "gone@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    for user in [&left, &off, &stripped] {
        let grant = ProjectPermission {
            user_id: user.id,
            project_id: w.project,
            all_folders: true,
            can_browse_tables: false,
        };
        permissions::grant_project(&w.state.pool, &grant)
            .await
            .unwrap();
    }
    let everyone = vec![w.viewer.id, left.id, off.id, stripped.id];
    let alert = w
        .alert(card.id, |a| {
            a.recipients = everyone;
            a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
        })
        .await;
    // One stops it from the email, one is deactivated, one loses the folder.
    alerts::leave(&w.state.pool, alert.id, left.id)
        .await
        .unwrap();
    users::update(&w.state.pool, off.id, Role::Viewer, false, None)
        .await
        .unwrap();
    permissions::revoke_project(&w.state.pool, stripped.id, w.project)
        .await
        .unwrap();

    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00")
        .await;
    let sent: Vec<_> = w.mail().into_iter().flat_map(|m| m.to).collect();
    assert_eq!(sent, ["v@x.com"]);
    let event = &alerts::events(&w.state.pool, alert.id, 1).await.unwrap()[0];
    // Three still on the alert; one of them gets it.
    assert_eq!((event.sent_count, event.recipient_count), (1, 3));
}

#[tokio::test]
async fn a_refused_address_is_recorded_and_the_others_still_get_it() {
    let w = world_with(Behaviour {
        refuse: [("bad@x.com".to_owned(), u32::MAX)].into(),
        ..Behaviour::default()
    })
    .await;
    let (good, _) = signed_in(&w.state.pool, "good@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (bad, _) = signed_in(&w.state.pool, "bad@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let card = counting(&w).await;
    let alert = w
        .alert(card.id, |a| {
            a.recipients = vec![bad.id, good.id];
            a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
        })
        .await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00")
        .await;
    let events = alerts::events(&w.state.pool, alert.id, 1).await.unwrap();
    assert_eq!(events[0].rejected_user_ids, [bad.id]);
    assert_eq!(
        events[0].error_code.as_deref(),
        Some("smtp_recipient_rejected")
    );
    assert_eq!((events[0].sent_count, events[0].recipient_count), (1, 2));
    assert_eq!(w.mail().len(), 1);
    assert_eq!(w.get(alert.id).await.state, State::Met);
}
