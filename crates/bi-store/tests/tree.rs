//! What the workspace tree reads in bulk: every dashboard with its count of
//! query cards, and each dashboard's outline, in one query each.

mod common;

use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::dashboards::{self, DashboardInput, TabInput};
use bi_store::repos::tree::{self, MAX_OUTLINE_CARDS};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

fn input(title: &str) -> DashboardInput {
    DashboardInput {
        title: title.to_owned(),
        description: String::new(),
        filters: Vec::new(),
    }
}

fn card(chart_type: ChartType, position: i64, width: i64, height: i64) -> WidgetInput {
    let text = chart_type.is_text();
    WidgetInput {
        question_id: None,
        builder: None,
        tab_id: None,
        title: "card".to_owned(),
        chart_type,
        sql_query: if text {
            String::new()
        } else {
            "SELECT 1".to_owned()
        },
        body: text.then(|| "note".to_owned()),
        visual_config: VisualConfig::default(),
        position,
        width,
        height: if chart_type == ChartType::Heading {
            1
        } else {
            height
        },
        project_id: (!text).then_some(1),
        rows_sql: None,
    }
}

/// A fresh database holding database 1, which the cards read.
async fn db() -> common::TestResult<(tempfile::TempDir, SqlitePool)> {
    let (dir, pool) = common::fresh_db().await?;
    common::project(&pool, "sales").await?;
    Ok((dir, pool))
}

async fn folder(pool: &SqlitePool, name: &str) -> common::TestResult<i64> {
    Ok(common::folder(pool, name).await?.id)
}

#[tokio::test]
async fn the_count_is_of_query_cards_and_every_dashboard_of_the_folders_is_listed() {
    let (_dir, pool) = db().await.unwrap();
    let a = folder(&pool, "alpha").await.unwrap();
    let b = folder(&pool, "beta").await.unwrap();
    let skipped = folder(&pool, "gamma").await.unwrap();
    let mixed = [
        card(ChartType::Kpi, 0, 1, 1),
        card(ChartType::Heading, 1, 24, 1),
        card(ChartType::Text, 2, 2, 2),
        card(ChartType::Line, 3, 2, 2),
    ];
    let first = dashboards::create_with_widgets(&pool, a, &input("B first"), &mixed)
        .await
        .unwrap();
    let empty = dashboards::create(&pool, a, &input("A empty"))
        .await
        .unwrap();
    dashboards::create(&pool, b, &input("Other")).await.unwrap();
    dashboards::create(&pool, skipped, &input("Not asked for"))
        .await
        .unwrap();

    let listed = tree::dashboards_in(&pool, &[a, b]).await.unwrap();
    let seen: Vec<_> = listed
        .iter()
        .map(|d| (d.id, d.folder_id, d.title.as_str(), d.card_count))
        .collect();
    assert_eq!(
        seen,
        [
            (empty.id, a, "A empty", 0),
            (first.id, a, "B first", 2),
            (listed[2].id, b, "Other", 0),
        ]
    );
    assert_eq!(listed[1].updated_at, first.updated_at);
    assert!(tree::dashboards_in(&pool, &[]).await.unwrap().is_empty());
}

#[tokio::test]
async fn the_outline_is_the_first_twelve_cards_by_position_and_keeps_every_type() {
    let (_dir, pool) = db().await.unwrap();
    let f = folder(&pool, "alpha").await.unwrap();
    // Positions run backwards to the ids, so the order must come from them.
    let cards: Vec<_> = (0..15)
        .map(|n| card(ChartType::Bar, 20 - n, 1 + n % 4, 1 + n % 3))
        .collect();
    let board = dashboards::create_with_widgets(&pool, f, &input("Big"), &cards)
        .await
        .unwrap();

    let outlines = tree::outlines_in(&pool, &[f]).await.unwrap();
    let outline = &outlines[&board.id];
    assert_eq!(outline.len(), MAX_OUTLINE_CARDS);
    let sizes: Vec<_> = outline.iter().map(|c| (c.width, c.height)).collect();
    let expected: Vec<_> = (3..15).rev().map(|n| (1 + n % 4, 1 + n % 3)).collect();
    assert_eq!(sizes, expected);
    assert!(outline.iter().all(|c| c.chart_type == ChartType::Bar));
}

#[tokio::test]
async fn with_tabs_the_outline_is_the_first_tab_alone() {
    let (_dir, pool) = db().await.unwrap();
    let f = folder(&pool, "alpha").await.unwrap();
    let tabs = [
        TabInput {
            name: "First".to_owned(),
            widgets: vec![card(ChartType::Kpi, 0, 1, 1), card(ChartType::Pie, 1, 2, 2)],
        },
        TabInput {
            name: "Second".to_owned(),
            widgets: vec![card(ChartType::Table, 0, 4, 3)],
        },
    ];
    let board = dashboards::create_with_tabs(&pool, f, &input("Tabbed"), &tabs)
        .await
        .unwrap();
    let plain = dashboards::create_with_widgets(
        &pool,
        f,
        &input("Plain"),
        &[card(ChartType::Area, 0, 3, 2)],
    )
    .await
    .unwrap();
    dashboards::create(&pool, f, &input("Empty")).await.unwrap();
    assert_eq!(widgets::list(&pool, board.id).await.unwrap().len(), 3);

    let outlines = tree::outlines_in(&pool, &[f]).await.unwrap();
    let kinds: Vec<_> = outlines[&board.id].iter().map(|c| c.chart_type).collect();
    assert_eq!(kinds, [ChartType::Kpi, ChartType::Pie]);
    let kinds: Vec<_> = outlines[&plain.id].iter().map(|c| c.chart_type).collect();
    assert_eq!(kinds, [ChartType::Area]);
    // A dashboard without cards has no entry.
    assert_eq!(outlines.len(), 2);
}
