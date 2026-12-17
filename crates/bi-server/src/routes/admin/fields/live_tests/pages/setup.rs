use super::{OK, QUESTIONS, Value, json};
use crate::auth::{new_session_id, stored_id};
use crate::state::AppState;
use crate::test_support::{SECRET_KEY, call, fixtures, roles, signed_in, state_with_key};
use axum::http::{Method, StatusCode};
use bi_store::{models::Role, repos::sessions};
use sqlx::types::chrono::Utc;
use std::time::Duration;

pub(super) struct Case {
    _dir: tempfile::TempDir,
    pub(super) state: AppState,
    pub(super) owner: String,
    pub(super) other: String,
    pub(super) role: i64,
    pub(super) viewer: i64,
    uri: String,
}

impl Case {
    pub(super) async fn new() -> Self {
        let (dir, state) = state_with_key(SECRET_KEY).await.unwrap();
        let pool = &state.pool;
        let (admin, owner) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let second = new_session_id().unwrap();
        let expires = Utc::now().naive_utc() + Duration::from_secs(3600);
        sessions::create(pool, &stored_id(&second), admin.id, expires)
            .await
            .unwrap();
        let project = fixtures::live_project(pool, 5000).await.id;
        sqlx::query("UPDATE projects SET db_name='projection_race' WHERE id=?")
            .bind(project)
            .execute(pool)
            .await
            .unwrap();
        let folder = fixtures::folder(pool, "Orders", 0).await.id;
        let role = roles::role(pool, "Readers", &[(folder, false)], &[project]).await;
        let (viewer, _) = roles::holder(pool, "reader@example.test", role).await;
        sqlx::query(
            "WITH RECURSIVE ids(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM ids WHERE n<?)
            INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query)
            SELECT n,?,?,'Order '||n,'table','SELECT amount FROM sales_orders' FROM ids",
        )
        .bind(QUESTIONS)
        .bind(folder)
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
        Self {
            _dir: dir,
            state,
            owner,
            other: format!("mijhar_session={second}"),
            role,
            viewer: viewer.id,
            uri: format!("/api/v1/admin/projects/{project}/fields"),
        }
    }

    async fn request(
        &self,
        cookie: &str,
        method: Method,
        path: &str,
        body: Option<Value>,
        expected: StatusCode,
    ) -> Value {
        let uri = format!("{}{path}", self.uri);
        let sent = call(&self.state, method, &uri, cookie, body).await.unwrap();
        assert_eq!(sent.status, expected, "{uri}");
        sent.body
    }

    pub(super) async fn settings(&self) -> Value {
        self.request(&self.owner, Method::GET, "", None, OK).await
    }

    pub(super) fn reader<'a>(&self, settings: &'a Value) -> &'a Value {
        settings["roles"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["id"] == self.role)
            .unwrap()
    }

    pub(super) async fn draft(&self, mode: &str) -> Value {
        let settings = self.settings().await;
        let mut decision = json!({"role_id":self.role,"mode":mode,"builder_only":mode=="selected"});
        if mode == "selected" {
            decision["tables"] = json!([{"name":"sales_orders","columns":["city"]}]);
        }
        let mut roles = vec![decision];
        if settings["state"] == "legacy" {
            for role in settings["roles"].as_array().unwrap() {
                if role["id"] != self.role {
                    roles.push(json!({"role_id":role["id"],"mode":"none"}));
                }
            }
        }
        json!({"revision":settings["revision"],"roles":roles})
    }

    pub(super) async fn preview(
        &self,
        cookie: &str,
        draft: &Value,
        next: Option<&str>,
        expected: StatusCode,
    ) -> Value {
        let mut body = draft.clone();
        if let Some(token) = next {
            body["next"] = json!(token);
        }
        self.request(cookie, Method::POST, "/preview", Some(body), expected)
            .await
    }

    pub(super) async fn review(&self, cookie: &str, draft: &Value) -> String {
        let first = self.preview(cookie, draft, None, OK).await;
        self.finish(cookie, draft, first).await
    }

    pub(super) async fn finish(&self, cookie: &str, draft: &Value, mut page: Value) -> String {
        for _ in 0..100 {
            if let Some(next) = page["next"].as_str() {
                assert!(page["review"].is_null());
                page = self.preview(cookie, draft, Some(next), OK).await;
            } else {
                return page["review"].as_str().unwrap().to_owned();
            }
        }
        panic!("impact exceeded 100 pages");
    }

    pub(super) async fn put(
        &self,
        cookie: &str,
        draft: &Value,
        review: &str,
        expected: StatusCode,
    ) -> Value {
        let mut body = draft.clone();
        body["review"] = json!(review);
        body["confirm_losses"] = json!(true);
        self.request(cookie, Method::PUT, "", Some(body), expected)
            .await
    }

    pub(super) async fn post(&self, path: &str, body: Value) {
        self.request(&self.other, Method::POST, path, Some(body), OK)
            .await;
    }
}
