mod delayed;
mod invalid;

use super::{AppState, Method, StatusCode, api_request, fixtures, rows_uri};
use crate::test_support::roles::{holder, role};
use axum::http::header;
use axum::response::Response;
use bi_store::repos::recent_views;
use tower::ServiceExt;

const SALES: &str = r#"[{"name":"sales_orders","columns":[
    {"name":"city","column_type":"varchar(80)"},
    {"name":"amount","column_type":"int"}
]}]"#;
const PRIVATE: &str = r#"[
    {"name":"sales_orders","columns":[{"name":"phone","column_type":"varchar(60)"}]},
    {"name":"payroll","columns":[{"name":"secret","column_type":"varchar(80)"}]}
]"#;

async fn grant(state: &AppState, role: i64, project: i64, selection: &str) {
    sqlx::query("INSERT INTO role_projects (role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(role)
        .bind(project)
        .execute(&state.pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_field_scopes (role_id, project_id, mode, selection_json) VALUES (?, ?, 'selected', ?)")
        .bind(role).bind(project).bind(selection).execute(&state.pool).await.unwrap();
}

struct Reader {
    project: i64,
    role: i64,
    user: i64,
    cookie: String,
}

impl Reader {
    async fn new(state: &AppState) -> Self {
        let pool = &state.pool;
        let project = fixtures::project(pool, "offline-selection", true).await.id;
        let sales = role(pool, "Sales", &[], &[]).await;
        let other = role(pool, "Private", &[], &[]).await;
        let (user, cookie) = holder(pool, "sales@example.com", sales).await;
        sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
            .bind(project)
            .execute(pool)
            .await
            .unwrap();
        grant(state, sales, project, SALES).await;
        grant(state, other, project, PRIVATE).await;
        Self {
            project,
            role: sales,
            user: user.id,
            cookie,
        }
    }

    fn paths(&self, table: &str, query: &str) -> [String; 2] {
        let mut rows = rows_uri(self.project, table, "page=1&per_page=50");
        let mut csv = format!(
            "/api/v1/projects/{}/tables/{table}/export.csv",
            self.project
        );
        if !query.is_empty() {
            rows.push('&');
            rows.push_str(query);
            csv.push('?');
            csv.push_str(query);
        }
        [rows, csv]
    }

    async fn request(&self, state: &AppState, uri: &str) -> Response {
        let request = api_request(Method::GET, uri, Some(&self.cookie), None);
        crate::routes::router(state.clone())
            .oneshot(request)
            .await
            .unwrap()
    }

    async fn no_visits(&self, state: &AppState) {
        assert!(
            recent_views::list(&state.pool, self.user)
                .await
                .unwrap()
                .is_empty()
        );
    }
}

async fn check_error(response: Response, status: StatusCode, code: &str) {
    assert_eq!(response.status(), status);
    let headers = response.headers();
    assert_eq!(headers[header::CONTENT_TYPE], "application/json");
    assert!(!headers.contains_key(header::CONTENT_DISPOSITION));
    assert!(!headers.contains_key("x-has-next"));
    for value in headers.values() {
        for hidden in [
            "payroll",
            "phone",
            "missing_table",
            "missing_column",
            "needle",
        ] {
            assert!(!value.to_str().unwrap().contains(hidden));
        }
    }
    let bytes = axum::body::to_bytes(response.into_body(), 1024)
        .await
        .unwrap();
    assert_eq!(bytes.as_ref(), format!(r#"{{"code":"{code}"}}"#).as_bytes());
}

#[tokio::test]
async fn allowed_columns_reach_the_unconfigured_source() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let reader = Reader::new(&state).await;
    for uri in reader.paths(
        "sales_orders",
        "sort_by=amount&sort_dir=asc&search_col=city&search=&filter_col=city&filter_val=needle",
    ) {
        let response = reader.request(&state, &uri).await;
        check_error(
            response,
            StatusCode::SERVICE_UNAVAILABLE,
            "source_not_configured",
        )
        .await;
    }
    reader.no_visits(&state).await;
}
