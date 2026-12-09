//! A widget that reads from another project than its dashboard's.

mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::models::Layout;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::projects;
use bi_store::repos::tabs::TabError;
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

fn input(project_id: Option<i64>) -> WidgetInput {
    WidgetInput {
        builder: None,
        title: "W".to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        visual_config: VisualConfig {
            x: None,
            y: Vec::new(),
            money: Vec::new(),
            ..Default::default()
        },
        position: 0,
        width: 2,
        height: 2,
        project_id,
        tab_id: None,
        body: None,
        rows_sql: None,
    }
}

/// A dashboard in project "sales", and a second project "analytics" with no
/// folder of its own.
struct Place {
    sales: i64,
    analytics: i64,
    folder_id: i64,
    dashboard_id: i64,
}

async fn place(pool: &SqlitePool) -> common::TestResult<Place> {
    let sales = common::project(pool, "sales").await?;
    let analytics = common::project(pool, "analytics").await?;
    let folder = common::folder(pool, sales.id, "F").await?;
    let dashboard_id = common::dashboard(pool, folder.id).await?;
    Ok(Place {
        sales: sales.id,
        analytics: analytics.id,
        folder_id: folder.id,
        dashboard_id,
    })
}

async fn stored_project(pool: &SqlitePool, widget_id: i64) -> common::TestResult<Option<i64>> {
    let stored = sqlx::query_scalar("SELECT project_id FROM widgets WHERE id = ?")
        .bind(widget_id)
        .fetch_one(pool)
        .await?;
    Ok(stored)
}

#[tokio::test]
async fn another_project_is_saved_and_read_back() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let created = widgets::create(&pool, place.dashboard_id, &input(Some(place.analytics)))
        .await
        .unwrap();
    assert_eq!(created.project_id, Some(place.analytics));

    let found = widgets::get(&pool, created.id).await.unwrap();
    assert_eq!(found.widget, created);
    assert_eq!(found.folder_id, place.folder_id);
    assert_eq!(found.dashboard_project_id, place.sales);
    assert_eq!(found.project_id, place.analytics);
    let listed = widgets::list(&pool, place.dashboard_id).await.unwrap();
    assert_eq!(listed, [created]);
}

#[tokio::test]
async fn the_dashboard_project_is_stored_as_null() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let created = widgets::create(&pool, place.dashboard_id, &input(Some(place.sales)))
        .await
        .unwrap();
    assert_eq!(created.project_id, None);
    assert_eq!(stored_project(&pool, created.id).await.unwrap(), None);
    let found = widgets::get(&pool, created.id).await.unwrap();
    assert_eq!(found.project_id, place.sales);

    // An update moves it out and back; back is `NULL` again.
    let moved = widgets::update(&pool, created.id, &input(Some(place.analytics)))
        .await
        .unwrap();
    assert_eq!(moved.project_id, Some(place.analytics));
    let back = widgets::update(&pool, created.id, &input(Some(place.sales)))
        .await
        .unwrap();
    assert_eq!(back.project_id, None);
    assert_eq!(stored_project(&pool, created.id).await.unwrap(), None);
}

#[tokio::test]
async fn written_with_its_dashboard_it_keeps_the_same_rule() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let dashboard = DashboardInput {
        title: "D".to_owned(),
        description: String::new(),
        layout: Layout::Seamed,
        filters: Vec::new(),
    };
    let inputs = [
        input(None),
        input(Some(place.sales)),
        input(Some(place.analytics)),
    ];
    let created = dashboards::create_with_widgets(&pool, place.folder_id, &dashboard, &inputs)
        .await
        .unwrap();
    let projects: Vec<_> = widgets::list(&pool, created.id)
        .await
        .unwrap()
        .iter()
        .map(|widget| widget.project_id)
        .collect();
    assert_eq!(projects, [None, None, Some(place.analytics)]);
}

#[tokio::test]
async fn a_missing_project_is_not_found_and_nothing_is_written() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let orphan = widgets::create(&pool, place.dashboard_id, &input(Some(999))).await;
    assert!(matches!(orphan, Err(TabError::Store(StoreError::NotFound))));
    assert!(
        widgets::list(&pool, place.dashboard_id)
            .await
            .unwrap()
            .is_empty()
    );

    let created = widgets::create(&pool, place.dashboard_id, &input(None))
        .await
        .unwrap();
    let moved = widgets::update(&pool, created.id, &input(Some(999))).await;
    assert!(matches!(moved, Err(TabError::Store(StoreError::NotFound))));
    assert_eq!(stored_project(&pool, created.id).await.unwrap(), None);
}

#[tokio::test]
async fn a_project_a_widget_elsewhere_reads_from_is_not_empty() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let created = widgets::create(&pool, place.dashboard_id, &input(Some(place.analytics)))
        .await
        .unwrap();

    let refused = projects::delete(&pool, place.analytics).await;
    assert!(matches!(refused, Err(StoreError::NotEmpty)));
    projects::get(&pool, place.analytics).await.unwrap();

    widgets::delete(&pool, created.id).await.unwrap();
    projects::delete(&pool, place.analytics).await.unwrap();
}
