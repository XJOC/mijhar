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

async fn card(pool: &SqlitePool, dashboard: i64, tab: Option<i64>) -> common::TestResult<i64> {
    let id = sqlx::query_scalar(
        "INSERT INTO widgets (dashboard_id, tab_id, title, chart_type, sql_query, \
         visual_config_json) VALUES (?, ?, 'w', 'kpi', 'SELECT 1', '{\"x\":null,\"y\":[]}') \
         RETURNING id",
    )
    .bind(dashboard)
    .bind(tab)
    .fetch_one(pool)
    .await?;
    Ok(id)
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
    let tab = tabs::add(&pool, mine, "Two", Some("One")).await.unwrap();
    let alerted = card(&pool, mine, Some(tab.id)).await.unwrap();
    sqlx::query("UPDATE widgets SET project_id = ? WHERE id = ?")
        .bind(alpha)
        .bind(alerted)
        .execute(&pool)
        .await
        .unwrap();
    card(&pool, mine, Some(tab.id)).await.unwrap();
    let elsewhere = card(&pool, other, None).await.unwrap();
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
            // The card with no database is SQL on one nobody uses.
            sql_databases: vec![0, alpha],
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
    sqlx::query(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query, visual_config_json, \
         width, height, builder_json, body, project_id) VALUES \
         (?1, 'q', 'table', 'SELECT 1', '{}', 2, 2, '{}', NULL, ?2), \
         (?1, '', 'text', '', '{}', 2, 2, NULL, 'b', NULL), \
         (?1, '', 'heading', '', '{}', 4, 1, NULL, 'h', NULL)",
    )
    .bind(dashboard)
    .bind(alpha)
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
    sqlx::query("UPDATE widgets SET rows_sql = 'SELECT 2' WHERE builder_json IS NOT NULL")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(databases().await, [alpha]);
    for database in [beta, alpha] {
        let id = card(&pool, dashboard, None).await.unwrap();
        sqlx::query("UPDATE widgets SET project_id = ? WHERE id = ?")
            .bind(database)
            .bind(id)
            .execute(&pool)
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
    let id = card(&pool, there, None).await.unwrap();
    sqlx::query("UPDATE widgets SET project_id = ? WHERE id = ?")
        .bind(alpha)
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();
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
