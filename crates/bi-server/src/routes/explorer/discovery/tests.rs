use super::*;
use crate::test_support::{self, api_request, fixtures, roles};
use axum::extract::FromRequestParts;
use axum::http::{Method, StatusCode};
use bi_engine::explorer::{Column, Table};
use bi_store::repos::schema_labels::{self, ColumnLabel};
use serde_json::json;

fn table(name: &str, column: &str) -> Table {
    Table {
        name: name.into(),
        view: false,
        approx_rows: None,
        columns: vec![Column {
            name: column.into(),
            data_type: "int".into(),
            nullable: false,
            primary_key: false,
        }],
        relations: vec![],
    }
}

#[tokio::test]
async fn only_exact_labels_in_the_current_catalog_survive_serialization() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let id = fixtures::project(pool, "labels", true).await.id;
    for (name, label, columns) in [
        ("deleted", Some("old"), vec!["city"]),
        ("Orders", Some("old"), vec!["city"]),
        ("orders", None, vec!["City", "city", "gone"]),
        ("other", None, vec!["city"]),
        ("totals", Some("الإجمالي"), vec!["gone"]),
    ] {
        let columns = columns
            .into_iter()
            .map(|name| ColumnLabel {
                name: name.into(),
                label: if name == "city" {
                    "المدينة"
                } else {
                    "old"
                }
                .into(),
            })
            .collect::<Vec<_>>();
        schema_labels::replace_table(pool, id, name, label, &columns)
            .await
            .unwrap();
    }
    let catalog = Catalog {
        tables: vec![
            table("orders", "city"),
            table("other", "amount"),
            table("totals", "amount"),
        ],
    };
    let mut labels = schema_labels::list(pool, id).await.unwrap();
    retain_labels(&mut labels, &catalog);
    assert_eq!(
        serde_json::to_value(&labels).unwrap(),
        json!([
            {"name":"orders","label":null,"columns":[{"name":"city","label":"المدينة"}]},
            {"name":"totals","label":"الإجمالي","columns":[]}
        ])
    );
    schema_labels::replace_table(pool, id, "orders", None, &[])
        .await
        .unwrap();
    let mut fresh = schema_labels::list(pool, id).await.unwrap();
    retain_labels(&mut fresh, &catalog);
    assert_eq!(
        serde_json::to_value(fresh).unwrap(),
        json!([
            {"name":"totals","label":"الإجمالي","columns":[]}
        ])
    );
}

async fn reader(state: &AppState, kind: &str) -> (i64, String) {
    let pool = &state.pool;
    let id = fixtures::project(pool, "restricted", true).await.id;
    let role = roles::role(pool, "Readers", &[], &[]).await;
    let (_, cookie) = roles::holder(pool, "reader@example.com", role).await;
    sqlx::query("INSERT INTO field_sources (project_id,source_revision) VALUES (?,1)")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_projects (role_id,project_id,builder_only) VALUES (?,?,1)")
        .bind(role)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    let fields = json!([{"name":"orders","columns":[{"name":"amount","column_type":kind}]}]);
    sqlx::query("INSERT INTO role_field_scopes (role_id,project_id,mode,selection_json) VALUES (?,?,'selected',?)")
        .bind(role).bind(id).bind(fields.to_string()).execute(pool).await.unwrap();
    (id, cookie)
}

#[tokio::test]
async fn unknown_type_never_returns_stored_names() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (id, cookie) = reader(&state, "UNKNOWN").await;
    schema_labels::replace_table(&state.pool, id, "orders", Some("old"), &[])
        .await
        .unwrap();
    for suffix in ["schema", "labels"] {
        let uri = format!("/api/v1/projects/{id}/{suffix}");
        let sent = test_support::call(&state, Method::GET, &uri, &cookie, None)
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
}

#[tokio::test]
async fn stale_or_substituted_selection_is_denied_before_opening_the_source() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (id, cookie) = reader(&state, "int").await;
    let request = api_request(Method::GET, "/", Some(&cookie), None);
    let access = BrowserAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let (project, BrowseScope::Selected(selection)) =
        browse::load(&state.pool, &access.user, id).await.unwrap()
    else {
        panic!("missing selection")
    };
    let mut changed = project.clone();
    changed.db_name.push_str("_other");
    let mut wrong_id = selection.clone();
    wrong_id.project_id += 1;
    let mut stale = selection.clone();
    stale.source_revision += 1;
    let mut wider = selection.clone();
    wider.tables[0].columns[0].name = "private".into();
    for (candidate, fields) in [
        (&changed, &selection),
        (&project, &wrong_id),
        (&project, &stale),
        (&project, &wider),
    ] {
        assert!(matches!(
            selected_catalog(&state, &access, candidate, fields).await,
            Err(AppError::Forbidden)
        ));
    }
}

#[tokio::test]
async fn full_labels_stay_local_even_when_the_engine_is_busy() {
    use bi_engine::limits::QueryLimiter;
    use std::sync::Arc;
    use std::time::Duration;

    let (_dir, mut state) = test_support::state().await.unwrap();
    state.limiter = Arc::new(QueryLimiter::new(1));
    let (id, cookie) = reader(&state, "int").await;
    sqlx::query("UPDATE role_field_scopes SET mode='all', selection_json=NULL WHERE project_id=?")
        .bind(id)
        .execute(&state.pool)
        .await
        .unwrap();
    schema_labels::replace_table(&state.pool, id, "orders", Some("الطلبات"), &[])
        .await
        .unwrap();
    let _held = state.limiter.acquire().await.unwrap();
    let uri = format!("/api/v1/projects/{id}/labels");
    let sent = tokio::time::timeout(
        Duration::from_secs(5),
        test_support::call(&state, Method::GET, &uri, &cookie, None),
    )
    .await
    .unwrap()
    .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body,
        json!({"tables":[{"name":"orders","label":"الطلبات","columns":[]}]})
    );
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}
