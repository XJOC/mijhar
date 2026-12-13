mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::tabs::TabError;
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

fn input(title: &str, position: i64) -> WidgetInput {
    WidgetInput {
        question_id: None,
        builder: None,
        title: title.to_owned(),
        chart_type: ChartType::Bar,
        sql_query: "SELECT city, SUM(total) FROM orders GROUP BY city".to_owned(),
        visual_config: VisualConfig {
            x: Some("city".to_owned()),
            y: vec!["total".to_owned()],
            money: vec!["total".to_owned()],
            ..Default::default()
        },
        position,
        width: 2,
        // Not the column default, so an insert that leaves it out shows.
        height: 3,
        project_id: Some(1),
        tab_id: None,
        body: None,
        rows_sql: None,
    }
}

/// A dashboard inside a project "F", with the ids along the way.
struct Place {
    folder_id: i64,
    dashboard_id: i64,
}

async fn place(pool: &SqlitePool) -> common::TestResult<Place> {
    common::project(pool, "sales").await?;
    let folder = common::folder(pool, "F").await?;
    let dashboard_id = common::dashboard(pool, folder.id).await?;
    Ok(Place {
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

    let mut changed = input("W2", 1);
    changed.chart_type = ChartType::Kpi;
    changed.visual_config = VisualConfig {
        x: None,
        y: vec!["a".to_owned(), "b".to_owned()],
        money: vec!["b".to_owned(), "a".to_owned()],
        ..Default::default()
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
async fn width_outside_the_grid_is_rejected() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    for width in [0, 25] {
        let mut bad = input("W", 0);
        bad.width = width;
        let err = widgets::create(&pool, place.dashboard_id, &bad)
            .await
            .unwrap_err();
        assert!(
            matches!(err, TabError::Store(StoreError::Database(_))),
            "width {width}"
        );
    }
    let stored = widgets::list(&pool, place.dashboard_id).await.unwrap();
    assert!(stored.is_empty());

    let created = widgets::create(&pool, place.dashboard_id, &input("W", 0))
        .await
        .unwrap();
    let mut bad = input("W", 0);
    bad.width = 25;
    let err = widgets::update(&pool, created.id, &bad).await.unwrap_err();
    assert!(matches!(err, TabError::Store(StoreError::Database(_))));
    let unchanged = widgets::get(&pool, created.id).await.unwrap();
    assert_eq!(unchanged.widget.width, 2);
}

/// The list of types lives in `ChartType` alone (plan 2.17), so the column
/// takes any text and the enum is what refuses an unknown one on the way out.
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
    let created = widgets::create(&pool, place.dashboard_id, &input("W", 0))
        .await
        .unwrap();
    sqlx::query(
        "UPDATE questions_all SET chart_type = 'donut' \
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
    .bind(created.id)
    .execute(&pool)
    .await
    .unwrap();
    assert!(widgets::get(&pool, created.id).await.is_err());
    assert!(widgets::list(&pool, place.dashboard_id).await.is_err());
}

#[test]
fn chart_types_are_named_as_the_api_names_them() {
    let names = [
        (ChartType::Kpi, "kpi"),
        (ChartType::Line, "line"),
        (ChartType::Bar, "bar"),
        (ChartType::Area, "area"),
        (ChartType::Pie, "pie"),
        (ChartType::Table, "table"),
        (ChartType::Hbar, "hbar"),
        (ChartType::Combo, "combo"),
        (ChartType::Funnel, "funnel"),
        (ChartType::Gauge, "gauge"),
        (ChartType::Progress, "progress"),
        (ChartType::Text, "text"),
        (ChartType::Heading, "heading"),
    ];
    for (chart_type, name) in names {
        let quoted = format!("\"{name}\"");
        assert_eq!(serde_json::to_string(&chart_type).unwrap(), quoted);
        assert_eq!(
            serde_json::from_str::<ChartType>(&quoted).unwrap(),
            chart_type
        );
    }
}

#[tokio::test]
async fn every_chart_type_is_stored_and_read_back() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    for chart_type in [
        ChartType::Hbar,
        ChartType::Combo,
        ChartType::Funnel,
        ChartType::Gauge,
        ChartType::Progress,
    ] {
        let mut card = input("W", 0);
        card.chart_type = chart_type;
        let created = widgets::create(&pool, place.dashboard_id, &card)
            .await
            .unwrap();
        let found = widgets::get(&pool, created.id).await.unwrap();
        assert_eq!(found.widget.chart_type, chart_type);
        assert_eq!((found.widget.tab_id, found.widget.body), (None, None));
    }
}

fn text_card(chart_type: ChartType, body: &str, height: i64) -> WidgetInput {
    WidgetInput {
        title: String::new(),
        chart_type,
        sql_query: String::new(),
        body: Some(body.to_owned()),
        visual_config: VisualConfig::default(),
        width: 24,
        height,
        project_id: None,
        ..input("", 0)
    }
}

#[tokio::test]
async fn text_and_heading_cards_keep_their_body() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let text = text_card(ChartType::Text, "line one\nline two", 2);
    let heading = text_card(ChartType::Heading, "Sales", 1);
    for card in [&text, &heading] {
        let created = widgets::create(&pool, place.dashboard_id, card)
            .await
            .unwrap();
        assert_eq!(created.body, card.body);
        let found = widgets::get(&pool, created.id).await.unwrap();
        assert_eq!(found.widget, created);
        assert_eq!(found.widget.project_id, None);
    }

    // A text card does not turn into a chart, nor a chart into text.
    let note = widgets::create(&pool, place.dashboard_id, &text)
        .await
        .unwrap();
    let chart = widgets::create(&pool, place.dashboard_id, &input("Chart", 0))
        .await
        .unwrap();
    for (id, turned) in [(note.id, input("Chart", 0)), (chart.id, text.clone())] {
        let err = widgets::update(&pool, id, &turned).await.unwrap_err();
        assert!(matches!(err, TabError::Refused(_)), "{id}");
    }
    assert_eq!(widgets::get(&pool, note.id).await.unwrap().widget, note);
    assert_eq!(widgets::get(&pool, chart.id).await.unwrap().widget, chart);

    // A text card turns into a heading and back; the body follows.
    let mut heading_of_it = text_card(ChartType::Heading, "Title", 1);
    heading_of_it.width = 24;
    let turned = widgets::update(&pool, note.id, &heading_of_it)
        .await
        .unwrap();
    assert_eq!(turned.chart_type, ChartType::Heading);
    assert_eq!(turned.body.as_deref(), Some("Title"));
}

#[tokio::test]
async fn a_body_that_breaks_the_card_checks_is_refused() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let long_heading = "h".repeat(121);
    let long_text = "t".repeat(5001);
    let mut cards = vec![
        text_card(ChartType::Text, "", 2),
        text_card(ChartType::Text, &long_text, 2),
        text_card(ChartType::Heading, "", 1),
        text_card(ChartType::Heading, &long_heading, 1),
        text_card(ChartType::Heading, "two\nlines", 1),
        text_card(ChartType::Heading, "tall", 2),
    ];
    let mut narrow = text_card(ChartType::Heading, "narrow", 1);
    narrow.width = 3;
    cards.push(narrow);
    let mut chart_with_body = input("Chart", 0);
    chart_with_body.body = Some("stray".to_owned());
    cards.push(chart_with_body);
    let mut text_without_body = text_card(ChartType::Text, "x", 2);
    text_without_body.body = None;
    cards.push(text_without_body);

    for card in &cards {
        let err = widgets::create(&pool, place.dashboard_id, card)
            .await
            .unwrap_err();
        assert!(
            matches!(err, TabError::Store(StoreError::Database(_))),
            "{card:?}"
        );
    }
    // A text card carries no query and no database: the table has no column
    // for them, so the store refuses them itself.
    let mut with_sql = text_card(ChartType::Text, "hello", 2);
    with_sql.sql_query = "SELECT 1".to_owned();
    let mut with_project = text_card(ChartType::Text, "hello", 2);
    with_project.project_id = Some(1);
    for card in [&with_sql, &with_project] {
        let err = widgets::create(&pool, place.dashboard_id, card)
            .await
            .unwrap_err();
        assert!(
            matches!(err, TabError::Store(StoreError::InvalidInput)),
            "{card:?}"
        );
    }
    let stored = widgets::list(&pool, place.dashboard_id).await.unwrap();
    assert!(stored.is_empty());

    // The limits themselves pass.
    let longest_text = "t".repeat(5000);
    let longest_heading = "h".repeat(120);
    for card in [
        text_card(ChartType::Text, &longest_text, 2),
        text_card(ChartType::Heading, &longest_heading, 1),
    ] {
        widgets::create(&pool, place.dashboard_id, &card)
            .await
            .unwrap();
    }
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
    sqlx::query(
        "UPDATE questions_all SET visual_config_json = ? \
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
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
    sqlx::query(
        "UPDATE questions_all SET visual_config_json = ? \
         WHERE id = (SELECT question_id FROM widgets WHERE id = ?)",
    )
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
            ..Default::default()
        }
    );
}

