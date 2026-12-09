mod common;

use bi_store::StoreError;
use bi_store::json_fields::{DashboardFilter, FilterKind, VisualConfig};
use bi_store::models::{ChartType, Widget};
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

fn filter(name: &str, kind: FilterKind) -> DashboardFilter {
    DashboardFilter {
        name: name.to_owned(),
        label: format!("Label {name}"),
        kind,
        multiple: kind == FilterKind::Text,
        allowed_values: vec!["a".to_owned(), "b".to_owned()],
        values_query: None,
        range_to: None,
    }
}

fn input(title: &str, filters: Vec<DashboardFilter>) -> DashboardInput {
    DashboardInput {
        title: title.to_owned(),
        description: String::new(),
        filters,
    }
}

async fn folder_id(pool: &SqlitePool) -> common::TestResult<i64> {
    let project = common::project(pool, "sales").await?;
    Ok(common::folder(pool, project.id, "F").await?.id)
}

#[tokio::test]
async fn filters_round_trip() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let filters = vec![
        filter("city", FilterKind::Text),
        filter("total", FilterKind::Number),
        filter("from", FilterKind::Date),
    ];
    let created = dashboards::create(&pool, folder, &input("Sales", filters.clone()))
        .await
        .unwrap();
    assert_eq!(created.folder_id, folder);
    assert_eq!(created.filters, filters);
    assert_eq!(dashboards::get(&pool, created.id).await.unwrap(), created);

    let mut changed = input("Sales 2", vec![filter("city", FilterKind::Date)]);
    changed.description = "monthly".to_owned();
    let updated = dashboards::update(&pool, created.id, folder, &changed)
        .await
        .unwrap();
    assert_eq!(updated.title, "Sales 2");
    assert_eq!(updated.description, "monthly");
    assert_eq!(updated.filters, changed.filters);
    assert_eq!(dashboards::get(&pool, created.id).await.unwrap(), updated);
}

#[tokio::test]
async fn unknown_field_in_stored_json_is_an_error() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let created = dashboards::create(&pool, folder, &input("D", vec![]))
        .await
        .unwrap();
    sqlx::query("UPDATE dashboards SET filters_json = ? WHERE id = ?")
        .bind(
            r#"[{"name":"city","label":"City","kind":"text","multiple":false,
                "allowed_values":[],"color":"red"}]"#,
        )
        .bind(created.id)
        .execute(&pool)
        .await
        .unwrap();

    let err = dashboards::get(&pool, created.id).await.unwrap_err();
    assert!(matches!(err, StoreError::Database(sqlx::Error::Decode(_))));
    assert_eq!(err.code(), "internal");
}

#[tokio::test]
async fn duplicate_filter_name_is_rejected() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let twice = vec![
        filter("city", FilterKind::Text),
        filter("city", FilterKind::Date),
    ];

    let err = dashboards::create(&pool, folder, &input("D", twice.clone()))
        .await
        .unwrap_err();
    assert!(matches!(err, StoreError::Conflict));
    assert_eq!(err.code(), "conflict");
    assert!(dashboards::list(&pool, folder).await.unwrap().is_empty());

    let created = dashboards::create(&pool, folder, &input("D", vec![]))
        .await
        .unwrap();
    let err = dashboards::update(&pool, created.id, folder, &input("D", twice))
        .await
        .unwrap_err();
    assert!(matches!(err, StoreError::Conflict));
}

#[tokio::test]
async fn missing_folder_or_dashboard_is_not_found() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let err = dashboards::create(&pool, 999, &input("D", vec![]))
        .await
        .unwrap_err();
    assert!(matches!(err, StoreError::NotFound));
    assert_eq!(err.code(), "not_found");

    let missing = dashboards::get(&pool, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    let missing = dashboards::update(&pool, 999, 1, &input("D", vec![])).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    let missing = dashboards::delete(&pool, 999).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
}

#[tokio::test]
async fn list_returns_summaries_by_title() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let b = dashboards::create(&pool, folder, &input("B", vec![]))
        .await
        .unwrap();
    let a = dashboards::create(&pool, folder, &input("A", vec![]))
        .await
        .unwrap();

    let list = dashboards::list(&pool, folder).await.unwrap();
    let ids: Vec<i64> = list.iter().map(|d| d.id).collect();
    assert_eq!(ids, [a.id, b.id]);
    assert_eq!(list[0].title, "A");
    assert!(dashboards::list(&pool, 999).await.unwrap().is_empty());
}

#[tokio::test]
async fn deleting_a_dashboard_deletes_its_widgets() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let created = dashboards::create(&pool, folder, &input("D", vec![]))
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO widgets (dashboard_id, title, chart_type, sql_query) \
         VALUES (?, 'w', 'kpi', 'SELECT 1')",
    )
    .bind(created.id)
    .execute(&pool)
    .await
    .unwrap();

    dashboards::delete(&pool, created.id).await.unwrap();
    let widgets: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM widgets")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(widgets, 0);
    let again = dashboards::get(&pool, created.id).await;
    assert!(matches!(again, Err(StoreError::NotFound)));
}

