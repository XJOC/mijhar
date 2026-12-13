//! Where cards sit: a tab is arranged as a whole or not at all, no card
//! leaves the 24 columns or covers another, and every write that adds,
//! moves or resizes a card keeps it so.

mod common;

use bi_store::StoreError;
use bi_store::json_fields::VisualConfig;
use bi_store::models::{ChartType, Place, Widget};
use bi_store::repos::arrangement::{self, Placement};
use bi_store::repos::tabs::{self, TabError};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::SqlitePool;

struct Board {
    database: i64,
    folder: i64,
    dashboard: i64,
}

async fn board(pool: &SqlitePool) -> common::TestResult<Board> {
    let database = common::project(pool, "sales").await?.id;
    let folder = common::folder(pool, "F").await?.id;
    let dashboard = common::dashboard(pool, folder).await?;
    Ok(Board {
        database,
        folder,
        dashboard,
    })
}

fn input(board: &Board, title: &str, position: i64, tab_id: Option<i64>) -> WidgetInput {
    WidgetInput {
        question_id: None,
        builder: None,
        tab_id,
        title: title.to_owned(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".to_owned(),
        body: None,
        visual_config: VisualConfig::default(),
        position,
        width: 2,
        height: 1,
        project_id: Some(board.database),
        rows_sql: None,
    }
}

fn heading(position: i64, tab_id: Option<i64>) -> WidgetInput {
    WidgetInput {
        question_id: None,
        builder: None,
        tab_id,
        title: String::new(),
        chart_type: ChartType::Heading,
        sql_query: String::new(),
        body: Some("Section".to_owned()),
        visual_config: VisualConfig::default(),
        position,
        width: 24,
        height: 1,
        project_id: None,
        rows_sql: None,
    }
}

async fn add(
    pool: &SqlitePool,
    board: &Board,
    title: &str,
    position: i64,
    tab_id: Option<i64>,
) -> common::TestResult<i64> {
    let input = input(board, title, position, tab_id);
    Ok(widgets::create(pool, board.dashboard, &input).await?.id)
}

fn at(id: i64, col: i64, row: i64, width: i64, height: i64) -> Placement {
    Placement {
        id,
        col,
        row,
        width,
        height,
    }
}

/// (title, col, row, position) of every card, in reading order; (0, 0) for a
/// card without a place.
async fn cards(
    pool: &SqlitePool,
    board: &Board,
) -> common::TestResult<Vec<(String, i64, i64, i64)>> {
    let listed = widgets::list(pool, board.dashboard).await?;
    Ok(listed.into_iter().map(summary).collect())
}

fn summary(widget: Widget) -> (String, i64, i64, i64) {
    let (col, row) = widget.place.map_or((0, 0), |place| (place.col, place.row));
    (widget.title, col, row, widget.position)
}

fn card(title: &str, col: i64, row: i64, position: i64) -> (String, i64, i64, i64) {
    (title.to_owned(), col, row, position)
}

fn refused<T: std::fmt::Debug>(result: Result<T, TabError>) -> bool {
    matches!(result, Err(TabError::Refused(_)))
}

fn conflict<T: std::fmt::Debug>(result: Result<T, TabError>) -> bool {
    matches!(result, Err(TabError::Store(StoreError::Conflict)))
}

/// A board without tabs holding `a` and `b`, 2×1 each, arranged as
/// `a` at (1, 1) and `b` at (3, 1).
async fn arranged_pair(pool: &SqlitePool) -> common::TestResult<(Board, i64, i64)> {
    let board = board(pool).await?;
    let a = add(pool, &board, "a", 0, None).await?;
    let b = add(pool, &board, "b", 1, None).await?;
    let places = [at(a, 1, 1, 2, 1), at(b, 3, 1, 2, 1)];
    arrangement::save(pool, board.dashboard, None, &places).await?;
    Ok((board, a, b))
}

/// Tabs "A" and "B" on a new board, and their ids.
async fn two_tabs(pool: &SqlitePool) -> common::TestResult<(Board, i64, i64)> {
    let board = board(pool).await?;
    let b = tabs::add(pool, board.dashboard, "B", Some("A")).await?.id;
    let a = tabs::list(pool, board.dashboard).await?[0].id;
    Ok((board, a, b))
}

#[tokio::test]
async fn a_save_writes_places_and_sizes_and_numbers_the_cards_by_row_then_column() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let board = board(&pool).await.unwrap();
    let mut ids = Vec::new();
    for (position, title) in (0_i64..).zip(["a", "b", "c"]) {
        ids.push(add(&pool, &board, title, position, None).await.unwrap());
    }
    // Gaps are allowed: nothing is at row 2.
    let places = [
        at(ids[0], 1, 4, 4, 3),
        at(ids[1], 3, 1, 2, 2),
        at(ids[2], 1, 1, 1, 1),
    ];
    arrangement::save(&pool, board.dashboard, None, &places)
        .await
        .unwrap();

    assert_eq!(
        cards(&pool, &board).await.unwrap(),
        [card("c", 1, 1, 0), card("b", 3, 1, 1), card("a", 1, 4, 2)]
    );
    let a = widgets::get(&pool, ids[0]).await.unwrap().widget;
    assert_eq!((a.width, a.height), (4, 3));
    assert_eq!(a.place, Some(Place { col: 1, row: 4 }));
}

