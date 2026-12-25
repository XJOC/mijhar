use super::*;
use crate::test_support::{fixtures, roles};
use axum::http::header;

const LINK: &str = "/api/v1/admin/assistant/link";

pub(super) struct Links {
    independent: i64,
    kept: String,
    revoked: [String; 3],
    approval: Value,
    selection: Value,
}

impl Links {
    pub(super) async fn create(live: &Live) -> Self {
        let pool = &live.state.pool;
        let folder: i64 = sqlx::query_scalar("SELECT folder_id FROM dashboards_all WHERE id=?")
            .bind(live.board)
            .fetch_one(pool)
            .await
            .unwrap();
        let other = fixtures::project(pool, "separate", true).await.id;
        let independent = roles::role(pool, "Independent", &[(folder, true)], &[other]).await;
        let (_, cookie) = roles::holder(pool, "independent@example.test", independent).await;
        let (_, second) = roles::holder(pool, "second@example.test", live.sales.id).await;
        // A grant change on the first source fires the role trigger even for a policy on the second.
        sqlx::query("INSERT INTO role_projects(role_id,project_id) VALUES(?,?)")
            .bind(live.matching.id)
            .bind(other)
            .execute(pool)
            .await
            .unwrap();
        for (role, project) in [
            (live.sales.id, live.project),
            (live.matching.id, other),
            (independent, other),
        ] {
            let uri = format!("/api/v1/admin/assistant/policies/{role}");
            let policy = json!({"policy":{"project_id":project,"folder_id":folder,"table":"sales_orders",
                "fields":[{"label":"Sales","column":"amount","operation":"sum"},
                {"label":"City","column":"city","operation":"group"}]}});
            let sent = call(&live.state, Method::PUT, &uri, &live.admin, Some(policy))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::NO_CONTENT);
        }
        let (kept, _, _) = issue(live, &cookie).await;
        let (cross, _, _) = issue(live, &live.matching.cookie).await;
        let (sibling, _, _) = issue(live, &second).await;
        let (first, selection, catalog) = issue(live, &live.sales.cookie).await;
        let approval = review(live, &catalog).await;
        Self {
            independent,
            kept,
            revoked: [first, sibling, cross],
            approval,
            selection,
        }
    }

    pub(super) fn check_preview(&self, live: &Live, items: &[Value]) {
        impact(items, "policy", live.sales.id, "", "revoke", 1);
        impact(items, "review", live.sales.id, "", "revoke", 1);
        impact(items, "assistant", live.sales.id, "", "revoke", 2);
        impact(items, "assistant", live.matching.id, "", "revoke", 1);
        impact(items, "assistant", self.independent, "", "keep", 1);
        assert_eq!(items.iter().filter(|i| i["kind"] == "assistant").count(), 3);
    }

    pub(super) async fn check_storage(&self, live: &Live, applied: bool) {
        for (role, total) in [
            (live.sales.id, 2),
            (live.matching.id, 1),
            (self.independent, 1),
        ] {
            let actual: (i64, i64, i64, i64, bool) = sqlx::query_as(
                "SELECT count(*),count(s.assistant_hash),count(s.assistant_scope),
                 count(s.assistant_review),r.assistant_policy IS NOT NULL
                 FROM sessions s JOIN user_roles u ON u.user_id=s.user_id
                 JOIN roles r ON r.id=u.role_id WHERE r.id=? GROUP BY r.id",
            )
            .bind(role)
            .fetch_one(&live.state.pool)
            .await
            .unwrap();
            let active = if applied && role != self.independent {
                0
            } else {
                total
            };
            let reviews = i64::from(!applied && role == live.sales.id);
            assert_eq!(
                actual,
                (
                    total,
                    active,
                    active,
                    reviews,
                    !applied || role != live.sales.id
                )
            );
        }
    }

    pub(super) async fn check_access(&self, live: &Live) {
        for token in &self.revoked {
            catalog(live, token, StatusCode::UNAUTHORIZED).await;
        }
        catalog(live, &self.kept, StatusCode::OK).await;
        for (uri, body) in [
            (LINK, &self.selection),
            ("/api/v1/admin/assistant/publish", &self.approval),
        ] {
            let sent = call(
                &live.state,
                Method::POST,
                uri,
                &live.sales.cookie,
                Some(body.clone()),
            )
            .await
            .unwrap();
            assert_eq!(sent.status, StatusCode::FORBIDDEN);
        }
    }
}

async fn issue(live: &Live, cookie: &str) -> (String, Value, Value) {
    let options = live.read(cookie, LINK, StatusCode::OK).await;
    let selection = json!({"revision":options["revision"],"fields":[0]});
    let sent = call(
        &live.state,
        Method::POST,
        LINK,
        cookie,
        Some(selection.clone()),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    let token = sent.body["token"].as_str().unwrap().to_owned();
    let body = catalog(live, &token, StatusCode::OK).await;
    (token, selection, body)
}

async fn catalog(live: &Live, token: &str, status: StatusCode) -> Value {
    let mut req = api_request(Method::POST, "/api/v1/admin/assistant/catalog", None, None);
    req.headers_mut().insert(
        header::AUTHORIZATION,
        format!("Bearer {token}").parse().unwrap(),
    );
    let sent = send(&live.state, req).await.unwrap();
    assert_eq!(sent.status, status);
    if status == StatusCode::OK {
        assert_eq!(
            sent.body["fields"],
            json!([{"label":"Sales","operation":"sum"}])
        );
    }
    sent.body
}

async fn review(live: &Live, catalog: &Value) -> Value {
    let request = json!({"title":"Orders","draft":{"version":3,"link":catalog["link"],
            "questions":[{"metric":0,"chart_type":"kpi"}]}});
    let sent = call(
        &live.state,
        Method::POST,
        "/api/v1/admin/assistant/review",
        &live.sales.cookie,
        Some(request.clone()),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    json!({"request":request,"review_id":sent.body["review_id"]})
}
