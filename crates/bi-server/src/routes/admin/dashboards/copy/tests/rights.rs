//! Who may copy what. Each refusal leaves nothing behind.

use bi_store::builder::{BuilderDef, generate_pivot_sql, generate_sql};
use bi_store::repos::roles::{RoleDatabase, RoleFolder, RoleGrants, RoleInput, create};

use super::*;

/// A role that builds in `from` and `to` and holds `databases`, each as
/// `(id, sql)`. Returns the holder's cookie.
pub(super) async fn builder(world: &World, databases: &[(i64, bool)]) -> String {
    let folders = [(world.from, true), (world.to, true)];
    holding(world, &folders, databases).await
}

/// `builder` with `folders`, each as `(id, can_build)`.
async fn holding(world: &World, folders: &[(i64, bool)], databases: &[(i64, bool)]) -> String {
    let input = RoleInput {
        name: "Builders".into(),
        grants: RoleGrants {
            folders: folders
                .iter()
                .map(|&(folder_id, can_build)| RoleFolder {
                    folder_id,
                    can_build,
                })
                .collect(),
            databases: databases
                .iter()
                .map(|&(project_id, sql)| RoleDatabase {
                    project_id,
                    builder_only: !sql,
                })
                .collect(),
        },
    };
    let role = create(world.pool(), &input).await.unwrap().id;
    roles::holder(world.pool(), "b@x.com", role).await.1
}

async fn assert_refused(world: &World, cookie: &str, case: &str) {
    let before = world.rows().await;
    let sent = world.copy_as(cookie).await;
    let answer = (sent.status, sent.body);
    let expected = json!({ "code": "copy_not_allowed" });
    assert_eq!(answer, (StatusCode::FORBIDDEN, expected), "{case}");
    assert_eq!(world.rows().await, before, "{case}");
}

async fn assert_copied(world: &World, cookie: &str, case: &str) {
    let sent = world.copy_as(cookie).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{case}: {}", sent.body);
}

fn definition(computed: Value) -> BuilderDef {
    serde_json::from_value(json!({
        "version": 1, "table": "receipts", "joins": [], "computed": computed,
        "conditions": [], "columns": [], "measures": [], "breakdowns": [], "sort": [],
        "limit": null
    }))
    .unwrap()
}

/// A board with one builder card that holds `def`, `sql` and `rows_sql`.
async fn built(def: &BuilderDef, sql: &str, rows_sql: Option<&str>) -> World {
    let world = World::empty().await;
    let pool = world.pool();
    let card = fixtures::widget(pool, world.board, world.project, "Built", 0).await;
    let id = card.id;
    let input = bi_store::repos::widgets::WidgetInput {
        builder: Some(def.clone()),
        sql_query: sql.to_owned(),
        rows_sql: rows_sql.map(str::to_owned),
        ..fixtures::input_of(card)
    };
    widgets::update(pool, id, &input).await.unwrap();
    world
}

#[tokio::test]
async fn a_builder_card_takes_authoring_and_only_the_sql_the_server_writes() {
    let def = definition(json!([]));
    let sql = generate_sql(&def).unwrap();
    let world = built(&def, &sql, None).await;
    let cookie = builder(&world, &[(world.project, false)]).await;
    assert_copied(&world, &cookie, "generated").await;

    let world = built(&def, &sql, None).await;
    let cookie = builder(&world, &[]).await;
    assert_refused(&world, &cookie, "no authoring").await;

    let computed = definition(json!([{ "name": "c", "expr": "1", "type": "number" }]));
    let cases = [
        (&def, "SELECT secret FROM receipts", None),
        (&def, sql.as_str(), Some("SELECT 2")),
        (&computed, sql.as_str(), None),
    ];
    for (def, stored, rows) in cases {
        let world = built(def, stored, rows).await;
        let cookie = builder(&world, &[(world.project, false)]).await;
        assert_refused(&world, &cookie, stored).await;
    }
}