#[tokio::test]
async fn a_list_that_is_not_exactly_the_tabs_cards_is_a_conflict() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a_tab, b_tab) = two_tabs(&pool).await.unwrap();
    let x = add(&pool, &board, "x", 0, Some(a_tab)).await.unwrap();
    let y = add(&pool, &board, "y", 1, Some(a_tab)).await.unwrap();
    let other = add(&pool, &board, "other", 2, Some(b_tab)).await.unwrap();
    let before = cards(&pool, &board).await.unwrap();

    let first = at(x, 1, 1, 2, 1);
    let second = at(y, 3, 1, 2, 1);
    for places in [
        vec![first],
        vec![first, second, at(other, 1, 2, 2, 1)],
        vec![first, at(other, 3, 1, 2, 1)],
        vec![first, at(x, 3, 1, 2, 1)],
        vec![first, at(999, 3, 1, 2, 1)],
    ] {
        let result = arrangement::save(&pool, board.dashboard, Some(a_tab), &places).await;
        assert!(conflict(result), "{places:?}");
    }
    assert_eq!(cards(&pool, &board).await.unwrap(), before);

    // Another tab's cards are left as they were.
    arrangement::save(&pool, board.dashboard, Some(a_tab), &[first, second])
        .await
        .unwrap();
    let left = widgets::get(&pool, other).await.unwrap().widget;
    assert_eq!((left.place, left.position), (None, 2));
}

#[tokio::test]
async fn a_place_off_the_board_or_over_another_card_is_refused_and_nothing_is_written() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let board = board(&pool).await.unwrap();
    let a = add(&pool, &board, "a", 0, None).await.unwrap();
    let b = add(&pool, &board, "b", 1, None).await.unwrap();
    let before = cards(&pool, &board).await.unwrap();

    let other = at(b, 1, 5, 2, 1);
    for bad in [
        at(a, 0, 1, 1, 1),
        at(a, 25, 1, 1, 1),
        at(a, 24, 1, 2, 1),
        at(a, i64::MAX, 1, 2, 1),
        at(a, 2, 1, i64::MAX, 1),
        at(a, 1, 0, 1, 1),
        at(a, 1, 10_001, 1, 1),
        at(a, 1, i64::MAX, 1, 3),
        at(a, 1, 1, 0, 1),
        at(a, 1, 1, 25, 1),
        at(a, 1, 1, 1, 0),
        at(a, 1, 1, 1, 4),
        // Over the other card, by its last row and its last column.
        at(a, 2, 3, 1, 3),
    ] {
        let result = arrangement::save(&pool, board.dashboard, None, &[bad, other]).await;
        assert!(refused(result), "{bad:?}");
    }
    assert_eq!(cards(&pool, &board).await.unwrap(), before);

    // The last row is a start row, so a tall card may reach past it.
    let edge = [at(a, 3, 10_000, 2, 3), other];
    arrangement::save(&pool, board.dashboard, None, &edge)
        .await
        .unwrap();
}

