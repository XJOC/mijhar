//! A dashboard written with its tabs and cards in one transaction.

mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Layout};
use bi_store::repos::dashboards::{self, DashboardInput, TabInput};
use bi_store::repos::tabs::{self, TabError};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

fn input() -> DashboardInput {
    DashboardInput {
        title: "Sales".to_owned(),
        description: String::new(),
        layout: Layout::Seamed,
        filters: Vec::new(),
    }
}

fn widget(title: &str, position: i64, width: i64) -> WidgetInput {
    WidgetInput {
        builder: None,
        tab_id: None,
        title: title.to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        body: None,
        visual_config: VisualConfig::default(),
        position,
        width,
        height: 2,
        project_id: None,
        rows_sql: None,
    }
}

fn tab(name: &str, widgets: Vec<WidgetInput>) -> TabInput {
    TabInput {
        name: name.to_owned(),
        widgets,
    }
}

async fn folder_id(pool: &SqlitePool) -> common::TestResult<i64> {
    let project = common::project(pool, "sales").await?;
    Ok(common::folder(pool, project.id, "F").await?.id)
}

async fn counts(pool: &SqlitePool) -> common::TestResult<(i64, i64, i64)> {
    let count = |sql: &'static str| sqlx::query_scalar::<_, i64>(sql).fetch_one(pool);
    Ok((
        count("SELECT COUNT(*) FROM dashboards").await?,
        count("SELECT COUNT(*) FROM dashboard_tabs").await?,
        count("SELECT COUNT(*) FROM widgets").await?,
    ))
}

#[tokio::test]
async fn three_tabs_keep_their_names_order_and_cards() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let list = [
        tab("Sales", vec![widget("a", 0, 2), widget("b", 1, 2)]),
        tab("Costs", vec![widget("c", 2, 4)]),
        tab("Staff", vec![widget("d", 3, 1)]),
    ];

    let dashboard = dashboards::create_with_tabs(&pool, folder, &input(), &list)
        .await
        .unwrap();

    let saved = tabs::list(&pool, dashboard.id).await.unwrap();
    let names: Vec<_> = saved.iter().map(|t| t.name.as_str()).collect();
    assert_eq!(names, ["Sales", "Costs", "Staff"]);
    let positions: Vec<_> = saved.iter().map(|t| t.position).collect();
    assert_eq!(positions, [0, 1, 2]);
    let cards = widgets::list(&pool, dashboard.id).await.unwrap();
    let placed: Vec<_> = cards
        .iter()
        .map(|w| {
            let name = saved
                .iter()
                .find(|t| Some(t.id) == w.tab_id)
                .map(|t| t.name.as_str());
            (w.title.as_str(), name)
        })
        .collect();
    assert_eq!(
        placed,
        [
            ("a", Some("Sales")),
            ("b", Some("Sales")),
            ("c", Some("Costs")),
            ("d", Some("Staff"))
        ]
    );
}

#[tokio::test]
async fn fewer_than_two_tabs_is_refused_and_writes_nothing() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    for list in [vec![], vec![tab("Only", vec![widget("a", 0, 2)])]] {
        let err = dashboards::create_with_tabs(&pool, folder, &input(), &list)
            .await
            .unwrap_err();
        assert!(matches!(err, TabError::Refused(_)));
    }
    assert_eq!(counts(&pool).await.unwrap(), (0, 0, 0));
}

#[tokio::test]
async fn a_repeated_name_is_a_conflict_and_writes_nothing() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let list = [
        tab("Same", vec![widget("a", 0, 2)]),
        tab("Same", vec![widget("b", 1, 2)]),
    ];
    let err = dashboards::create_with_tabs(&pool, folder, &input(), &list)
        .await
        .unwrap_err();
    assert!(matches!(err, TabError::Store(StoreError::Conflict)));
    assert_eq!(counts(&pool).await.unwrap(), (0, 0, 0));
}

#[tokio::test]
async fn a_name_longer_than_sixty_characters_is_refused() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let list = [
        tab(&"ب".repeat(61), vec![widget("a", 0, 2)]),
        tab("Fine", vec![widget("b", 1, 2)]),
    ];
    assert!(
        dashboards::create_with_tabs(&pool, folder, &input(), &list)
            .await
            .is_err()
    );
    assert_eq!(counts(&pool).await.unwrap(), (0, 0, 0));
}

#[tokio::test]
async fn a_failing_card_leaves_no_tab_and_no_dashboard() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    // A width of 9 fails the schema's CHECK on the last card of the last tab.
    let list = [
        tab("One", vec![widget("a", 0, 2)]),
        tab("Two", vec![widget("b", 1, 2), widget("c", 2, 9)]),
    ];
    assert!(
        dashboards::create_with_tabs(&pool, folder, &input(), &list)
            .await
            .is_err()
    );
    assert_eq!(counts(&pool).await.unwrap(), (0, 0, 0));
}
