//! A world for the report tests: a server that can mail, an admin, viewers
//! who may open the folder, and a dashboard to put cards and reports on.

use bi_store::json_fields::{DashboardFilter, PublicFilters, VisualConfig};
use bi_store::models::{ChartType, Dashboard, Project, ProjectPermission, Role, User, Widget};
use bi_store::repos::permissions;
use bi_store::repos::reports::{
    self, Cadence, Report, ReportInput, Run, RunEnd, RunStatus, RunTrigger, Weekdays,
};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::types::chrono::NaiveDateTime;

use super::smtp::{Behaviour, FakeSmtp, Received};
use super::{fixtures, signed_in};
use crate::state::AppState;

pub fn at(text: &str) -> NaiveDateTime {
    NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
}

/// Which database the cards of the world read from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Db {
    /// A project whose connection variable is not set.
    Unconfigured,
    /// A project on a port nothing listens on.
    Unreachable,
    /// The database `just test-db` starts.
    #[cfg(feature = "live-db")]
    Live,
}

pub struct World {
    pub smtp: FakeSmtp,
    pub _dir: tempfile::TempDir,
    pub state: AppState,
    pub admin: User,
    pub admin_cookie: String,
    pub viewers: Vec<User>,
    pub project: Project,
    pub folder: i64,
}

pub async fn world(db: Db, viewers: usize) -> World {
    world_with(db, viewers, Behaviour::default()).await
}

pub async fn world_with(db: Db, viewers: usize, behaviour: Behaviour) -> World {
    let smtp = FakeSmtp::start(behaviour).await.unwrap();
    let dir = tempfile::tempdir().unwrap();
    let mut config = super::config(&dir).unwrap();
    config.mail = Some(smtp.config());
    config.secret_key = crate::secret::SecretKey::from_hex(super::SECRET_KEY);
    let pool = bi_store::db::open(&config.database_path).await.unwrap();
    let state = AppState::new(pool, config);
    let (admin, admin_cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let project = match db {
        Db::Unconfigured => fixtures::project(&state.pool, "alpha", true).await,
        Db::Unreachable => {
            let id = crate::alerts::tests::unreachable(&state).await;
            bi_store::repos::projects::get(&state.pool, id)
                .await
                .unwrap()
        }
        #[cfg(feature = "live-db")]
        Db::Live => fixtures::live_project(&state.pool, 5000).await,
    };
    let folder = fixtures::folder(&state.pool, project.id, "A", 0).await;
    let mut people = Vec::new();
    for n in 0..viewers {
        let email = format!("v{n}@x.com");
        let (viewer, _) = signed_in(&state.pool, &email, Role::Viewer, 3600)
            .await
            .unwrap();
        let grant = ProjectPermission {
            user_id: viewer.id,
            project_id: project.id,
            all_folders: true,
            can_browse_tables: false,
        };
        permissions::grant_project(&state.pool, &grant)
            .await
            .unwrap();
        people.push(viewer);
    }
    World {
        smtp,
        _dir: dir,
        state,
        admin,
        admin_cookie,
        viewers: people,
        project,
        folder: folder.id,
    }
}

impl World {
    pub fn viewer_ids(&self) -> Vec<i64> {
        self.viewers.iter().map(|v| v.id).collect()
    }

    pub async fn dashboard(&self, filters: Vec<DashboardFilter>) -> Dashboard {
        fixtures::dashboard_with_filters(&self.state.pool, self.folder, filters).await
    }

    /// A card of `kind` that runs `sql`, at `position`.
    pub async fn card(
        &self,
        dashboard: i64,
        kind: ChartType,
        title: &str,
        sql: &str,
        config: VisualConfig,
    ) -> Widget {
        let input = WidgetInput {
            builder: None,
            title: title.to_owned(),
            chart_type: kind,
            sql_query: if kind.is_text() {
                String::new()
            } else {
                sql.to_owned()
            },
            visual_config: config,
            position: self.next_position(dashboard).await,
            width: 2,
            height: 2,
            project_id: None,
            tab_id: None,
            body: kind.is_text().then(|| title.to_owned()),
            rows_sql: None,
        };
        widgets::create(&self.state.pool, dashboard, &input)
            .await
            .unwrap()
    }

    async fn next_position(&self, dashboard: i64) -> i64 {
        i64::try_from(
            widgets::list(&self.state.pool, dashboard)
                .await
                .unwrap()
                .len(),
        )
        .unwrap()
    }

    /// A weekly report, Sundays at 08:00 on a UTC clock, due at `due`.
    pub async fn report(
        &self,
        dashboard: i64,
        due: &str,
        change: impl FnOnce(&mut ReportInput),
    ) -> Report {
        let mut input = ReportInput {
            dashboard_id: dashboard,
            name: "Weekly sales".to_owned(),
            cadence: Cadence::Weekly,
            weekdays: Weekdays::from_days(&[0]).unwrap(),
            month_day: None,
            hour: 8,
            filters: PublicFilters::default(),
            hidden_widgets: Vec::new(),
            paused: false,
            next_run_at: at(due),
            recipients: self.viewer_ids(),
        };
        change(&mut input);
        reports::create(&self.state.pool, &input, self.admin.id)
            .await
            .unwrap()
    }

    pub async fn get(&self, id: i64) -> Report {
        reports::get(&self.state.pool, id).await.unwrap()
    }

    /// The runs of a report, oldest first.
    pub async fn runs(&self, id: i64) -> Vec<Run> {
        let mut found = reports::runs(&self.state.pool, id, 50).await.unwrap();
        found.reverse();
        found
    }

    pub fn mail(&self) -> Vec<Received> {
        self.smtp.messages()
    }

    pub async fn open_run(&self, id: i64, trigger: RunTrigger, started: &str) -> i64 {
        let none = PublicFilters::default();
        reports::start_run(&self.state.pool, id, trigger, at(started), &none)
            .await
            .unwrap()
    }

    pub async fn close_run(&self, run: i64, status: RunStatus, finished: &str) {
        let end = RunEnd {
            status,
            error_code: None,
            failed_widgets: Vec::new(),
            rejected_user_ids: Vec::new(),
            sent_count: 0,
            recipient_count: 0,
            finished_at: at(finished),
            retry: None,
        };
        reports::finish_run(&self.state.pool, run, &end, false)
            .await
            .unwrap();
    }
}
