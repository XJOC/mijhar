//! What an admin set on a dashboard, as the locks read it, and the other reads
//! the roles' routes need.

mod common;
mod role_common;

use bi_store::StoreError;
use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters};
use bi_store::models::Role;
use bi_store::repos::alerts::{self, AlertInput, Frequency, Op, Repeat};
use bi_store::repos::locks::{self, AlertCard, DashboardLocks};
use bi_store::repos::reports::{self, Cadence, ReportInput, Weekdays};
use bi_store::repos::{permissions, public_links, roles, tabs, users};
use role_common::{build, role, see};
use sqlx::SqlitePool;
use sqlx::types::chrono::NaiveDateTime;

fn later() -> NaiveDateTime {
    NaiveDateTime::parse_from_str("2027-01-01 00:00:00", "%Y-%m-%d %H:%M:%S").unwrap_or_default()
}

async fn alert(pool: &SqlitePool, widget_id: i64, admin: i64) -> common::TestResult<()> {
    let input = AlertInput {
        widget_id,
        name: "a".to_owned(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        // A paused alert still locks: the admin set it up.
        paused: true,
        next_check_at: later(),
        recipients: vec![admin],
    };
    alerts::create(pool, &input, admin).await?;
    Ok(())
}

async fn schedule(pool: &SqlitePool, dashboard_id: i64, admin: i64) -> common::TestResult<()> {
    let input = ReportInput {
        dashboard_id,
        name: "r".to_owned(),
        cadence: Cadence::Daily,
        weekdays: Weekdays::from_days(&[0]).unwrap_or(Weekdays::NONE),
        month_day: None,
        hour: 8,
        filters: PublicFilters::default(),
        hidden_widgets: Vec::new(),
        paused: true,
        next_run_at: later(),
        recipients: vec![admin],
    };
    reports::create(pool, &input, admin).await?;
    Ok(())
}

#[tokio::test]
async fn a_dashboard_with_nothing_set_on_it_holds_nothing() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = common::folder(&pool, "Sales").await.unwrap();
    let dashboard = common::dashboard(&pool, folder.id).await.unwrap();
    let found = locks::of_dashboard(&pool, dashboard).await.unwrap();
    assert_eq!(found, DashboardLocks::default());
}

#[tokio::test]
async fn links_schedules_and_alerted_cards_are_found_on_their_own_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let admin = users::create_admin(&pool, "a@x.com", "A").await.unwrap().id;
    let alpha = common::project(&pool, "alpha").await.unwrap().id;
    let folder = common::folder(&pool, "Sales").await.unwrap();
    let mine = common::dashboard(&pool, folder.id).await.unwrap();
    let other = common::dashboard(&pool, folder.id).await.unwrap();
    let beta = common::project(&pool, "beta").await.unwrap().id;
    let tab = tabs::add(&pool, mine, "Two", Some("One")).await.unwrap();
    let alerted = common::card(&pool, mine, Some(tab.id), alpha)
        .await
        .unwrap();
    common::card(&pool, mine, Some(tab.id), beta).await.unwrap();
    let elsewhere = common::card(&pool, other, None, alpha).await.unwrap();
    // Two alerts on one card name it once.
    alert(&pool, alerted, admin).await.unwrap();
    alert(&pool, alerted, admin).await.unwrap();
    alert(&pool, elsewhere, admin).await.unwrap();
    public_links::create(
        &pool,
        other,
        &"a".repeat(64),
        &PublicFilters::default(),
        admin,
    )
    .await
    .unwrap();

    let found = locks::of_dashboard(&pool, mine).await.unwrap();
    assert_eq!(
        found,
        DashboardLocks {
            public_link: false,
            schedule: false,
            sql_databases: vec![alpha, beta],
            alert_cards: vec![AlertCard {
                widget_id: alerted,
                tab_id: Some(tab.id),
            }],
        }
    );
    schedule(&pool, mine, admin).await.unwrap();
    public_links::create(
        &pool,
        mine,
        &"b".repeat(64),
        &PublicFilters::default(),
        admin,
    )
    .await
    .unwrap();
    let found = locks::of_dashboard(&pool, mine).await.unwrap();
    assert!(found.public_link && found.schedule);
}

