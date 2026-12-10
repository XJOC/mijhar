//! A card names the database it reads from, whatever folder its dashboard is
//! in.

mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::projects;
use bi_store::repos::tabs::TabError;
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

fn input(project_id: Option<i64>) -> WidgetInput {
    WidgetInput {
        question_id: None,
        builder: None,
        title: "W".to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        visual_config: VisualConfig::default(),
        position: 0,
        width: 2,
        height: 2,
        project_id,
        tab_id: None,
        body: None,
        rows_sql: None,
    }
}

/// A dashboard, and two databases.
struct Place {
    sales: i64,
    analytics: i64,
    folder_id: i64,
    dashboard_id: i64,
}

async fn place(pool: &SqlitePool) -> common::TestResult<Place> {
    let sales = common::project(pool, "sales").await?;
    let analytics = common::project(pool, "analytics").await?;
    let folder = common::folder(pool, "F").await?;
    let dashboard_id = common::dashboard(pool, folder.id).await?;
    Ok(Place {
        sales: sales.id,
        analytics: analytics.id,
        folder_id: folder.id,
        dashboard_id,
    })
}

#[tokio::test]
async fn the_database_is_saved_and_read_back() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let created = widgets::create(&pool, place.dashboard_id, &input(Some(place.analytics)))
        .await
        .unwrap();
    assert_eq!(created.project_id, Some(place.analytics));

    let found = widgets::get(&pool, created.id).await.unwrap();
    assert_eq!(found.widget, created);
    assert_eq!(found.folder_id, place.folder_id);
    let listed = widgets::list(&pool, place.dashboard_id).await.unwrap();
    assert_eq!(listed, std::slice::from_ref(&created));

    let moved = widgets::update(&pool, created.id, &input(Some(place.sales)))
        .await
        .unwrap();
    assert_eq!(moved.project_id, Some(place.sales));
}

#[tokio::test]
async fn one_dashboard_holds_cards_of_several_databases() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let dashboard = DashboardInput {
        title: "D".to_owned(),
        description: String::new(),
        filters: Vec::new(),
    };
    let inputs = [input(Some(place.sales)), input(Some(place.analytics))];
    let created = dashboards::create_with_widgets(&pool, place.folder_id, &dashboard, &inputs)
        .await
        .unwrap();
    let databases: Vec<_> = widgets::list(&pool, created.id)
        .await
        .unwrap()
        .iter()
        .map(|widget| widget.project_id)
        .collect();
    assert_eq!(databases, [Some(place.sales), Some(place.analytics)]);
}

#[tokio::test]
async fn a_missing_database_is_not_found_and_nothing_is_written() {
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

    let created = widgets::create(&pool, place.dashboard_id, &input(Some(place.sales)))
        .await
        .unwrap();
    let moved = widgets::update(&pool, created.id, &input(Some(999))).await;
    assert!(matches!(moved, Err(TabError::Store(StoreError::NotFound))));
    let kept = widgets::get(&pool, created.id).await.unwrap();
    assert_eq!(kept.widget.project_id, Some(place.sales));
}

#[tokio::test]
async fn a_database_cards_read_from_is_not_empty() {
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