#[tokio::test]
async fn a_heading_spans_the_board_in_one_row() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let board = board(&pool).await.unwrap();
    let id = widgets::create(&pool, board.dashboard, &heading(0, None))
        .await
        .unwrap()
        .id;
    for bad in [at(id, 1, 1, 3, 1), at(id, 1, 1, 24, 2)] {
        let result = arrangement::save(&pool, board.dashboard, None, &[bad]).await;
        assert!(refused(result), "{bad:?}");
    }
    arrangement::save(&pool, board.dashboard, None, &[at(id, 1, 1, 24, 1)])
        .await
        .unwrap();
}

#[tokio::test]
async fn the_tab_saved_is_one_of_the_dashboards_or_none_when_it_has_none() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a_tab, _b) = two_tabs(&pool).await.unwrap();
    let bare = common::dashboard(&pool, board.folder).await.unwrap();

    for (dashboard, tab) in [
        (board.dashboard, None),
        (board.dashboard, Some(999)),
        (bare, Some(a_tab)),
    ] {
        let result = arrangement::save(&pool, dashboard, tab, &[]).await;
        assert!(refused(result), "{dashboard} {tab:?}");
    }
    let missing = arrangement::save(&pool, 999, None, &[]).await;
    assert!(matches!(
        missing,
        Err(TabError::Store(StoreError::NotFound))
    ));
    // A tab with no cards has nothing to place.
    arrangement::save(&pool, board.dashboard, Some(a_tab), &[])
        .await
        .unwrap();
    arrangement::save(&pool, bare, None, &[]).await.unwrap();
}

#[tokio::test]
async fn a_new_card_on_an_arranged_tab_takes_column_one_below_everything() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a, b) = arranged_pair(&pool).await.unwrap();
    // `b` is the lowest by its height, not by its row.
    let places = [at(a, 1, 3, 2, 1), at(b, 3, 2, 2, 3)];
    arrangement::save(&pool, board.dashboard, None, &places)
        .await
        .unwrap();

    add(&pool, &board, "new", 0, None).await.unwrap();
    assert_eq!(
        cards(&pool, &board).await.unwrap(),
        [card("b", 3, 2, 0), card("a", 1, 3, 1), card("new", 1, 5, 2)]
    );
}

#[tokio::test]
async fn a_new_card_on_a_tab_that_is_not_arranged_has_no_place() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a_tab, b_tab) = two_tabs(&pool).await.unwrap();
    let x = add(&pool, &board, "x", 0, Some(a_tab)).await.unwrap();
    arrangement::save(&pool, board.dashboard, Some(a_tab), &[at(x, 1, 1, 2, 1)])
        .await
        .unwrap();

    add(&pool, &board, "y", 7, Some(b_tab)).await.unwrap();
    assert_eq!(
        cards(&pool, &board).await.unwrap(),
        [card("x", 1, 1, 0), card("y", 0, 0, 7)]
    );
}

#[tokio::test]
async fn a_card_moved_by_the_editor_goes_below_an_arranged_tab_and_loses_its_place_elsewhere() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a_tab, b_tab) = two_tabs(&pool).await.unwrap();
    let x = add(&pool, &board, "x", 0, Some(a_tab)).await.unwrap();
    let y = add(&pool, &board, "y", 1, Some(b_tab)).await.unwrap();
    arrangement::save(&pool, board.dashboard, Some(a_tab), &[at(x, 3, 2, 2, 1)])
        .await
        .unwrap();

    let moved = widgets::update(&pool, y, &input(&board, "y", 0, Some(a_tab)))
        .await
        .unwrap();
    assert_eq!(
        (moved.place, moved.position),
        (Some(Place { col: 1, row: 3 }), 1)
    );

    widgets::delete(&pool, x).await.unwrap();
    let z = add(&pool, &board, "z", 4, Some(b_tab)).await.unwrap();
    let back = widgets::update(&pool, y, &input(&board, "y", 9, Some(b_tab)))
        .await
        .unwrap();
    assert_eq!((back.place, back.position), (None, 9));
    assert_eq!(widgets::get(&pool, z).await.unwrap().widget.place, None);
}

