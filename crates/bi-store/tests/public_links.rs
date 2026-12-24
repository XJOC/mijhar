mod common;

use std::time::Duration;

use bi_store::StoreError;
use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters};
use bi_store::repos::alerts::{self, AlertInput, Frequency, Op, Repeat};
use bi_store::repos::public_links::{self, MAX_PER_DASHBOARD, MAX_TOTAL, PublicLinkListing};
use bi_store::repos::reports::{self, Cadence, ReportInput, Weekdays};
use bi_store::repos::users;
use sqlx::SqlitePool;

fn hash(n: i64) -> String {
    format!("{n:064x}")
}

fn filters(city: &str) -> PublicFilters {
    PublicFilters([("city".to_owned(), vec![city.to_owned()])].into())
}

/// A user and a dashboard in folder "Sales" of project "Retail".
async fn seed(pool: &SqlitePool) -> common::TestResult<(i64, i64)> {
    let user = users::create_admin(pool, "admin@x.com", "Maker").await?;
    let project = common::folder(pool, "Retail").await?;
    let folder = common::subfolder(pool, project.id, "Sales").await?;
    let dashboard = common::dashboard(pool, folder.id).await?;
    Ok((user.id, dashboard))
}

async fn make(
    pool: &SqlitePool,
    dashboard: i64,
    n: i64,
    user: i64,
) -> common::TestResult<Option<PublicLinkListing>> {
    let none = PublicFilters::default();
    Ok(public_links::create(pool, dashboard, &hash(n), &none, user).await?)
}

#[tokio::test]
async fn a_link_is_listed_with_the_names_of_what_it_opens_and_who_made_it() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let made = public_links::create(&pool, dashboard, &hash(1), &filters("Riyadh"), user)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (
            made.dashboard_title.as_str(),
            made.folder_name.as_str(),
            made.project_name.as_str(),
            made.created_by_name.as_str()
        ),
        ("d", "Sales", "Retail", "Maker")
    );
    assert_eq!(made.filters, filters("Riyadh"));
    assert_eq!(made.last_opened_at, None);

    let listed = public_links::list(&pool, None).await.unwrap();
    assert_eq!(listed, [made]);
}

#[tokio::test]
async fn the_list_is_newest_first_and_can_be_narrowed_to_one_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, first) = seed(&pool).await.unwrap();
    let folder = common::folder(&pool, "Other").await.unwrap();
    let second = common::dashboard(&pool, folder.id).await.unwrap();
    for (n, dashboard) in [(1, first), (2, second), (3, first)] {
        assert!(make(&pool, dashboard, n, user).await.unwrap().is_some());
    }
    let ids = |list: Vec<PublicLinkListing>| -> Vec<i64> {
        list.into_iter().map(|link| link.id).collect()
    };
    let all = public_links::list(&pool, None).await.unwrap();
    assert_eq!(ids(all), [3, 2, 1]);
    let one = public_links::list(&pool, Some(first)).await.unwrap();
    assert_eq!(ids(one), [3, 1]);
    assert!(
        public_links::list(&pool, Some(999))
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn the_twenty_first_link_of_a_dashboard_is_refused_and_another_dashboard_is_not() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    for n in 0..MAX_PER_DASHBOARD {
        assert!(
            make(&pool, dashboard, n, user).await.unwrap().is_some(),
            "link {n}"
        );
    }
    assert!(make(&pool, dashboard, 99, user).await.unwrap().is_none());

    let folder = common::folder(&pool, "Other").await.unwrap();
    let other = common::dashboard(&pool, folder.id).await.unwrap();
    assert!(make(&pool, other, 99, user).await.unwrap().is_some());
}

#[tokio::test]
async fn the_two_hundred_and_first_link_of_the_instance_is_refused() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, first) = seed(&pool).await.unwrap();
    let mut dashboard = first;
    for n in 0..MAX_TOTAL {
        if n % MAX_PER_DASHBOARD == 0 && n > 0 {
            let folder = common::folder(&pool, &format!("F{n}")).await.unwrap();
            dashboard = common::dashboard(&pool, folder.id).await.unwrap();
        }
        assert!(
            make(&pool, dashboard, n, user).await.unwrap().is_some(),
            "link {n}"
        );
    }
    let folder = common::folder(&pool, "Last").await.unwrap();
    let fresh = common::dashboard(&pool, folder.id).await.unwrap();
    assert!(make(&pool, fresh, 999, user).await.unwrap().is_none());
}

