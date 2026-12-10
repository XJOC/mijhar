//! The trash (plan 2.37): what moving there hides and holds, what only a
//! trashed record may have done to it, and the limits that count it.

mod common;

use bi_store::StoreError;
use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::alerts::{self, AlertInput, Frequency, Op, Repeat};
use bi_store::repos::reports::{self, Cadence, ReportInput, Weekdays};
use bi_store::repos::tabs::TabError;
use bi_store::repos::trash::{self, Kind};
use bi_store::repos::widgets::{self, WidgetInput};
use bi_store::repos::{dashboards, favorites, locks, public_links, questions};
use sqlx::SqlitePool;
use sqlx::types::chrono::NaiveDateTime;

struct Place {
    folder: i64,
    database: i64,
    user: i64,
}

async fn place(pool: &SqlitePool) -> common::TestResult<Place> {
    Ok(Place {
        folder: common::folder(pool, "f").await?.id,
        database: common::project(pool, "p").await?.id,
        user: common::viewer(pool, "u@x.com").await?.id,
    })
}

fn card(place: &Place) -> WidgetInput {
    WidgetInput {
        question_id: None,
        tab_id: None,
        title: "c".to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        body: None,
        visual_config: VisualConfig::default(),
        rows_sql: None,
        position: 0,
        width: 2,
        height: 2,
        project_id: Some(place.database),
        builder: None,
    }
}

async fn saved(pool: &SqlitePool, place: &Place, title: &str) -> common::TestResult<i64> {
    let input = questions::QuestionInput {
        folder_id: place.folder,
        project_id: place.database,
        title: title.to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        builder: None,
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: Vec::new(),
    };
    Ok(questions::create(pool, &input).await?.id)
}

fn at(text: &str) -> common::TestResult<NaiveDateTime> {
    Ok(NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S")?)
}

/// A report and an alert on `dashboard` and its card, both due at `due`.
async fn watched(
    pool: &SqlitePool,
    place: &Place,
    (dashboard, widget): (i64, i64),
    due: &str,
) -> common::TestResult<(i64, i64)> {
    let report = ReportInput {
        dashboard_id: dashboard,
        name: "r".to_owned(),
        cadence: Cadence::Daily,
        weekdays: Weekdays::from_days(&[0]).ok_or(StoreError::InvalidInput)?,
        month_day: None,
        hour: 8,
        filters: PublicFilters::default(),
        hidden_widgets: Vec::new(),
        paused: false,
        next_run_at: at(due)?,
        recipients: vec![place.user],
    };
    let alert = AlertInput {
        widget_id: widget,
        name: "a".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: at(due)?,
        recipients: vec![place.user],
    };
    Ok((
        reports::create(pool, &report, place.user).await?.id,
        alerts::create(pool, &alert, place.user).await?.id,
    ))
}

/// A dashboard with one card.
async fn board(pool: &SqlitePool, place: &Place) -> common::TestResult<(i64, i64)> {
    let dashboard = common::dashboard(pool, place.folder).await?;
    let widget = widgets::create(pool, dashboard, &card(place)).await?;
    Ok((dashboard, widget.id))
}

fn not_found<T: std::fmt::Debug>(result: Result<T, StoreError>) -> bool {
    matches!(result, Err(StoreError::NotFound))
}

#[tokio::test]
async fn a_dashboard_moves_there_and_back_as_it_was() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (id, widget) = board(&pool, &place).await.unwrap();
    sqlx::query("UPDATE dashboards_all SET updated_at = '2026-01-02 03:04:05' WHERE id = ?")
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();
    let before = dashboards::get(&pool, id).await.unwrap();

    // Only what is in the trash is restored or deleted for good.
    assert!(not_found(trash::restore(&pool, Kind::Dashboard, id).await));
    assert!(not_found(trash::purge(&pool, Kind::Dashboard, id).await));
    assert!(not_found(
        trash::folder_of(&pool, Kind::Dashboard, id).await
    ));

    trash::trash_dashboard(&pool, id).await.unwrap();
    assert!(not_found(trash::trash_dashboard(&pool, id).await));
    assert!(not_found(dashboards::get(&pool, id).await));
    assert!(
        dashboards::list(&pool, place.folder)
            .await
            .unwrap()
            .is_empty()
    );
    assert!(not_found(widgets::get(&pool, widget).await));
    let folder = trash::folder_of(&pool, Kind::Dashboard, id).await.unwrap();
    assert_eq!(folder, place.folder);
    let titles = trash::dashboard_titles(&pool).await.unwrap();
    assert_eq!(titles, [(place.folder, "d".to_owned())]);

    trash::restore(&pool, Kind::Dashboard, id).await.unwrap();
    assert_eq!(dashboards::get(&pool, id).await.unwrap(), before);
    assert!(widgets::get(&pool, widget).await.is_ok());
}