fn widget(title: &str, position: i64, width: i64) -> WidgetInput {
    WidgetInput {
        builder: None,
        title: title.to_owned(),
        chart_type: ChartType::Line,
        sql_query: format!("SELECT day, total FROM sales -- {title}"),
        visual_config: VisualConfig {
            x: Some("day".to_owned()),
            y: vec!["total".to_owned()],
            money: vec![],
            ..Default::default()
        },
        position,
        width,
        // Not the column default, so an insert that leaves it out shows.
        height: 3,
        project_id: None,
        tab_id: None,
        body: None,
        rows_sql: None,
    }
}

/// What a widget holds apart from its ids and timestamps.
fn content(w: &Widget) -> (String, ChartType, String, VisualConfig, i64, i64, i64) {
    let config = w.visual_config.clone();
    (
        w.title.clone(),
        w.chart_type,
        w.sql_query.clone(),
        config,
        w.position,
        w.width,
        w.height,
    )
}

async fn widget_count(pool: &SqlitePool) -> common::TestResult<i64> {
    Ok(sqlx::query_scalar("SELECT COUNT(*) FROM widgets")
        .fetch_one(pool)
        .await?)
}

#[tokio::test]
async fn a_failing_widget_leaves_no_dashboard_and_no_widget() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    // A width outside 1 to 4 fails the schema's CHECK on the third insert.
    let three = [widget("a", 0, 2), widget("b", 1, 2), widget("c", 2, 9)];

    let result = dashboards::create_with_widgets(&pool, folder, &input("D", vec![]), &three).await;
    assert!(result.is_err());
    assert!(dashboards::list(&pool, folder).await.unwrap().is_empty());
    assert_eq!(widget_count(&pool).await.unwrap(), 0);
}

#[tokio::test]
async fn writing_together_matches_writing_one_by_one() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let dashboard = input("Sales", vec![filter("city", FilterKind::Text)]);
    let list = [widget("a", 0, 4), widget("b", 1, 1)];

    let apart = dashboards::create(&pool, folder, &dashboard).await.unwrap();
    for w in &list {
        widgets::create(&pool, apart.id, w).await.unwrap();
    }
    let together = dashboards::create_with_widgets(&pool, folder, &dashboard, &list)
        .await
        .unwrap();

    assert_eq!(dashboards::get(&pool, together.id).await.unwrap(), together);
    assert_eq!(together.folder_id, apart.folder_id);
    assert_eq!(together.title, apart.title);
    assert_eq!(together.description, apart.description);
    assert_eq!(together.filters, apart.filters);
    let apart_widgets = widgets::list(&pool, apart.id).await.unwrap();
    let together_widgets = widgets::list(&pool, together.id).await.unwrap();
    assert_eq!(
        together_widgets.iter().map(content).collect::<Vec<_>>(),
        apart_widgets.iter().map(content).collect::<Vec<_>>()
    );
    assert_eq!(together_widgets.len(), 2);
}

#[tokio::test]
async fn writing_together_keeps_the_create_errors() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let twice = vec![
        filter("city", FilterKind::Text),
        filter("city", FilterKind::Date),
    ];
    let one = [widget("a", 0, 2)];

    let err = dashboards::create_with_widgets(&pool, folder, &input("D", twice), &one)
        .await
        .unwrap_err();
    assert!(matches!(err, StoreError::Conflict));
    let err = dashboards::create_with_widgets(&pool, 999, &input("D", vec![]), &one)
        .await
        .unwrap_err();
    assert!(matches!(err, StoreError::NotFound));
    assert_eq!(widget_count(&pool).await.unwrap(), 0);
}

#[tokio::test]
async fn an_update_moves_the_dashboard_to_a_folder_of_another_project() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let folder = folder_id(&pool).await.unwrap();
    let other = common::project(&pool, "ops").await.unwrap();
    let elsewhere = common::folder(&pool, other.id, "G").await.unwrap().id;
    let created = dashboards::create(&pool, folder, &input("D", vec![]))
        .await
        .unwrap();

    let moved = dashboards::update(&pool, created.id, elsewhere, &input("D", vec![]))
        .await
        .unwrap();
    assert_eq!(moved.folder_id, elsewhere);
    assert!(dashboards::list(&pool, folder).await.unwrap().is_empty());
    assert_eq!(dashboards::list(&pool, elsewhere).await.unwrap().len(), 1);

    let missing = dashboards::update(&pool, created.id, 999, &input("D", vec![])).await;
    assert!(matches!(missing, Err(StoreError::NotFound)));
    assert_eq!(
        dashboards::get(&pool, created.id).await.unwrap().folder_id,
        elsewhere
    );
}
