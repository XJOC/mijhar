mod rights;

use axum::http::{Method, StatusCode};
use bi_store::json_fields::{BoardLink, DashboardFilter, VisualConfig};
use bi_store::models::{ChartType, Role, Widget};
use bi_store::repos::arrangement::{self, Placement};
use bi_store::repos::questions;
use bi_store::repos::{dashboards, favorites, locks, tabs, widgets};
use serde_json::{Value, json};
use sqlx::SqlitePool;

use super::*;
use crate::test_support::{self, Sent, call, fixtures, locks as pins, roles, signed_in};

/// A board in folder `from` with two tabs, an arranged first one, linked
/// filters and one card of each kind that needs no metric.
struct World {
    state: AppState,
    _dir: tempfile::TempDir,
    admin: String,
    project: i64,
    from: i64,
    to: i64,
    board: i64,
}

impl World {
    async fn empty() -> Self {
        let (dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let (_admin, admin) = signed_in(pool, "a@x.com", Role::Admin, 3600).await.unwrap();
        let project = fixtures::project(pool, "sales", true).await.id;
        let from = fixtures::folder(pool, "From", 0).await.id;
        let to = fixtures::folder(pool, "To", 1).await.id;
        let board = fixtures::dashboard(pool, from, "Daily").await.id;
        Self {
            state,
            _dir: dir,
            admin,
            project,
            from,
            to,
            board,
        }
    }

    fn pool(&self) -> &SqlitePool {
        &self.state.pool
    }

    async fn full() -> Self {
        let world = Self::empty().await;
        let (pool, board) = (world.pool(), world.board);
        let sql = fixtures::rows_widget(pool, board, world.project, "SELECT 1", "SELECT 2").await;
        let saved = fixtures::widget(pool, board, world.project, "Saved", 1).await;
        questions::save_card(pool, saved.id, world.from, &[])
            .await
            .unwrap();
        tabs::add(pool, board, "Second", Some("First"))
            .await
            .unwrap();
        let first = tabs::list(pool, board).await.unwrap()[0].id;
        let places = [(sql.id, 13, 4), (saved.id, 1, 1)].map(|(id, col, row)| Placement {
            id,
            col,
            row,
            width: 12,
            height: 2,
        });
        arrangement::save(pool, board, Some(first), &places)
            .await
            .unwrap();
        world.text_card("Notes on the second tab").await;
        world.link_filters().await;
        world
    }

    async fn text_card(&self, body: &str) {
        let second = tabs::list(self.pool(), self.board).await.unwrap()[1].id;
        let card = json!({
            "dashboard_id": self.board, "tab_id": second, "title": "", "chart_type": "text",
            "sql_query": "", "visual_config": { "x": null, "y": [] }, "position": 0,
            "width": 24, "height": 1, "body": body
        });
        let uri = "/api/v1/admin/widgets";
        let sent = self.send(Method::POST, uri, card).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    }

    async fn link_filters(&self) {
        let parent = fixtures::values_filter("city", self.project, "SELECT 'a', 'a'");
        let child = DashboardFilter {
            depends_on: Some("city".to_owned()),
            default_values: vec!["b".to_owned()],
            ..fixtures::values_filter("branch", self.project, "SELECT 'b', 'b'")
        };
        self.set_filters(vec![parent, child]).await;
    }

    async fn set_filters(&self, filters: Vec<DashboardFilter>) {
        let board = dashboards::get(self.pool(), self.board).await.unwrap();
        let input = dashboards::DashboardInput {
            title: board.title,
            description: "What it shows".to_owned(),
            filters,
        };
        dashboards::update(self.pool(), self.board, board.folder_id, &input)
            .await
            .unwrap();
    }

    async fn send(&self, method: Method, uri: &str, body: Value) -> Sent {
        call(&self.state, method, uri, &self.admin, Some(body))
            .await
            .unwrap()
    }

    async fn copy_as(&self, cookie: &str) -> Sent {
        let uri = format!("/api/v1/admin/dashboards/{}/copy", self.board);
        let body = json!({ "folder_id": self.to, "title": "Copy" });
        call(&self.state, Method::POST, &uri, cookie, Some(body))
            .await
            .unwrap()
    }

    async fn cards(&self, board: i64) -> Vec<Widget> {
        widgets::list_with_builder(self.pool(), board)
            .await
            .unwrap()
    }

    /// Rows of every table a copy writes to.
    async fn rows(&self) -> [i64; 4] {
        let mut counts = [0; 4];
        let tables = [
            "dashboards_all",
            "dashboard_tabs",
            "widgets",
            "questions_all",
        ];
        for (count, table) in counts.iter_mut().zip(tables) {
            let sql = format!("SELECT COUNT(*) FROM {table}");
            *count = sqlx::query_scalar(sqlx::AssertSqlSafe(sql))
                .fetch_one(self.pool())
                .await
                .unwrap();
        }
        counts
    }

    /// The admin's copy as far as the check, to change something before the write.
    async fn checked(&self) -> (BrowserAccess, i64, Checked) {
        use axum::extract::FromRequestParts;

        let request = test_support::api_request(Method::POST, "/", Some(&self.admin), None);
        let mut parts = request.into_parts().0;
        let browser = BrowserAccess::from_request_parts(&mut parts, &self.state)
            .await
            .unwrap();
        let builder = BuildUser::from_request_parts(&mut parts, &self.state)
            .await
            .unwrap();
        let checked = check(&self.state, &browser, &builder, self.board, self.to)
            .await
            .unwrap();
        (browser, builder.revision(), checked)
    }
}

/// Everything about a card that a copy keeps.
fn kept(card: &Widget, tabs: &[bi_store::models::Tab]) -> String {
    let tab = tabs.iter().position(|tab| Some(tab.id) == card.tab_id);
    format!(
        "{tab:?} {:?} {} {} {:?} {:?} {:?} {:?} {:?} {:?} {:?} {:?}",
        card.chart_type,
        card.title,
        card.sql_query,
        card.rows_sql,
        card.body,
        card.visual_config,
        card.builder,
        (card.position, card.width, card.height),
        card.place,
        card.project_id,
        card.question.map(|saved| saved.id),
    )
}

#[tokio::test]
async fn a_copy_holds_the_filters_tabs_and_cards_of_the_board() {
    let world = World::full().await;
    let pool = world.pool();
    let user = fixtures::user(pool, "v@x.com", "", Role::Viewer)
        .await
        .unwrap();
    favorites::add_visible(pool, user.id, world.board, |_, _| true)
        .await
        .unwrap();
    let sent = world.copy_as(&world.admin).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    let copy = sent.body["id"].as_i64().unwrap();
    let original = dashboards::get(pool, world.board).await.unwrap();
    let made = dashboards::get(pool, copy).await.unwrap();
    assert_eq!((made.folder_id, made.title.as_str()), (world.to, "Copy"));
    assert_eq!(made.description, original.description);
    assert_eq!(made.filters, original.filters);
    assert_eq!(sent.body["filters"][1]["depends_on"], "city");

    let old_tabs = tabs::list(pool, world.board).await.unwrap();
    let new_tabs = tabs::list(pool, copy).await.unwrap();
    let names = |tabs: &[bi_store::models::Tab]| -> Vec<String> {
        tabs.iter().map(|tab| tab.name.clone()).collect()
    };
    assert_eq!(names(&new_tabs), ["First", "Second"]);
    assert!(
        new_tabs
            .iter()
            .all(|t| old_tabs.iter().all(|o| o.id != t.id))
    );

    let old = world.cards(world.board).await;
    let new = world.cards(copy).await;
    assert_eq!(new.len(), 3);
    assert_eq!(new.iter().filter(|card| card.place.is_some()).count(), 2);
    let old_kept: Vec<String> = old.iter().map(|card| kept(card, &old_tabs)).collect();
    let new_kept: Vec<String> = new.iter().map(|card| kept(card, &new_tabs)).collect();
    assert_eq!(new_kept, old_kept);
    let held: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM favorites")
        .fetch_one(pool)
        .await
        .unwrap();
    assert_eq!(held, 1);
}

/// A link is judged for each reader when the board is read, so the copy keeps
/// it even where the person copying does not see the board it opens.
#[tokio::test]
async fn a_link_to_another_board_is_copied_as_it_is() {
    let world = World::empty().await;
    let pool = world.pool();
    let hidden = fixtures::folder(pool, "Hidden", 2).await.id;
    let delivery = vec![fixtures::text_filter("delivery")];
    let target = fixtures::dashboard_with_filters(pool, hidden, delivery).await;
    let card = fixtures::sql_widget(pool, world.board, world.project, "SELECT 1").await;
    let id = card.id;
    let input = widgets::WidgetInput {
        chart_type: ChartType::Bar,
        visual_config: VisualConfig {
            x: Some("city".into()),
            y: vec!["total".into()],
            board_link: Some(BoardLink {
                dashboard_id: target.id,
                column: "city".into(),
                target: "delivery".into(),
                filters: vec![],
            }),
            ..VisualConfig::default()
        },
        ..fixtures::input_of(card)
    };
    let original = widgets::update(pool, id, &input).await.unwrap();
    assert!(original.visual_config.board_link.is_some());
    let cookie = rights::builder(&world, &[(world.project, true)]).await;
    let sent = world.copy_as(&cookie).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    let made = world.cards(sent.body["id"].as_i64().unwrap()).await;
    assert_eq!(made[0].visual_config, original.visual_config);
}

/// What an admin set on a board locks it against its builders; a copy is a new
/// board with none of it.
#[tokio::test]
async fn a_copy_takes_no_public_link_alert_or_report() {
    let world = World::empty().await;
    let pool = world.pool();
    let card = fixtures::sql_widget(pool, world.board, world.project, "SELECT 1").await;
    let admin = fixtures::user(pool, "r@x.com", "", Role::Admin)
        .await
        .unwrap()
        .id;
    pins::public_link(pool, world.board, admin).await;
    pins::alert_on(pool, card.id, admin).await;
    pins::schedule_on(pool, world.board, admin).await;
    let sent = world.copy_as(&world.admin).await;
    assert_eq!(sent.status, StatusCode::CREATED, "{}", sent.body);
    let copy = sent.body["id"].as_i64().unwrap();
    let set = locks::of_dashboard(pool, copy).await.unwrap();
    assert!(!set.public_link && !set.schedule && set.alert_cards.is_empty());
}

#[tokio::test]
async fn a_change_to_the_copy_of_a_card_leaves_the_original() {
    let world = World::full().await;
    let sent = world.copy_as(&world.admin).await;
    let copy = sent.body["id"].as_i64().unwrap();
    let own = |cards: Vec<Widget>| cards.into_iter().find(|c| c.title == "Query").unwrap();
    let original = own(world.cards(world.board).await);
    let made = own(world.cards(copy).await);
    let id = made.id;
    let input = bi_store::repos::widgets::WidgetInput {
        sql_query: "SELECT 9".to_owned(),
        ..fixtures::input_of(made)
    };
    widgets::update(world.pool(), id, &input).await.unwrap();
    assert_eq!(own(world.cards(world.board).await), original);
}

#[tokio::test]
async fn a_failure_part_way_leaves_nothing() {
    let world = World::full().await;
    let before = world.rows().await;
    let fail = "CREATE TRIGGER fail_the_second BEFORE INSERT ON widgets
                WHEN (SELECT COUNT(*) FROM widgets) = 4
                BEGIN SELECT RAISE(ABORT, 'stop'); END";
    sqlx::query(fail).execute(world.pool()).await.unwrap();
    let sent = world.copy_as(&world.admin).await;
    assert!(!sent.status.is_success(), "{}", sent.body);
    assert_eq!(world.rows().await, before);
}

/// What was checked is what is written, or nothing is.
#[tokio::test]
async fn a_board_changed_after_its_check_is_not_copied() {
    let changes = [
        "UPDATE dashboards_all SET title = 'Renamed'",
        "UPDATE dashboard_tabs SET name = 'Third' WHERE position = 1",
        "UPDATE widgets SET width = 11 WHERE width = 12",
        "UPDATE questions_all SET sql_query = 'SELECT 3' WHERE sql_query = 'SELECT 1'",
        "UPDATE questions_all SET filters_json = '[{\"name\":\"n\",\"label\":\"n\",\
         \"kind\":\"text\",\"multiple\":false,\"allowed_values\":[]}]' \
         WHERE folder_id IS NOT NULL",
        "UPDATE dashboards_all SET trashed_at = datetime('now')",
    ];
    for change in changes {
        let world = World::full().await;
        let (browser, revision, checked) = world.checked().await;
        let done = sqlx::query(change).execute(world.pool()).await.unwrap();
        assert!(done.rows_affected() > 0, "{change}");
        let before = world.rows().await;
        let target = (revision, world.to);
        let refused = write(world.pool(), &browser, target, &checked, "Copy").await;
        let code = refused.map_err(|error| error.code());
        assert_eq!(code, Err("conflict"), "{change}");
        assert_eq!(world.rows().await, before, "{change}");
    }
}

#[tokio::test]
async fn a_change_of_grants_after_the_check_stops_the_write() {
    let world = World::full().await;
    let (browser, revision, checked) = world.checked().await;
    let pool = world.pool();
    roles::role(pool, "New", &[(world.from, false)], &[]).await;
    let user = fixtures::user(pool, "v@x.com", "", Role::Viewer)
        .await
        .unwrap();
    fixtures::grant_folder(pool, user.id, world.from).await;
    let before = world.rows().await;
    let target = (revision, world.to);
    let refused = write(pool, &browser, target, &checked, "Copy").await;
    assert_eq!(refused.map_err(|error| error.code()), Err("conflict"));
    assert_eq!(world.rows().await, before);
}
