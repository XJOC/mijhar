use axum::http::{Method, StatusCode, header};
use bi_store::models::Role;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, api_request, call, fixtures, roles, send, signed_in};

pub(super) const LINK: &str = "/api/v1/admin/assistant/link";
const CATALOG: &str = "/api/v1/admin/assistant/catalog";

pub(super) struct World {
    _dir: tempfile::TempDir,
    pub(super) state: AppState,
    pub(super) admin: String,
    pub(super) role: i64,
    pub(super) folder: i64,
    pub(super) db: i64,
}

impl World {
    pub(super) async fn new() -> Self {
        let (dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let (user, admin) = signed_in(pool, "private@x.com", Role::Admin, 3600)
            .await
            .unwrap();
        let db = fixtures::project(pool, "private_db", true).await.id;
        let folder = fixtures::folder(pool, "Private folder", 0).await.id;
        Self {
            _dir: dir,
            state,
            admin,
            role: user.role_id,
            folder,
            db,
        }
    }

    pub(super) fn policy(&self) -> Value {
        json!({"project_id":self.db,"folder_id":self.folder,"table":"private_orders","fields":[
          {"label":"Sales","column":"private_total","operation":"sum"},
          {"label":"By month","column":"private_date","operation":"month"},
          {"label":"Region","column":"private_region","operation":"group"}
        ]})
    }
    pub(super) async fn put(&self, role: i64, policy: Value) -> Sent {
        let url = format!("/api/v1/admin/assistant/policies/{role}");
        call(
            &self.state,
            Method::PUT,
            &url,
            &self.admin,
            Some(json!({"policy":policy})),
        )
        .await
        .unwrap()
    }
    pub(super) async fn options(&self, cookie: &str) -> Value {
        let response = call(&self.state, Method::GET, LINK, cookie, None)
            .await
            .unwrap();
        assert_eq!(response.status, StatusCode::OK);
        response.body
    }
    pub(super) async fn issue(&self, cookie: &str) -> String {
        let options = self.options(cookie).await;
        let body = json!({"revision":options["revision"],"fields":[0,1]});
        let sent = call(&self.state, Method::POST, LINK, cookie, Some(body))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK);
        sent.body["token"].as_str().unwrap().to_owned()
    }
    pub(super) async fn catalog(&self, token: &str) -> Sent {
        let mut req = api_request(Method::POST, CATALOG, None, None);
        req.headers_mut().insert(
            header::AUTHORIZATION,
            format!("Bearer {token}").parse().unwrap(),
        );
        send(&self.state, req).await.unwrap()
    }
    pub(super) async fn link(&self) -> (String, Value) {
        assert_eq!(
            self.put(self.role, self.policy()).await.status,
            StatusCode::NO_CONTENT
        );
        let token = self.issue(&self.admin).await;
        let sent = self.catalog(&token).await;
        assert_eq!(sent.status, StatusCode::OK);
        (token, sent.body)
    }
}

#[tokio::test]
async fn private_by_default_even_for_admin_and_only_selected_labels_leave() {
    let w = World::new().await;
    assert!(w.options(&w.admin).await.is_null());
    assert_eq!(
        call(&w.state, Method::POST, CATALOG, &w.admin, None)
            .await
            .unwrap()
            .status,
        StatusCode::UNAUTHORIZED
    );
    let (token, body) = w.link().await;
    assert_eq!(body["link"].as_str().unwrap().len(), 64);
    assert_eq!(
        body,
        json!({"link":body["link"],"fields":[{"label":"Sales","operation":"sum"},{"label":"By month","operation":"month"}]})
    );
    let cookie = format!("mijhar_session={token}");
    for path in ["/api/v1/workspace/tree", "/api/v1/questions", LINK] {
        assert_eq!(
            call(&w.state, Method::GET, path, &cookie, None)
                .await
                .unwrap()
                .status,
            StatusCode::UNAUTHORIZED
        );
    }
    let next = w.issue(&w.admin).await;
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    assert_eq!(
        call(&w.state, Method::DELETE, LINK, &w.admin, None)
            .await
            .unwrap()
            .status,
        StatusCode::NO_CONTENT
    );
    assert_eq!(w.catalog(&next).await.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn policies_are_closed_and_grants_expire_and_throttle() {
    let w = World::new().await;
    for (name, value) in [
        ("column", "*"),
        ("operation", "raw"),
        ("label", "x\n"),
        ("label", "Sales"),
        ("sql", "SELECT"),
    ] {
        let mut p = w.policy();
        p["fields"][1][name] = json!(value);
        assert_eq!(
            w.put(w.role, p).await.status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    let (token, _) = w.link().await;
    sqlx::query("UPDATE sessions SET assistant_calls=60")
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(
        w.catalog(&token).await.status,
        StatusCode::TOO_MANY_REQUESTS
    );
    sqlx::query("UPDATE sessions SET assistant_until=0")
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    let next = w.issue(&w.admin).await;
    w.put(w.role, Value::Null).await;
    assert_eq!(w.catalog(&next).await.status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn the_current_role_and_grants_are_required_on_each_request() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let role = roles::role(pool, "Writer", &[(w.folder, true)], &[w.db]).await;
    let (_, writer) = roles::holder(pool, "writer@x.com", role).await;
    assert!(w.options(&writer).await.is_null());
    let path = format!("/api/v1/admin/assistant/policies/{role}");
    assert_eq!(
        call(
            &w.state,
            Method::PUT,
            &path,
            &writer,
            Some(json!({"policy":w.policy()}))
        )
        .await
        .unwrap()
        .status,
        StatusCode::FORBIDDEN
    );
    w.put(role, w.policy()).await;
    let token = w.issue(&writer).await;
    assert_eq!(w.catalog(&token).await.status, StatusCode::OK);
    sqlx::query("UPDATE role_projects SET builder_only=1")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    assert!(w.options(&writer).await.is_null());
    sqlx::query("UPDATE role_projects SET builder_only=0")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    let next = w.issue(&writer).await;
    sqlx::query("DELETE FROM role_folders WHERE role_id=?")
        .bind(role)
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(w.catalog(&next).await.status, StatusCode::UNAUTHORIZED);
    let response = call(&w.state, Method::GET, LINK, &writer, None)
        .await
        .unwrap();
    assert_eq!(response.status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn changing_the_source_disables_the_policy_and_its_existing_link() {
    let w = World::new().await;
    let (token, _) = w.link().await;
    sqlx::query("UPDATE projects SET name='Replacement' WHERE id=?")
        .bind(w.db)
        .execute(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(w.catalog(&token).await.status, StatusCode::UNAUTHORIZED);
    assert!(w.options(&w.admin).await.is_null());
}