/// Whether a pivot with levels may add up depends on the columns of its source,
/// so the server asks the source before it says whose SQL the card holds.
#[tokio::test]
async fn a_pivot_with_levels_is_held_to_what_its_source_makes_of_it() {
    let visual: VisualConfig = serde_json::from_value(json!({
        "click": "off", "x": "region", "col_col": "channel", "y": ["buyers"],
        "pivot_levels": {"children": ["city"], "measures": [{"as": "buyers", "fn": "distinct"}]}
    }))
    .unwrap();
    let column = |name: &str| json!({ "table": "receipts", "name": name });
    let mut def = serde_json::to_value(definition(json!([]))).unwrap();
    def["breakdowns"] = ["region", "city", "channel"]
        .map(|name| json!({ "column": column(name), "as": name }))
        .into();
    def["measures"] = json!([{ "fn": "distinct", "column": column("buyer"), "as": "buyers" }]);
    let def: BuilderDef = serde_json::from_value(def).unwrap();
    for writes_sql in [false, true] {
        let sql = generate_pivot_sql(&def, &visual).unwrap();
        let world = built(&def, &sql, None).await;
        let card = world.cards(world.board).await.remove(0);
        let id = card.id;
        let input = widgets::WidgetInput {
            chart_type: ChartType::Pivot,
            visual_config: visual.clone(),
            ..fixtures::input_of(card)
        };
        widgets::update(world.pool(), id, &input).await.unwrap();
        let cookie = builder(&world, &[(world.project, writes_sql)]).await;
        if writes_sql {
            assert_copied(&world, &cookie, "with SQL").await;
            continue;
        }
        let before = world.rows().await;
        let sent = world.copy_as(&cookie).await;
        // The source of the test has no address, which the answer names.
        let expected = json!({ "code": "source_not_configured" });
        assert_eq!(
            (sent.status, sent.body),
            (StatusCode::SERVICE_UNAVAILABLE, expected)
        );
        assert_eq!(world.rows().await, before);
    }
}

#[tokio::test]
async fn a_sql_card_takes_writing_sql_on_its_database() {
    for sql in [false, true] {
        let world = World::empty().await;
        let pool = world.pool();
        fixtures::sql_widget(pool, world.board, world.project, "SELECT 1").await;
        let cookie = builder(&world, &[(world.project, sql)]).await;
        if sql {
            assert_copied(&world, &cookie, "with SQL").await;
        } else {
            assert_refused(&world, &cookie, "without SQL").await;
        }
    }
}

#[tokio::test]
async fn a_values_query_takes_writing_sql_even_on_a_board_without_cards() {
    for sql in [false, true] {
        let world = World::empty().await;
        let filter = fixtures::values_filter("city", world.project, "SELECT 1, 1");
        world.set_filters(vec![filter]).await;
        let cookie = builder(&world, &[(world.project, sql)]).await;
        if sql {
            assert_copied(&world, &cookie, "with SQL").await;
        } else {
            assert_refused(&world, &cookie, "without SQL").await;
        }
    }
}

/// A saved question on the board, in folder `folder` with its own filter query
/// on `filtered`.
async fn placed(world: &World, folder: i64, filtered: i64) {
    let pool = world.pool();
    let card = fixtures::widget(pool, world.board, world.project, "Saved", 0).await;
    let filter = fixtures::values_filter("own", filtered, "SELECT 1, 1");
    questions::save_card(pool, card.id, folder, &[filter])
        .await
        .unwrap();
}

#[tokio::test]
async fn a_saved_question_takes_what_placing_it_takes() {
    // Seeing its folder and authoring on its database are enough.
    let world = World::empty().await;
    let library = fixtures::folder(world.pool(), "Library", 2).await.id;
    placed(&world, library, world.project).await;
    let folders = [(world.from, true), (world.to, true), (library, false)];
    let cookie = holding(&world, &folders, &[(world.project, true)]).await;
    assert_copied(&world, &cookie, "placeable").await;

    let world = World::empty().await;
    let hidden = fixtures::folder(world.pool(), "Hidden", 2).await.id;
    placed(&world, hidden, world.project).await;
    let cookie = builder(&world, &[(world.project, true)]).await;
    assert_refused(&world, &cookie, "question not seen").await;

    let world = World::empty().await;
    let other = fixtures::project(world.pool(), "other", true).await.id;
    placed(&world, world.from, other).await;
    let cookie = builder(&world, &[(other, true)]).await;
    assert_refused(&world, &cookie, "database not used").await;

    let world = World::empty().await;
    let other = fixtures::project(world.pool(), "other", true).await.id;
    placed(&world, world.from, other).await;
    let cookie = builder(&world, &[(world.project, true), (other, false)]).await;
    assert_refused(&world, &cookie, "filter query of the question").await;
}