/// Two requests that both read "19 links" must not both write the 20th.
#[tokio::test]
async fn requests_at_once_cannot_pass_the_limit() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let tasks: Vec<_> = (0..40)
        .map(|n| {
            let pool = pool.clone();
            tokio::spawn(async move { make(&pool, dashboard, n, user).await.unwrap() })
        })
        .collect();
    let mut made = 0;
    for task in tasks {
        if task.await.unwrap().is_some() {
            made += 1;
        }
    }
    assert_eq!(made, MAX_PER_DASHBOARD);
    let stored = public_links::list(&pool, Some(dashboard)).await.unwrap();
    assert_eq!(i64::try_from(stored.len()).unwrap(), MAX_PER_DASHBOARD);
}

#[tokio::test]
async fn a_missing_dashboard_is_not_found_and_a_repeated_hash_is_a_conflict() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let none = PublicFilters::default();
    let missing = public_links::create(&pool, 999, &hash(1), &none, user).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    assert!(make(&pool, dashboard, 1, user).await.unwrap().is_some());
    let again = public_links::create(&pool, dashboard, &hash(1), &none, user).await;
    assert!(matches!(again, Err(StoreError::Conflict)));
}

#[tokio::test]
async fn a_link_is_found_by_its_hash_alone_and_deleting_it_ends_that() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let made = public_links::create(&pool, dashboard, &hash(7), &filters("Jeddah"), user)
        .await
        .unwrap()
        .unwrap();
    let unknown = public_links::find_by_hash(&pool, &hash(8)).await.unwrap();
    assert!(unknown.is_none());
    let found = public_links::find_by_hash(&pool, &hash(7))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(
        (
            found.id,
            found.dashboard_id,
            found.filters,
            found.created_by
        ),
        (made.id, dashboard, filters("Jeddah"), user)
    );

    public_links::delete(&pool, made.id).await.unwrap();
    let gone = public_links::find_by_hash(&pool, &hash(7)).await.unwrap();
    assert!(gone.is_none());
    assert!(matches!(
        public_links::delete(&pool, made.id).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn deleting_the_dashboard_deletes_its_links() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    assert!(make(&pool, dashboard, 1, user).await.unwrap().is_some());
    common::delete_dashboard(&pool, dashboard).await.unwrap();
    assert!(public_links::list(&pool, None).await.unwrap().is_empty());
}

async fn opened_at(pool: &SqlitePool, id: i64) -> common::TestResult<Option<String>> {
    Ok(
        sqlx::query_scalar("SELECT last_opened_at FROM public_links WHERE id = ?")
            .bind(id)
            .fetch_one(pool)
            .await?,
    )
}

#[tokio::test]
async fn last_opened_is_written_once_in_ten_minutes() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let made = make(&pool, dashboard, 1, user).await.unwrap().unwrap();
    assert_eq!(opened_at(&pool, made.id).await.unwrap(), None);

    public_links::touch_opened(&pool, made.id).await.unwrap();
    assert!(opened_at(&pool, made.id).await.unwrap().is_some());

    // Nine minutes old: left alone. Eleven: written again.
    for (age, rewritten) in [(9, false), (11, true)] {
        sqlx::query("UPDATE public_links SET last_opened_at = datetime('now', ?) WHERE id = ?")
            .bind(format!("-{age} minutes"))
            .bind(made.id)
            .execute(&pool)
            .await
            .unwrap();
        let before = opened_at(&pool, made.id).await.unwrap().unwrap();
        public_links::touch_opened(&pool, made.id).await.unwrap();
        let after = opened_at(&pool, made.id).await.unwrap().unwrap();
        assert_eq!(before != after, rewritten, "{age} minutes old");
    }
}

#[tokio::test]
async fn debug_does_not_print_the_hash() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    let secret = hash(0xabc);
    public_links::create(&pool, dashboard, &secret, &PublicFilters::default(), user)
        .await
        .unwrap();
    let found = public_links::find_by_hash(&pool, &secret)
        .await
        .unwrap()
        .unwrap();
    let printed = format!("{found:?}");
    assert!(!printed.contains(&secret), "{printed}");
    assert!(printed.contains("<redacted>"));
}

#[tokio::test]
async fn stored_filters_that_do_not_fit_the_type_fail_to_read() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (user, dashboard) = seed(&pool).await.unwrap();
    assert!(make(&pool, dashboard, 1, user).await.unwrap().is_some());
    for bad in [r#"{"city":"Riyadh"}"#, r#"["a"]"#, r#"{"city":[1]}"#] {
        sqlx::query("UPDATE public_links SET filters_json = ?")
            .bind(bad)
            .execute(&pool)
            .await
            .unwrap();
        let read = public_links::find_by_hash(&pool, &hash(1)).await;
        assert!(read.is_err(), "{bad}");
    }
}

