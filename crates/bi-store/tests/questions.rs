//! The store of saved questions: cards that place one, written with their
//! dashboard as the Metabase import writes them.

mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Question, SavedQuestion};
use bi_store::repos::dashboards::{self, DashboardInput, TabInput};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::tabs::TabError;
use bi_store::repos::trash;
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

struct Place {
    folder: i64,
    database: i64,
}

async fn place(pool: &SqlitePool) -> common::TestResult<Place> {
    let database = common::project(pool, "sales").await?.id;
    let folder = common::folder(pool, "F").await?.id;
    Ok(Place { folder, database })
}

fn input(place: &Place, title: &str) -> QuestionInput {
    QuestionInput {
        folder_id: place.folder,
        project_id: place.database,
        title: title.to_owned(),
        chart_type: ChartType::Line,
        sql_query: "SELECT day, total FROM sales".to_owned(),
        builder: None,
        rows_sql: None,
        visual_config: VisualConfig::default(),
        filters: Vec::new(),
    }
}

fn board() -> DashboardInput {
    DashboardInput {
        title: "D".to_owned(),
        description: String::new(),
        filters: Vec::new(),
    }
}

#[tokio::test]
async fn a_dashboard_is_written_with_cards_that_place_a_question() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let question = questions::create(&pool, &input(&place, "Sales"))
        .await
        .unwrap();
    let card = WidgetInput::placing(question.id, None, 0, 3, 2);

    let flat =
        dashboards::create_with_widgets(&pool, place.folder, &board(), std::slice::from_ref(&card))
            .await
            .unwrap();
    let tab = |name: &str| TabInput {
        name: name.to_owned(),
        widgets: vec![card.clone()],
    };
    let tabbed = dashboards::create_with_tabs(&pool, place.folder, &board(), &[tab("a"), tab("b")])
        .await
        .unwrap();

    for dashboard in [flat.id, tabbed.id] {
        let cards = widgets::list(&pool, dashboard).await.unwrap();
        assert!(!cards.is_empty());
        for shown in cards {
            assert_eq!(
                shown.question,
                Some(SavedQuestion {
                    id: question.id,
                    folder_id: place.folder
                })
            );
            assert_eq!(
                (shown.title.as_str(), shown.chart_type, shown.width),
                ("Sales", ChartType::Line, 3)
            );
            assert_eq!(shown.project_id, Some(place.database));
        }
    }
    let listed = questions::list(&pool, &[place.folder]).await.unwrap();
    assert_eq!((listed.len(), listed[0].dashboard_count), (1, 2));

    // One change shows on every card.
    let (changed, mut cards) = questions::update(&pool, question.id, &input(&place, "All"))
        .await
        .unwrap();
    assert_eq!(changed.title, "All");
    cards.sort_unstable();
    assert_eq!(cards.len(), 3);
    for id in cards {
        let shown = widgets::get(&pool, id).await.unwrap().widget;
        assert_eq!(shown.title, "All");
    }
    assert!(matches!(
        trash::trash_question(&pool, question.id).await,
        Err(StoreError::QuestionInUse)
    ));
}

async fn two(pool: &SqlitePool, place: &Place) -> common::TestResult<(Question, Question)> {
    let first = questions::create(pool, &input(place, "one")).await?;
    let second = questions::create(pool, &input(place, "two")).await?;
    Ok((first, second))
}

#[tokio::test]
async fn a_card_keeps_the_question_it_was_made_with() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let (first, second) = two(&pool, &place).await.unwrap();
    let dashboard = common::dashboard(&pool, place.folder).await.unwrap();
    let card = widgets::create(
        &pool,
        dashboard,
        &WidgetInput::placing(first.id, None, 0, 2, 2),
    )
    .await
    .unwrap();
    let own = common::card(&pool, dashboard, None, place.database)
        .await
        .unwrap();
    // A card's own question has that one card.
    let private: i64 = sqlx::query_scalar("SELECT question_id FROM widgets WHERE id = ?")
        .bind(own)
        .fetch_one(&pool)
        .await
        .unwrap();
    let refused = widgets::create(
        &pool,
        dashboard,
        &WidgetInput::placing(private, None, 0, 2, 2),
    )
    .await;
    assert!(matches!(
        refused,
        Err(TabError::Store(StoreError::InvalidInput))
    ));
    assert!(matches!(
        questions::get(&pool, private).await,
        Err(StoreError::NotFound)
    ));

    let content = WidgetInput {
        question_id: None,
        title: "mine".to_owned(),
        sql_query: "SELECT 2".to_owned(),
        project_id: Some(place.database),
        ..WidgetInput::placing(0, None, 0, 2, 2)
    };
    for (id, turned) in [
        (card.id, WidgetInput::placing(second.id, None, 0, 2, 2)),
        (card.id, content),
        (own, WidgetInput::placing(first.id, None, 0, 2, 2)),
    ] {
        let refused = widgets::update(&pool, id, &turned).await;
        assert!(matches!(refused, Err(TabError::Refused(_))), "{id}");
    }
    let moved = widgets::update(
        &pool,
        card.id,
        &WidgetInput::placing(first.id, None, 7, 4, 1),
    )
    .await
    .unwrap();
    assert_eq!((moved.position, moved.width, moved.height), (7, 4, 1));
    assert_eq!(moved.title, "one");
}

#[tokio::test]
async fn saving_a_card_gives_its_question_a_folder_once() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let place = place(&pool).await.unwrap();
    let dashboard = common::dashboard(&pool, place.folder).await.unwrap();
    let card = common::card(&pool, dashboard, None, place.database)
        .await
        .unwrap();
    questions::save_card(&pool, card, place.folder, &[])
        .await
        .unwrap();
    let shown = widgets::get(&pool, card).await.unwrap().widget;
    let id = shown.question.unwrap().id;
    assert_eq!(questions::get(&pool, id).await.unwrap().title, "w");
    assert!(matches!(
        questions::save_card(&pool, card, place.folder, &[]).await,
        Err(StoreError::Conflict)
    ));
    widgets::delete(&pool, card).await.unwrap();
    assert!(questions::get(&pool, id).await.is_ok());
}