#[tokio::test]
async fn opening_the_board_and_building_where_it_goes_are_asked_first() {
    let forbidden = (StatusCode::FORBIDDEN, json!({ "code": "forbidden" }));
    let world = World::empty().await;
    let pool = world.pool();
    let other = fixtures::project(pool, "other", true).await.id;
    fixtures::sql_widget(pool, world.board, other, "SELECT 1").await;
    let cookie = builder(&world, &[]).await;
    // Protected: a role without a field scope no longer opens the board.
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other)
        .execute(pool)
        .await
        .unwrap();
    let sent = world.copy_as(&cookie).await;
    assert_eq!((sent.status, sent.body), forbidden);

    let world = World::empty().await;
    let pool = world.pool();
    let only_to = roles::role(pool, "Only to", &[(world.to, true)], &[]).await;
    let (_user, cookie) = roles::holder(pool, "o@x.com", only_to).await;
    let sent = world.copy_as(&cookie).await;
    assert_eq!((sent.status, sent.body), forbidden);
    let only_from = roles::role(pool, "Only from", &[(world.from, true)], &[]).await;
    let (_user, cookie) = roles::holder(pool, "f@x.com", only_from).await;
    let before = world.rows().await;
    let sent = world.copy_as(&cookie).await;
    assert_eq!((sent.status, sent.body), forbidden);
    assert_eq!(
        world.rows().await,
        before,
        "nothing lands where one may not build"
    );
}

/// A viewer of the board is sent none of its SQL, which a copy in a folder of
/// their own would show them.
#[tokio::test]
async fn viewing_the_board_is_not_enough_to_copy_it() {
    let world = World::empty().await;
    fixtures::sql_widget(world.pool(), world.board, world.project, "SELECT 1").await;
    let folders = [(world.from, false), (world.to, true)];
    let cookie = holding(&world, &folders, &[(world.project, true)]).await;
    let before = world.rows().await;
    let sent = world.copy_as(&cookie).await;
    let expected = (StatusCode::FORBIDDEN, json!({ "code": "forbidden" }));
    assert_eq!((sent.status, sent.body), expected);
    assert_eq!(world.rows().await, before);
}

#[tokio::test]
async fn a_missing_board_folder_or_title_answers_as_other_routes_do() {
    let world = World::empty().await;
    let cases = [
        (world.board + 1, world.to, "T", StatusCode::NOT_FOUND),
        (world.board, 999, "T", StatusCode::UNPROCESSABLE_ENTITY),
        (
            world.board,
            world.to,
            "  ",
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
    ];
    for (board, folder_id, title, expected) in cases {
        let uri = format!("/api/v1/admin/dashboards/{board}/copy");
        let body = json!({ "folder_id": folder_id, "title": title });
        let sent = world.send(Method::POST, &uri, body).await;
        assert_eq!(sent.status, expected, "{board} {folder_id} {title}");
    }
}

/// A board whose content an admin may open keeps no linked list on a protected
/// source, as saving it there would not.
#[tokio::test]
async fn linked_filters_are_not_copied_onto_protected_content() {
    let world = World::full().await;
    let pool = world.pool();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(world.project)
        .execute(pool)
        .await
        .unwrap();
    assert_refused(&world, &world.admin, "protected and linked").await;
}

/// Opening already refuses a suspended source; each check of a card and a
/// filter holds on its own.
#[tokio::test]
async fn an_admin_is_held_by_a_suspended_source() {
    let world = World::empty().await;
    let pool = world.pool();
    let card = fixtures::sql_widget(pool, world.board, world.project, "SELECT 1").await;
    sqlx::query(
        "INSERT INTO field_sources (project_id, source_revision, suspended) VALUES (?, 1, 1)",
    )
    .bind(world.project)
    .execute(pool)
    .await
    .unwrap();
    let admin = fixtures::user(pool, "root@x.com", "", Role::Admin)
        .await
        .unwrap();
    let mut conn = pool.acquire().await.unwrap();
    let admin = BuildUser::load(&mut conn, admin).await.unwrap();
    drop(conn);
    let own = check_own(&world.state, &admin, &card, world.project).await;
    assert_eq!(own.map_err(|e| e.code()), Err("forbidden"));
    let filters = [fixtures::values_filter(
        "city",
        world.project,
        "SELECT 1, 1",
    )];
    let values = check_filters(pool, &admin, world.board, &filters).await;
    assert_eq!(values.map_err(|e| e.code()), Err("forbidden"));
}
