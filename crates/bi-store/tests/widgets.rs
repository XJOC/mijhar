mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

fn input(title: &str, position: i64) -> WidgetInput {
    WidgetInput {
        title: title.to_owned(),
        chart_type: ChartType::Bar,
        sql_query: "SELECT city, SUM(total) FROM orders GROUP BY city".to_owned(),
        visual_config: VisualConfig {
            x: Some("city".to_owned()),
            y: vec!["total".to_owned()],
            money: vec!["total".to_owned()],
        },
        position,
        width: 2,
        // Not the column default, so an insert that leaves it out shows.
        height: 3,
        project_id: None,
    }
}

/// A dashboard inside a folder of project "sales", with the ids along the way.
struct Place {
    project_id: i64,
    folder_id: i64,
    dashboard_id: i64,
}

async fn place(pool: &SqlitePool) -> common::TestResult<Place> {
    let project = common::project(pool, "sales").await?;
    let folder = common::folder(pool, project.id, "F").await?;
    let dashboard_id = common::dashboard(pool, folder.id).await?;
    Ok(Place {
        project_id: project.id,
        folder_id: folder.id,
        dashboard_id,
    })
}

#[tokio::test]
async fn visual_config_round_trip_and_project_ids() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let created = widgets::create(&pool, place.dashboard_id, &input("W", 0))
        .await
        .unwrap();
    assert_eq!(created.visual_config, input("W", 0).visual_config);
    assert_eq!(created.chart_type, ChartType::Bar);
    assert_eq!(created.height, 3);

    let found = widgets::get(&pool, created.id).await.unwrap();
    assert_eq!(found.widget, created);
    assert_eq!(found.folder_id, place.folder_id);
    assert_eq!(found.project_id, place.project_id);

    let mut changed = input("W2", 1);
    changed.chart_type = ChartType::Kpi;
    changed.visual_config = VisualConfig {
        x: None,
        y: vec!["a".to_owned(), "b".to_owned()],
        money: vec!["b".to_owned(), "a".to_owned()],
    };
    changed.width = 4;
    changed.height = 1;
    let updated = widgets::update(&pool, created.id, &changed).await.unwrap();
    assert_eq!(updated.title, "W2");
    assert_eq!(updated.chart_type, ChartType::Kpi);
    assert_eq!(updated.visual_config, changed.visual_config);
    assert_eq!(updated.width, 4);
    assert_eq!(updated.height, 1);
    assert_eq!(
        widgets::get(&pool, created.id).await.unwrap().widget,
        updated
    );
}

#[tokio::test]
async fn width_outside_one_to_four_is_rejected() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    for width in [0, 5] {
        let mut bad = input("W", 0);
        bad.width = width;
        let err = widgets::create(&pool, place.dashboard_id, &bad)
            .await
            .unwrap_err();
        assert!(matches!(err, StoreError::Database(_)), "width {width}");
    }
    let stored = widgets::list(&pool, place.dashboard_id).await.unwrap();
    assert!(stored.is_empty());

    let created = widgets::create(&pool, place.dashboard_id, &input("W", 0))
        .await
        .unwrap();
    let mut bad = input("W", 0);
    bad.width = 5;
    let err = widgets::update(&pool, created.id, &bad).await.unwrap_err();
    assert!(matches!(err, StoreError::Database(_)));
    let unchanged = widgets::get(&pool, created.id).await.unwrap();
    assert_eq!(unchanged.widget.width, 2);
}

#[tokio::test]
async fn unknown_chart_type_does_not_pass() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    assert!(serde_json::from_str::<ChartType>(r#""donut""#).is_err());
    assert_eq!(
        serde_json::from_str::<ChartType>(r#""pie""#).unwrap(),
        ChartType::Pie
    );

    let decoded = sqlx::query_scalar::<_, ChartType>("SELECT 'donut'")
        .fetch_one(&pool)
        .await;
    assert!(decoded.is_err());

    let place = place(&pool).await.unwrap();
    let raw = sqlx::query(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query) \
         VALUES (?, 'w', 'donut', 'SELECT 1')",
    )
    .bind(place.dashboard_id)
    .execute(&pool)
    .await;
    assert!(raw.is_err());
}

#[tokio::test]
async fn list_is_ordered_by_position() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let third = widgets::create(&pool, place.dashboard_id, &input("C", 3))
        .await
        .unwrap();
    let first = widgets::create(&pool, place.dashboard_id, &input("A", 1))
        .await
        .unwrap();
    let second = widgets::create(&pool, place.dashboard_id, &input("B", 2))
        .await
        .unwrap();

    let ids: Vec<i64> = widgets::list(&pool, place.dashboard_id)
        .await
        .unwrap()
        .iter()
        .map(|w| w.id)
        .collect();
    assert_eq!(ids, [first.id, second.id, third.id]);
}

#[tokio::test]
async fn unknown_field_in_stored_visual_config_is_an_error() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let created = widgets::create(&pool, place.dashboard_id, &input("W", 0))
        .await
        .unwrap();
    sqlx::query("UPDATE widgets SET visual_config_json = ? WHERE id = ?")
        .bind(r#"{"x":null,"y":[],"colors":["red"]}"#)
        .bind(created.id)
        .execute(&pool)
        .await
        .unwrap();

    let err = widgets::get(&pool, created.id).await.unwrap_err();
    assert!(matches!(err, StoreError::Database(sqlx::Error::Decode(_))));
    let err = widgets::list(&pool, place.dashboard_id).await.unwrap_err();
    assert!(matches!(err, StoreError::Database(sqlx::Error::Decode(_))));
}

#[tokio::test]
async fn visual_config_saved_before_money_reads_as_no_money() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let created = widgets::create(&pool, place.dashboard_id, &input("W", 0))
        .await
        .unwrap();
    sqlx::query("UPDATE widgets SET visual_config_json = ? WHERE id = ?")
        .bind(r#"{"x":"city","y":["total"]}"#)
        .bind(created.id)
        .execute(&pool)
        .await
        .unwrap();

    let found = widgets::get(&pool, created.id).await.unwrap();
    assert_eq!(
        found.widget.visual_config,
        VisualConfig {
            x: Some("city".to_owned()),
            y: vec!["total".to_owned()],
            money: vec![],
        }
    );
}

#[tokio::test]
async fn missing_dashboard_or_widget_is_not_found() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let orphan = widgets::create(&pool, 999, &input("W", 0)).await;
    assert!(matches!(orphan, Err(StoreError::NotFound)));

    let place = place(&pool).await.unwrap();
    let created = widgets::create(&pool, place.dashboard_id, &input("W", 0))
        .await
        .unwrap();
    widgets::delete(&pool, created.id).await.unwrap();
    assert!(matches!(
        widgets::get(&pool, created.id).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        widgets::update(&pool, created.id, &input("W", 0)).await,
        Err(StoreError::NotFound)
    ));
    assert!(matches!(
        widgets::delete(&pool, created.id).await,
        Err(StoreError::NotFound)
    ));
}
