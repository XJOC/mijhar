use super::{Method, StatusCode, Value, call, json};
use crate::state::AppState;
use crate::test_support::{fixtures, roles, signed_in, state_with_key};
use bi_store::models::Role;

pub(super) struct Reader {
    pub(super) id: i64,
    pub(super) cookie: String,
}

pub(super) struct Live {
    pub(super) dir: tempfile::TempDir,
    pub(super) state: AppState,
    pub(super) admin: String,
    pub(super) project: i64,
    pub(super) board: i64,
    pub(super) sales: Reader,
    pub(super) matching: Reader,
    pub(super) folder: Reader,
}

async fn reader(pool: &sqlx::SqlitePool, name: &str, folder: i64, project: Option<i64>) -> Reader {
    let id = roles::role(
        pool,
        name,
        &[(folder, project.is_some())],
        project.as_slice(),
    )
    .await;
    let (_, cookie) = roles::holder(pool, &format!("{name}@example.test"), id).await;
    Reader { id, cookie }
}

pub(super) fn role(settings: &Value, id: i64) -> &Value {
    settings["roles"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["id"] == id)
        .unwrap()
}

impl Live {
    pub(super) async fn new() -> Self {
        let key = crate::auth::new_session_id().unwrap();
        let (dir, state) = state_with_key(&key).await.unwrap();
        let pool = &state.pool;
        let (_, admin) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::live_project(pool, 5000).await.id;
        sqlx::query("UPDATE projects SET db_name='projection_race' WHERE id=?")
            .bind(project)
            .execute(pool)
            .await
            .unwrap();
        let folder = fixtures::folder(pool, "Reports", 0).await.id;
        let board = fixtures::dashboard(pool, folder, "Sales").await.id;
        fixtures::widget(pool, board, project, "Orders", 0).await;
        let sales = reader(pool, "sales", folder, Some(project)).await;
        let matching = reader(pool, "matching", folder, Some(project)).await;
        let folder = reader(pool, "folder", folder, None).await;
        Self {
            dir,
            state,
            admin,
            project,
            board,
            sales,
            matching,
            folder,
        }
    }

    pub(super) fn fields(&self, path: &str) -> String {
        format!("/api/v1/admin/projects/{}/fields{path}", self.project)
    }

    pub(super) fn project_uri(&self, path: &str) -> String {
        format!("/api/v1/projects/{}/{path}", self.project)
    }

    pub(super) async fn read(&self, cookie: &str, uri: &str, status: StatusCode) -> Value {
        let sent = call(&self.state, Method::GET, uri, cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, status, "{uri}");
        if status == StatusCode::FORBIDDEN {
            assert_eq!(sent.body, json!({"code":"forbidden"}));
        }
        sent.body
    }

    pub(super) async fn get(&self, path: &str) -> Value {
        self.read(&self.admin, &self.fields(path), StatusCode::OK)
            .await
    }

    pub(super) async fn write(
        &self,
        method: Method,
        path: &str,
        body: Value,
        status: StatusCode,
    ) -> Value {
        let sent = call(
            &self.state,
            method,
            &self.fields(path),
            &self.admin,
            Some(body),
        )
        .await
        .unwrap();
        assert_eq!(sent.status, status, "fields{path}");
        if status == StatusCode::CONFLICT {
            assert_eq!(sent.body, json!({"code":"conflict"}));
        }
        sent.body
    }

    pub(super) async fn review(&self) -> Value {
        let settings = self.get("").await;
        assert_eq!(settings["state"], "legacy");
        assert_eq!(role(&settings, self.folder.id)["mode"], "none");
        let roles: Vec<_> = settings["roles"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| {
                let id = r["id"].as_i64().unwrap();
                let columns = if id == self.sales.id {
                    json!(["city", "amount"])
                } else if id == self.matching.id {
                    json!(["id", "city", "amount", "cost"])
                } else {
                    return json!({"role_id":id,"mode":"none"});
                };
                assert_eq!(r["mode"], "all");
                json!({"role_id":id,"mode":"selected","builder_only":true,
                "tables":[{"name":"sales_orders","columns":columns}]})
            })
            .collect();
        let mut draft = json!({"revision":settings["revision"],"roles":roles});
        let preview = self
            .write(Method::POST, "/preview", draft.clone(), StatusCode::OK)
            .await;
        let items = preview["impact"]["items"].as_array().unwrap();
        assert_eq!(preview["impact"]["total"], items.len());
        assert!(items.iter().any(|i| i["kind"] == "dashboard"
            && i["id"] == self.board
            && i["role_id"] == self.folder.id
            && i["effect"] == "hide"));
        assert!(preview["next"].is_null());
        assert!(!preview["review"].as_str().unwrap().is_empty());
        assert_eq!(self.get("").await, settings);
        draft["review"] = preview["review"].clone();
        draft["confirm_losses"] = json!(true);
        draft
    }

    pub(super) async fn commit(&self, confirm: Value) -> i64 {
        let old = confirm["revision"].as_i64().unwrap();
        let saved = self.write(Method::PUT, "", confirm, StatusCode::OK).await;
        let revision = saved["revision"].as_i64().unwrap();
        assert!(revision > old);
        let proof: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM field_origins WHERE project_id=? AND length(tag)=28)",
        )
        .bind(self.project)
        .fetch_one(&self.state.pool)
        .await
        .unwrap();
        assert!(proof);
        let settings = self.get("").await;
        assert_eq!(settings["state"], "protected");
        assert_eq!(settings["revision"], revision);
        for reader in [&self.sales, &self.matching] {
            let grant = role(&settings, reader.id);
            assert_eq!(grant["mode"], "selected");
            assert_eq!(grant["builder_only"], true);
            assert!(!grant.to_string().contains("sales_orders"));
        }
        revision
    }

    pub(super) async fn remove_amount(&self, revision: i64) -> i64 {
        let input = json!({"role_id":self.sales.id,"revision":revision,
            "remove":[{"name":"sales_orders","columns":["amount"]}]});
        let result = self
            .write(Method::POST, "/revoke", input.clone(), StatusCode::OK)
            .await;
        let next = result["revision"].as_i64().unwrap();
        assert!(next > revision);
        self.write(Method::POST, "/revoke", input, StatusCode::CONFLICT)
            .await;
        next
    }

    pub(super) async fn assert_city(&self, revision: i64) {
        let settings = self.get(&format!("?role_id={}", self.sales.id)).await;
        assert_eq!(settings["revision"], revision);
        assert_eq!(
            role(&settings, self.sales.id)["tables"],
            json!([{"name":"sales_orders","columns":["city"]}])
        );
        assert!(
            !role(&settings, self.matching.id)
                .to_string()
                .contains("sales_orders")
        );
    }
}