#[tokio::test]
async fn an_arranged_card_may_not_grow_off_the_board_or_over_another() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a, b) = arranged_pair(&pool).await.unwrap();
    let before = cards(&pool, &board).await.unwrap();
    let resized = |title: &str, width: i64, height: i64| WidgetInput {
        width,
        height,
        ..input(&board, title, 0, None)
    };

    // `a` over `b`, and `b` past the final column.
    assert!(refused(
        widgets::update(&pool, a, &resized("a", 3, 1)).await
    ));
    assert!(refused(
        widgets::update(&pool, b, &resized("b", 23, 1)).await
    ));
    // A heading spans the board, which `b` shares the row with.
    assert!(refused(widgets::update(&pool, a, &heading(0, None)).await));
    assert_eq!(cards(&pool, &board).await.unwrap(), before);

    let taller = widgets::update(&pool, b, &resized("b", 1, 3))
        .await
        .unwrap();
    assert_eq!((taller.width, taller.height), (1, 3));
    assert_eq!(taller.place, Some(Place { col: 3, row: 1 }));
}

/// The editor saves the places first and the card after, with the position it
/// read before either. The reading order stays the arrangement's.
#[tokio::test]
async fn saving_an_arranged_card_keeps_its_position() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a, b) = arranged_pair(&pool).await.unwrap();
    let places = [at(a, 1, 2, 2, 1), at(b, 1, 1, 2, 1)];
    arrangement::save(&pool, board.dashboard, None, &places)
        .await
        .unwrap();

    widgets::update(&pool, a, &input(&board, "a", 0, None))
        .await
        .unwrap();
    assert_eq!(
        cards(&pool, &board).await.unwrap(),
        [card("b", 1, 1, 0), card("a", 1, 2, 1)]
    );
}

#[tokio::test]
async fn deleting_a_card_moves_no_other() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a, _b) = arranged_pair(&pool).await.unwrap();
    widgets::delete(&pool, a).await.unwrap();
    assert_eq!(cards(&pool, &board).await.unwrap(), [card("b", 3, 1, 1)]);
}

#[tokio::test]
async fn the_first_two_tabs_keep_the_places_in_the_first() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, _a, _b) = arranged_pair(&pool).await.unwrap();
    let second = tabs::add(&pool, board.dashboard, "Second", Some("First"))
        .await
        .unwrap()
        .id;

    add(&pool, &board, "new", 5, Some(second)).await.unwrap();
    assert_eq!(
        cards(&pool, &board).await.unwrap(),
        [card("a", 1, 1, 0), card("b", 3, 1, 1), card("new", 0, 0, 5)]
    );
}

/// Tabs A, B and C: `a1` 2×2 and `a2` on A, `b1` on B, `c1` on C. A is
/// arranged, and B when `arrange_b`.
async fn tabs_to_delete(
    pool: &SqlitePool,
    arrange_b: bool,
) -> common::TestResult<(Board, [i64; 3])> {
    let (board, a, b) = two_tabs(pool).await?;
    let c = tabs::add(pool, board.dashboard, "C", None).await?.id;
    let a1 = add(pool, &board, "a1", 0, Some(a)).await?;
    let a2 = add(pool, &board, "a2", 1, Some(a)).await?;
    let b1 = add(pool, &board, "b1", 2, Some(b)).await?;
    add(pool, &board, "c1", 3, Some(c)).await?;
    let on_a = [at(a1, 3, 1, 2, 2), at(a2, 1, 1, 2, 1)];
    arrangement::save(pool, board.dashboard, Some(a), &on_a).await?;
    if arrange_b {
        arrangement::save(pool, board.dashboard, Some(b), &[at(b1, 2, 1, 2, 1)]).await?;
    }
    Ok((board, [a, b, c]))
}