// Imports use the unstamped entry points, including for paused subscriptions.
fn paused(board: i64, watched: i64, hidden: i64, user: i64) -> (AlertInput, ReportInput) {
    let alert = AlertInput {
        widget_id: watched,
        name: "Watch".into(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: true,
        next_check_at: Default::default(),
        recipients: vec![user],
    };
    let report = ReportInput {
        dashboard_id: board,
        name: "Daily".into(),
        cadence: Cadence::Daily,
        weekdays: Weekdays::NONE,
        month_day: None,
        hour: 8,
        filters: PublicFilters::default(),
        hidden_widgets: vec![hidden],
        paused: true,
        next_run_at: Default::default(),
        recipients: vec![user],
    };
    (alert, report)
}

const LINKED: &str = r#"UPDATE dashboards_all SET filters_json = '[
        {"name":"region","label":"Region","kind":"text","multiple":false,"allowed_values":[]},
        {"name":"city","label":"City","kind":"text","multiple":false,"allowed_values":[],
         "depends_on":"region"}]'"#;
const PLACED: &str = r#"UPDATE questions_all SET folder_id = (SELECT folder_id FROM dashboards_all),
        filters_json = '[{"name":"city","label":"City","kind":"text","multiple":false,
                          "allowed_values":[],"depends_on":"region"}]'
        WHERE id = (SELECT max(question_id) FROM widgets)"#;
const PERIOD: &str = r#"UPDATE questions_all SET visual_config_json = '{
        "x":"day","y":["sales"],"period":{"from":"first","to":"last","time_zone":"UTC",
        "coverage_start":"2024-01-01","coverage_end":"2025-01-01","comparison":"previous"}}'
        WHERE id = (SELECT max(question_id) FROM widgets)"#;
const METRIC: &str = r#"
        INSERT INTO questions_all (folder_id, project_id, title, chart_type, sql_query)
        SELECT d.folder_id, p.id, 'Source', 'table', 'SELECT 1' FROM dashboards_all d, projects p;
        INSERT INTO catalog_models (question_id, project_id, revision, definition_json)
        SELECT id, project_id, 1, '{"fields":[{"key":"day"}]}' FROM questions_all
        WHERE folder_id IS NOT NULL;
        INSERT INTO catalog_metrics (model_id, revision, name, formula_json)
        SELECT id, 1, 'Sales', '{}' FROM catalog_models;
        UPDATE questions_all SET sql_query = '' WHERE id = (SELECT max(question_id) FROM widgets);
        INSERT INTO metric_uses (widget_id, metric_id, bindings_json)
        SELECT (SELECT max(id) FROM widgets), id, '{}' FROM catalog_metrics;
        UPDATE catalog_metrics SET active = 0;"#;

#[tokio::test]
async fn all_pins_check_the_committed_board_after_waiting_for_an_edit() -> common::TestResult<()> {
    // Leave the hidden period beyond the first batch of ordinary cards.
    for (edit, extra) in [(LINKED, 0), (PLACED, 0), (PERIOD, 31), (METRIC, 0)] {
        let (_dir, pool) = common::fresh_db().await?;
        let (user, board) = seed(&pool).await?;
        let project = common::project(&pool, "sales").await?.id;
        let watched = common::card(&pool, board, None, project).await?;
        for _ in 0..extra {
            common::card(&pool, board, None, project).await?;
        }
        let hidden = common::card(&pool, board, None, project).await?;
        let (alert, report) = paused(board, watched, hidden, user);
        let token = hash(1);
        let mut writer = pool.begin_with("BEGIN IMMEDIATE").await?;
        public_links::require_shareable(&mut writer, board).await?;
        sqlx::raw_sql(edit).execute(&mut *writer).await?;
        let attempts = async {
            tokio::join!(
                public_links::create(&pool, board, &token, &report.filters, user),
                reports::create(&pool, &report, user),
                alerts::create(&pool, &alert, user),
            )
        };
        tokio::pin!(attempts);
        assert!(
            tokio::time::timeout(Duration::from_millis(50), &mut attempts)
                .await
                .is_err()
        );
        writer.commit().await?;
        let (link, schedule, check) = attempts.await;
        assert!(matches!(link, Err(StoreError::InvalidInput)), "{edit}");
        assert!(matches!(schedule, Err(StoreError::InvalidInput)), "{edit}");
        assert!(matches!(check, Err(StoreError::InvalidInput)), "{edit}");
        assert!(public_links::list(&pool, None).await?.is_empty());
        assert_eq!(reports::count(&pool).await?, 0);
        assert_eq!(alerts::count(&pool).await?, 0);
    }
    Ok(())
}
