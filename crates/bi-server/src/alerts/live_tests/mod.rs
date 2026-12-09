//! Whole checks against the database `just test-db` starts: a real number
//! is read, the state moves, and real mail goes to a local SMTP listener.

use axum::http::{Method, StatusCode};
use bi_store::json_fields::{
    AlertValue, ColumnPick, DashboardFilter, FilterKind, NoColumn, Pick, PublicFilters,
};
use bi_store::models::{ChartType, ProjectPermission, Role, User, Widget};
use bi_store::repos::alerts::{self, Alert, AlertInput, EventKind, Frequency, Op, Repeat, State};
use bi_store::repos::{permissions, users};
use serde_json::json;

use super::tests::at;
use super::{Trigger, check};
use crate::state::AppState;
use crate::test_support::smtp::{Behaviour, FakeSmtp, Received};
use crate::test_support::{self, call, fixtures, signed_in};

struct World {
    smtp: FakeSmtp,
    _dir: tempfile::TempDir,
    state: AppState,
    admin: User,
    admin_cookie: String,
    viewer: User,
    project: i64,
    folder: i64,
}

async fn world() -> World {
    world_with(Behaviour::default()).await
}

async fn world_with(behaviour: Behaviour) -> World {
    let smtp = FakeSmtp::start(behaviour).await.unwrap();
    let (dir, state) = test_support::cards::state_with_mail(smtp.config())
        .await
        .unwrap();
    let (admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, _) = signed_in(&state.pool, "v@x.com", Role::Viewer, 3600)
        .await
        .unwrap();
    let project = fixtures::live_project(&state.pool, 5000).await;
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let grant = ProjectPermission {
        user_id: viewer.id,
        project_id: project.id,
        all_folders: true,
        can_browse_tables: false,
    };
    permissions::grant_project(&state.pool, &grant)
        .await
        .unwrap();
    World {
        smtp,
        _dir: dir,
        state,
        admin,
        admin_cookie,
        viewer,
        project: project.id,
        folder: folder.id,
    }
}

fn number_filter(name: &str, kind: FilterKind) -> DashboardFilter {
    let mut filter = fixtures::text_filter(name);
    filter.kind = kind;
    filter.multiple = false;
    filter
}

impl World {
    async fn card(&self, kind: ChartType, sql: &str, filters: Vec<DashboardFilter>) -> Widget {
        let dashboard =
            fixtures::dashboard_with_filters(&self.state.pool, self.folder, filters).await;
        let widget = fixtures::sql_widget(&self.state.pool, dashboard.id, sql).await;
        let input = bi_store::repos::widgets::WidgetInput {
            builder: None,
            title: widget.title.clone(),
            chart_type: kind,
            sql_query: widget.sql_query.clone(),
            visual_config: widget.visual_config.clone(),
            position: 0,
            width: 2,
            height: 2,
            project_id: None,
            tab_id: None,
            body: None,
            rows_sql: None,
        };
        bi_store::repos::widgets::update(&self.state.pool, widget.id, &input)
            .await
            .unwrap()
    }

    /// An hourly "above 50" alert on a card that is a number, due at 10:00.
    async fn alert(&self, widget: i64, change: impl FnOnce(&mut AlertInput)) -> Alert {
        let mut input = AlertInput {
            widget_id: widget,
            name: "Orders above 50".to_owned(),
            value: AlertValue::Card(NoColumn {}),
            op: Op::Gt,
            limit: Some("50".to_owned()),
            filters: PublicFilters::default(),
            frequency: Frequency::Hourly,
            hour: None,
            repeat: Repeat::Once,
            paused: false,
            next_check_at: at("2026-12-09 10:00:00"),
            recipients: vec![self.viewer.id],
        };
        change(&mut input);
        alerts::create(&self.state.pool, &input, self.admin.id)
            .await
            .unwrap()
    }

    async fn check(&self, id: i64, trigger: Trigger, now: &str) {
        let turn = self.state.mail_turn.take().await.unwrap();
        let mail = self.state.config.mail.as_ref().unwrap();
        check_one(&self.state, mail, &turn, id, trigger, now).await;
    }

    async fn get(&self, id: i64) -> Alert {
        alerts::get(&self.state.pool, id).await.unwrap()
    }

    async fn kinds(&self, id: i64) -> Vec<EventKind> {
        let mut found = alerts::events(&self.state.pool, id, 50).await.unwrap();
        found.reverse();
        found.into_iter().map(|e| e.kind).collect()
    }

    fn mail(&self) -> Vec<Received> {
        self.smtp.messages()
    }

    async fn set_filter(&self, id: i64, name: &str, value: &str) {
        let json = format!(r#"{{"{name}":["{value}"]}}"#);
        sqlx::query("UPDATE alerts SET filters_json = ? WHERE id = ?")
            .bind(json)
            .bind(id)
            .execute(&self.state.pool)
            .await
            .unwrap();
    }
}

async fn check_one(
    state: &AppState,
    mail: &crate::mail::config::MailConfig,
    turn: &tokio::sync::OwnedSemaphorePermit,
    id: i64,
    trigger: Trigger,
    now: &str,
) {
    check(state, mail, turn, id, trigger, at(now))
        .await
        .unwrap();
}

const COUNT_UPTO: &str = "SELECT COUNT(*) AS c FROM numbers [[WHERE n <= {{upto}}]]";

async fn counting(world: &World) -> Widget {
    world
        .card(
            ChartType::Kpi,
            COUNT_UPTO,
            vec![number_filter("upto", FilterKind::Number)],
        )
        .await
}

mod readings;
mod scheduled;
mod states;

#[tokio::test]
async fn a_script_in_the_name_reaches_the_mail_as_text() {
    let w = world().await;
    let card = counting(&w).await;
    let alert = w
        .alert(card.id, |a| {
            a.name = "<script>alert(1)</script>".to_owned();
            a.filters = PublicFilters([("upto".to_owned(), vec!["100".to_owned()])].into());
        })
        .await;
    w.check(alert.id, Trigger::Scheduled, "2026-12-09 10:00:00")
        .await;
    let html = w.mail()[0].part("text/html");
    assert!(html.contains("100"), "{html}");
    assert!(!html.contains("<script>"), "{html}");
    assert!(
        html.contains("&lt;script&gt;alert(1)&lt;/script&gt;"),
        "{html}"
    );
}