async fn cards_of(
    pool: &SqlitePool,
    board: &Board,
    tab: i64,
) -> common::TestResult<Vec<(String, i64, i64, i64)>> {
    let listed = widgets::list(pool, board.dashboard).await?;
    Ok(listed
        .into_iter()
        .filter(|widget| widget.tab_id == Some(tab))
        .map(summary)
        .collect())
}

#[tokio::test]
async fn cards_of_a_deleted_tab_take_new_rows_at_the_bottom_of_an_arranged_one() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, [a, b, _c]) = tabs_to_delete(&pool, true).await.unwrap();
    tabs::delete(&pool, a, Some(b)).await.unwrap();
    // In their reading order, each in its own row below what B held.
    assert_eq!(
        cards_of(&pool, &board, b).await.unwrap(),
        [
            card("b1", 2, 1, 0),
            card("a2", 1, 2, 1),
            card("a1", 1, 3, 2)
        ]
    );
}

#[tokio::test]
async fn cards_of_a_deleted_tab_lose_their_places_in_a_tab_that_is_not_arranged() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, [a, b, _c]) = tabs_to_delete(&pool, false).await.unwrap();
    tabs::delete(&pool, a, Some(b)).await.unwrap();
    let on_b: Vec<_> = cards_of(&pool, &board, b)
        .await
        .unwrap()
        .into_iter()
        .map(|(title, col, row, _)| (title, col, row))
        .collect();
    let unplaced = |title: &str| (title.to_owned(), 0, 0);
    assert_eq!(on_b, [unplaced("b1"), unplaced("a2"), unplaced("a1")]);
}

#[tokio::test]
async fn deleting_down_to_no_tabs_keeps_the_places_of_the_cards_left() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, [_a, b, c]) = tabs_to_delete(&pool, true).await.unwrap();
    tabs::delete(&pool, c, None).await.unwrap();
    tabs::delete(&pool, b, None).await.unwrap();
    assert_eq!(
        cards(&pool, &board).await.unwrap(),
        [card("a2", 1, 1, 0), card("a1", 3, 1, 1)]
    );
}

#[tokio::test]
async fn a_tab_with_no_row_left_takes_no_card() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let (board, a, b) = arranged_pair(&pool).await.unwrap();
    let places = [at(a, 1, 10_000, 2, 1), at(b, 3, 1, 2, 1)];
    arrangement::save(&pool, board.dashboard, None, &places)
        .await
        .unwrap();
    let late = widgets::create(&pool, board.dashboard, &input(&board, "late", 2, None)).await;
    assert!(refused(late));
    assert_eq!(cards(&pool, &board).await.unwrap().len(), 2);
}

#[tokio::test]
async fn thirds_fill_a_row_and_an_overlapping_edit_is_atomic() {
    let (_dir, pool) = common::fresh_db().await.unwrap();
    let board = board(&pool).await.unwrap();
    let mut places = Vec::new();
    for (i, title) in (0..).zip(["first", "second", "third"]) {
        let id = add(&pool, &board, title, i, None).await.unwrap();
        places.push(at(id, 1 + 8 * i, 1, 8, 1));
    }
    arrangement::save(&pool, board.dashboard, None, &places)
        .await
        .unwrap();
    let before = cards(&pool, &board).await.unwrap();
    assert_eq!(
        before,
        [
            card("first", 1, 1, 0),
            card("second", 9, 1, 1),
            card("third", 17, 1, 2)
        ]
    );
    places[1].width = 9;
    assert!(refused(
        arrangement::save(&pool, board.dashboard, None, &places).await
    ));
    assert_eq!(cards(&pool, &board).await.unwrap(), before);
    assert_eq!(
        widgets::get(&pool, places[1].id)
            .await
            .unwrap()
            .widget
            .width,
        8
    );
}