#[tokio::test]
async fn nothing_is_written_on_a_trashed_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (id, widget) = board(&pool, &place).await.unwrap();
    let question = saved(&pool, &place, "q").await.unwrap();
    let input = dashboards::DashboardInput {
        title: "new".to_owned(),
        description: String::new(),
        filters: Vec::new(),
    };
    trash::trash_dashboard(&pool, id).await.unwrap();

    assert!(not_found(
        dashboards::update(&pool, id, place.folder, &input).await
    ));
    let own = widgets::create(&pool, id, &card(&place)).await;
    let placed = WidgetInput::placing(question, None, 1, 2, 2);
    let copied = questions::add_to_dashboard(&pool, id, &placed, &[]).await;
    for result in [own, copied] {
        assert!(
            matches!(result, Err(TabError::Store(StoreError::NotFound))),
            "{result:?}"
        );
    }
    assert!(not_found(widgets::delete(&pool, widget).await));
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM widgets")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 1);
}

#[tokio::test]
async fn a_question_a_card_shows_stays_out_of_the_trash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (dashboard, own_card) = board(&pool, &place).await.unwrap();
    let question = saved(&pool, &place, "q").await.unwrap();
    let placed = WidgetInput::placing(question, None, 1, 2, 2);
    let shown = widgets::create(&pool, dashboard, &placed).await.unwrap();
    let in_use = |result| matches!(result, Err(StoreError::QuestionInUse));
    assert!(in_use(trash::trash_question(&pool, question).await));
    trash::trash_dashboard(&pool, dashboard).await.unwrap();
    assert!(in_use(trash::trash_question(&pool, question).await));
    let on = questions::dashboards_of(&pool, question).await.unwrap();
    assert_eq!((on.dashboards.len(), on.trashed), (0, 1));

    // A card's own question is the card's, and never goes there alone.
    let own: i64 = sqlx::query_scalar("SELECT question_id FROM widgets WHERE id = ?")
        .bind(own_card)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(not_found(trash::trash_question(&pool, own).await));

    trash::restore(&pool, Kind::Dashboard, dashboard)
        .await
        .unwrap();
    widgets::delete(&pool, shown.id).await.unwrap();
    trash::trash_question(&pool, question).await.unwrap();
    assert!(not_found(trash::trash_question(&pool, question).await));
    assert!(not_found(questions::get(&pool, question).await));
    assert!(
        questions::list(&pool, &[place.folder])
            .await
            .unwrap()
            .is_empty()
    );
    // No card places it from there.
    let refused = widgets::create(&pool, dashboard, &placed).await;
    assert!(
        matches!(refused, Err(TabError::Store(StoreError::InvalidInput))),
        "{refused:?}"
    );
    let held = trash::questions(&pool).await.unwrap();
    assert_eq!((held.len(), held[0].title.as_str()), (1, "q"));

    trash::purge(&pool, Kind::Question, question).await.unwrap();
    assert!(trash::questions(&pool).await.unwrap().is_empty());
}

#[tokio::test]
async fn links_reports_and_alerts_are_read_through_their_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let first = board(&pool, &place).await.unwrap();
    let second = board(&pool, &place).await.unwrap();
    // The trashed one has waited longer.
    let (report, alert) = watched(&pool, &place, first, "2026-12-01 08:00:00")
        .await
        .unwrap();
    let (live_report, live_alert) = watched(&pool, &place, second, "2026-12-02 08:00:00")
        .await
        .unwrap();
    let hash = "a".repeat(64);
    public_links::create(&pool, first.0, &hash, &PublicFilters::default(), place.user)
        .await
        .unwrap();
    trash::trash_dashboard(&pool, first.0).await.unwrap();

    assert!(
        public_links::find_by_hash(&pool, &hash)
            .await
            .unwrap()
            .is_none()
    );
    assert!(public_links::list(&pool, None).await.unwrap().is_empty());
    assert!(not_found(reports::get(&pool, report).await));
    assert!(not_found(alerts::get(&pool, alert).await));
    let listed = reports::list(&pool).await.unwrap();
    assert_eq!(
        listed.iter().map(|r| r.id).collect::<Vec<_>>(),
        [live_report]
    );
    let listed = alerts::list(&pool, None).await.unwrap();
    assert_eq!(
        listed.iter().map(|a| a.id).collect::<Vec<_>>(),
        [live_alert]
    );
    // Left out before the limit, so it keeps no other waiting.
    let now = at("2026-12-03 08:00:00").unwrap();
    let due = reports::due(&pool, now, 1).await.unwrap();
    assert_eq!(due.iter().map(|d| d.id).collect::<Vec<_>>(), [live_report]);
    let due = alerts::due(&pool, now, 1).await.unwrap();
    assert_eq!(due.iter().map(|d| d.id).collect::<Vec<_>>(), [live_alert]);
    // The limits still count them.
    assert_eq!(reports::count(&pool).await.unwrap(), 2);
    assert_eq!(alerts::count(&pool).await.unwrap(), 2);

    trash::restore(&pool, Kind::Dashboard, first.0)
        .await
        .unwrap();
    assert!(
        public_links::find_by_hash(&pool, &hash)
            .await
            .unwrap()
            .is_some()
    );
    assert_eq!(reports::due(&pool, now, 1).await.unwrap()[0].id, report);
    assert_eq!(alerts::due(&pool, now, 1).await.unwrap()[0].id, alert);
}

