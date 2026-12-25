use super::*;
use crate::query::cache::Owner;
use crate::test_support::{fixtures, warm_widget};
use bi_engine::limits::Output;

pub(super) struct Channels {
    widget: i64,
    schedule: i64,
    alert: i64,
    link: i64,
    token: String,
}

impl Channels {
    pub(super) async fn create(live: &Live) -> Self {
        let pool = &live.state.pool;
        let widget = sqlx::query_scalar("SELECT id FROM widgets WHERE dashboard_id=?")
            .bind(live.board)
            .fetch_one(pool)
            .await
            .unwrap();
        let uri = format!("/api/v1/admin/dashboards/{}/public-links", live.board);
        let sent = call(
            &live.state,
            Method::POST,
            &uri,
            &live.admin,
            Some(json!({"filters":{}})),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, StatusCode::CREATED);
        let link = sent.body["id"].as_i64().unwrap();
        let token = sent.body["token"].as_str().unwrap().to_owned();
        let schedule = sqlx::query_scalar(
            "INSERT INTO report_schedules(dashboard_id,name,cadence,hour,next_run_at,retry_at,retry_attempt,created_by)
             SELECT dashboard_id,'Daily','daily',1,'later','soon',1,created_by FROM public_links WHERE id=? RETURNING id"
        ).bind(link).fetch_one(pool).await.unwrap();
        let alert = sqlx::query_scalar(
            "INSERT INTO alerts(widget_id,name,op,frequency,next_check_at,retry_at,retry_attempt,created_by)
             SELECT ?,'Rows','rows','hourly','later','soon',1,created_by FROM public_links WHERE id=? RETURNING id"
        ).bind(widget).bind(link).fetch_one(pool).await.unwrap();
        sqlx::query("INSERT INTO report_recipients(schedule_id,user_id) SELECT ?,user_id FROM user_roles WHERE role_id=?")
            .bind(schedule).bind(live.sales.id).execute(pool).await.unwrap();
        sqlx::query("INSERT INTO alert_recipients(alert_id,user_id) SELECT ?,user_id FROM user_roles WHERE role_id=?")
            .bind(alert).bind(live.sales.id).execute(pool).await.unwrap();
        Self {
            widget,
            schedule,
            alert,
            link,
            token,
        }
    }

    pub(super) fn check_preview(&self, items: &[Value]) {
        impact(items, "link", self.link, "Sales", "revoke", 1);
        impact(items, "schedule", self.schedule, "Daily", "stop", 1);
        impact(items, "alert", self.alert, "Rows", "stop", 1);
    }

    pub(super) async fn check_storage(&self, live: &Live, stopped: bool) {
        let actual: (bool,bool,bool) = sqlx::query_as(
            "SELECT NOT EXISTS(SELECT 1 FROM public_links WHERE id=?),
             s.paused_at IS NOT NULL AND s.next_run_at IS NULL AND s.retry_at IS NULL AND s.retry_attempt=0,
             a.paused_at IS NOT NULL AND a.next_check_at IS NULL AND a.retry_at IS NULL AND a.retry_attempt=0
             FROM report_schedules s CROSS JOIN alerts a WHERE s.id=? AND a.id=?")
            .bind(self.link).bind(self.schedule).bind(self.alert)
            .fetch_one(&live.state.pool).await.unwrap();
        assert_eq!(actual, (stopped, stopped, stopped));
    }

    pub(super) async fn open_cached(&self, live: &Live) {
        let owner = Owner {
            widget_id: self.widget,
            dashboard_id: live.board,
            project_id: live.project,
        };
        let output = Output {
            chunks: vec![br#"{"columns":["n"],"rows":[[7]],"truncated":false}"#.to_vec()],
            rows: 1,
            truncated: false,
        };
        warm_widget(&live.state, owner, Default::default(), output).await;
        self.public(live, StatusCode::OK).await;
    }

    pub(super) async fn blocked(&self, live: &Live) {
        self.check_storage(live, true).await;
        self.public(live, StatusCode::NOT_FOUND).await;
        assert!(fixtures::query_logs(&live.state.pool).await.is_empty());
    }

    async fn public(&self, live: &Live, status: StatusCode) {
        let page = format!("/api/v1/public/{}", self.token);
        let run = format!("{page}/widgets/{}/run", self.widget);
        for (method, uri) in [(Method::GET, page.as_str()), (Method::POST, run.as_str())] {
            let sent = send(&live.state, api_request(method, uri, None, None))
                .await
                .unwrap();
            assert_eq!(sent.status, status);
            if status == StatusCode::NOT_FOUND {
                assert_eq!(sent.body, json!({"code":"public_link_not_found"}));
            } else if uri == run {
                assert_eq!(sent.body["rows"], json!([[7]]));
            }
        }
    }
}