/// A card holds SQL written on its database as its query, when it has no
/// builder definition, or as its rows source; a question without one, a text
/// card and a heading hold none.
#[tokio::test]
async fn the_databases_of_the_sql_on_the_cards_are_listed_once() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let alpha = common::project(&pool, "alpha").await.unwrap().id;
    let beta = common::project(&pool, "beta").await.unwrap().id;
    let folder = common::folder(&pool, "Sales").await.unwrap();
    let dashboard = common::dashboard(&pool, folder.id).await.unwrap();
    let question: i64 = sqlx::query_scalar(
        "INSERT INTO questions_all (project_id, title, chart_type, sql_query, builder_json) \
         VALUES (?, 'q', 'table', 'SELECT 1', '{}') RETURNING id",
    )
    .bind(alpha)
    .fetch_one(&pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO widgets (dashboard_id, question_id, text_kind, body, width, height) VALUES \
         (?1, ?2, NULL, NULL, 2, 2), (?1, NULL, 'text', 'b', 2, 2), \
         (?1, NULL, 'heading', 'h', 24, 1)",
    )
    .bind(dashboard)
    .bind(question)
    .execute(&pool)
    .await
    .unwrap();
    let databases = async || {
        locks::of_dashboard(&pool, dashboard)
            .await
            .unwrap()
            .sql_databases
    };
    assert_eq!(databases().await, Vec::<i64>::new());
    // The question gets a rows source, then two cards written as SQL.
    sqlx::query("UPDATE questions_all SET rows_sql = 'SELECT 2' WHERE builder_json IS NOT NULL")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(databases().await, [alpha]);
    for database in [beta, alpha] {
        common::card(&pool, dashboard, None, database)
            .await
            .unwrap();
    }
    assert_eq!(databases().await, [alpha, beta]);
}

/// Moving a folder asks about every dashboard under it at once.
#[tokio::test]
async fn what_stands_on_the_dashboards_of_some_folders_is_read_together() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let admin = users::create_admin(&pool, "a@x.com", "A").await.unwrap().id;
    let alpha = common::project(&pool, "alpha").await.unwrap().id;
    let top = common::folder(&pool, "Top").await.unwrap().id;
    let under = common::subfolder(&pool, top, "Under").await.unwrap().id;
    let beside = common::folder(&pool, "Beside").await.unwrap().id;
    let here = common::dashboard(&pool, top).await.unwrap();
    let there = common::dashboard(&pool, under).await.unwrap();
    let away = common::dashboard(&pool, beside).await.unwrap();
    let id = common::card(&pool, there, None, alpha).await.unwrap();
    alert(&pool, id, admin).await.unwrap();
    schedule(&pool, here, admin).await.unwrap();
    public_links::create(
        &pool,
        away,
        &"c".repeat(64),
        &PublicFilters::default(),
        admin,
    )
    .await
    .unwrap();

    let found = locks::in_folders(&pool, &[top, under]).await.unwrap();
    assert_eq!(
        found,
        DashboardLocks {
            public_link: false,
            schedule: true,
            sql_databases: vec![alpha],
            alert_cards: vec![AlertCard {
                widget_id: id,
                tab_id: None
            }],
        }
    );
    let found = locks::in_folders(&pool, &[beside]).await.unwrap();
    assert!(found.public_link && !found.schedule);
    let none = locks::in_folders(&pool, &[]).await.unwrap();
    assert_eq!(none, DashboardLocks::default());
}

#[tokio::test]
async fn a_tab_names_its_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = common::folder(&pool, "Sales").await.unwrap();
    let dashboard = common::dashboard(&pool, folder.id).await.unwrap();
    let tab = tabs::add(&pool, dashboard, "Two", Some("One"))
        .await
        .unwrap();
    assert_eq!(tabs::dashboard_of(&pool, tab.id).await.unwrap(), dashboard);
    let missing = tabs::dashboard_of(&pool, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

/// Who holds one of some folders through their role, among the active users.
#[tokio::test]
async fn active_users_are_listed_with_whether_they_hold_one_of_the_folders() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let granted = common::folder(&pool, "granted").await.unwrap().id;
    let other = common::folder(&pool, "other").await.unwrap().id;
    let holds = roles::create(&pool, &role("r", vec![see(other), build(granted)], &[]))
        .await
        .unwrap();
    let elsewhere = roles::create(&pool, &role("s", vec![see(other)], &[]))
        .await
        .unwrap();
    let admin = common::role_id(&pool, "مدير").await.unwrap();
    let nothing = common::role_id(&pool, "مشاهد").await.unwrap();
    let mut ids = Vec::new();
    for (email, role_id, active) in [
        ("admin", admin, true),
        ("role", holds.id, true),
        ("other-role", elsewhere.id, true),
        ("nothing", nothing, true),
        ("gone", holds.id, false),
    ] {
        let email = format!("{email}@x.com");
        let user = users::create(&pool, &email, "", role_id).await.unwrap();
        users::update(&pool, user.id, role_id, active)
            .await
            .unwrap();
        ids.push(user.id);
    }

    let found = permissions::active_users_holding(&pool, &[granted])
        .await
        .unwrap();
    assert_eq!(
        found,
        [
            (ids[0], Role::Admin, false),
            (ids[1], Role::Viewer, true),
            (ids[2], Role::Viewer, false),
            (ids[3], Role::Viewer, false),
        ]
    );
}