#[tokio::test]
async fn the_favorite_limit_counts_what_the_user_can_see() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let mut ids = Vec::new();
    for _ in 0..=favorites::MAX_PER_USER {
        ids.push(common::dashboard(&pool, place.folder).await.unwrap());
    }
    let (last, first) = ids.split_last().unwrap();
    for id in first {
        favorites::add(&pool, place.user, *id).await.unwrap();
    }
    assert!(matches!(
        favorites::add(&pool, place.user, *last).await,
        Err(favorites::FavoriteError::Full)
    ));
    trash::trash_dashboard(&pool, first[0]).await.unwrap();
    favorites::add(&pool, place.user, *last).await.unwrap();
    // Restored, the favorite is back, one past the limit.
    trash::restore(&pool, Kind::Dashboard, first[0])
        .await
        .unwrap();
    assert_eq!(favorites::ids(&pool, place.user).await.unwrap().len(), 51);
}

#[tokio::test]
async fn the_limit_on_saved_questions_counts_the_trash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    sqlx::query(
        "INSERT INTO questions_all (folder_id, project_id, title, chart_type, sql_query, \
             trashed_at) \
         WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?3) \
         SELECT ?1, ?2, 'q' || i, 'table', 'SELECT 1', \
             CASE WHEN i % 2 = 0 THEN datetime('now') END FROM n",
    )
    .bind(place.folder)
    .bind(place.database)
    .bind(questions::MAX_SAVED)
    .execute(&pool)
    .await
    .unwrap();
    let (dashboard, widget) = board(&pool, &place).await.unwrap();
    assert!(saved(&pool, &place, "one more").await.is_err());
    // Nor does a card's own question become a saved one.
    let refused = questions::save_card(&pool, widget, place.folder, &[]).await;
    assert!(matches!(refused, Err(StoreError::Conflict)), "{refused:?}");
    assert!(widgets::list(&pool, dashboard).await.unwrap().len() == 1);
}

/// A folder moves with what is in the trash, which may be restored there.
#[tokio::test]
async fn the_move_lock_reads_the_trash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (dashboard, widget) = board(&pool, &place).await.unwrap();
    let hash = "b".repeat(64);
    public_links::create(
        &pool,
        dashboard,
        &hash,
        &PublicFilters::default(),
        place.user,
    )
    .await
    .unwrap();
    let other = common::project(&pool, "other").await.unwrap().id;
    let question = saved(
        &pool,
        &Place {
            database: other,
            ..place
        },
        "q",
    )
    .await
    .unwrap();
    alerts_on(&pool, &place, widget).await.unwrap();
    let live = locks::in_folders(&pool, &[place.folder]).await.unwrap();
    trash::trash_dashboard(&pool, dashboard).await.unwrap();
    trash::trash_question(&pool, question).await.unwrap();
    let trashed = locks::in_folders(&pool, &[place.folder]).await.unwrap();
    assert_eq!(trashed, live);
    assert!(trashed.public_link);
    assert_eq!(trashed.sql_databases, [place.database, other]);

    // The lock of the dashboard itself, which restoring asks about.
    let held = locks::of_dashboard(&pool, dashboard).await.unwrap();
    assert!(held.public_link && held.alert_cards.len() == 1);
}

async fn alerts_on(pool: &SqlitePool, place: &Place, widget: i64) -> common::TestResult<()> {
    let alert = AlertInput {
        widget_id: widget,
        name: "a".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: true,
        next_check_at: NaiveDateTime::default(),
        recipients: vec![place.user],
    };
    alerts::create(pool, &alert, place.user).await?;
    Ok(())
}

#[tokio::test]
async fn the_list_carries_what_holds_each_deletion() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (watched_board, widget) = board(&pool, &place).await.unwrap();
    alerts_on(&pool, &place, widget).await.unwrap();
    alerts_on(&pool, &place, widget).await.unwrap();
    let (plain, _) = board(&pool, &place).await.unwrap();
    let question = saved(&pool, &place, "q").await.unwrap();
    for id in [watched_board, plain] {
        trash::trash_dashboard(&pool, id).await.unwrap();
    }
    trash::trash_question(&pool, question).await.unwrap();

    let entries = trash::list(&pool, &[place.folder], 10).await.unwrap();
    assert_eq!(entries.len(), 3);
    let of = |kind, id| {
        entries
            .iter()
            .find(|entry| entry.kind == kind && entry.id == id)
            .unwrap()
    };
    let held = &of(Kind::Dashboard, watched_board).locks;
    assert_eq!(
        held.alert_cards,
        [locks::AlertCard {
            widget_id: widget,
            tab_id: None
        }]
    );
    assert!(!held.public_link && !held.schedule);
    assert_eq!(of(Kind::Dashboard, plain).locks, Default::default());
    assert_eq!(of(Kind::Question, question).title, "q");
    assert!(trash::list(&pool, &[], 10).await.unwrap().is_empty());
    assert_eq!(
        trash::list(&pool, &[place.folder], 2).await.unwrap().len(),
        2
    );
}