#[tokio::test]
async fn missing_dashboard_or_widget_is_not_found() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let orphan = widgets::create(&pool, 999, &input("W", 0)).await;
    assert!(matches!(orphan, Err(TabError::Store(StoreError::NotFound))));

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
        Err(TabError::Store(StoreError::NotFound))
    ));
    assert!(matches!(
        widgets::delete(&pool, created.id).await,
        Err(StoreError::NotFound)
    ));
}

#[tokio::test]
async fn the_rows_source_is_saved_changed_and_cleared_with_the_card() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let mut card = input("W", 0);
    let none = widgets::create(&pool, place.dashboard_id, &card)
        .await
        .unwrap();
    assert_eq!(none.rows_sql, None);

    card.rows_sql = Some("SELECT * FROM orders".to_owned());
    let created = widgets::create(&pool, place.dashboard_id, &card)
        .await
        .unwrap();
    assert_eq!(created.rows_sql.as_deref(), Some("SELECT * FROM orders"));
    let found = widgets::get(&pool, created.id).await.unwrap().widget;
    assert_eq!(found.rows_sql, created.rows_sql);
    let listed = widgets::list(&pool, place.dashboard_id).await.unwrap();
    assert_eq!(
        listed
            .iter()
            .map(|w| w.rows_sql.as_deref())
            .collect::<Vec<_>>(),
        [None, Some("SELECT * FROM orders")]
    );

    card.rows_sql = Some("SELECT id FROM orders".to_owned());
    let changed = widgets::update(&pool, created.id, &card).await.unwrap();
    assert_eq!(changed.rows_sql.as_deref(), Some("SELECT id FROM orders"));
    card.rows_sql = None;
    let cleared = widgets::update(&pool, created.id, &card).await.unwrap();
    assert_eq!(cleared.rows_sql, None);
}
