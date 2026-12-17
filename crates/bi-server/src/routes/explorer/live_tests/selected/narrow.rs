use super::*;

#[tokio::test]
async fn removing_the_target_in_one_session_leaves_no_relation_or_filtered_jump() {
    let (_dir, state, admin, project) = admin_on_live_db(5000).await;
    let pool = &state.pool;
    let folder = fixtures::folder(pool, "Discovery", 0).await;
    let viewer = reader(pool, folder.id, project, "discovery", &["customer_id"]).await;
    let schema = schema_uri(project);
    assert_relation(&state, &admin, &schema).await;

    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    let integer = integer_type("mijhar_test", "orders", "customer_id").await;
    let filter = "filter_col=id&filter_val=1";
    let target = rows_uri(project, "customers", &format!("page=1&per_page=3&{filter}"));
    let quoted = rows_uri(
        project,
        "odd%60name",
        "page=1&per_page=3&sort_by=odd%60col&sort_dir=asc",
    );
    grant(pool, viewer.role, project, &integer, true).await;
    assert_schema(&state, &viewer.cookie, &schema, true).await;
    assert_rows(&state, &viewer.cookie, &target, "id", json!([[1]])).await;
    assert_rows(
        &state,
        &viewer.cookie,
        &quoted,
        "odd`col",
        json!([[1], [2]]),
    )
    .await;

    grant(pool, viewer.role, project, &integer, false).await;
    assert_schema(&state, &viewer.cookie, &schema, false).await;
    let source = rows_uri(
        project,
        "orders",
        "page=1&per_page=1&filter_col=customer_id&filter_val=1",
    );
    assert_rows(&state, &viewer.cookie, &source, "customer_id", json!([[1]])).await;
    for uri in [target, export_uri(project, "customers", filter), quoted] {
        let sent = get(&state, &viewer.cookie, &uri).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN);
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
    assert_discovery(&state, &viewer.cookie).await;
}

async fn assert_discovery(state: &AppState, cookie: &str) {
    let search = get(state, cookie, "/api/v1/search/index").await;
    assert_eq!(search.status, StatusCode::OK);
    assert_eq!(
        search.body["databases"][0]["tables"],
        json!([{"name":"orders","approx_rows":null}])
    );
    let recent = get(state, cookie, "/api/v1/me/recent").await;
    assert_eq!(recent.status, StatusCode::OK);
    assert_eq!(recent.body.as_array().unwrap().len(), 1);
    assert_eq!(recent.body[0]["table"], "orders");
}

async fn grant(pool: &sqlx::SqlitePool, role: i64, project: i64, integer: &str, both: bool) {
    let table = |name: &str, column: &str| SelectedTable {
        name: name.into(),
        columns: vec![SelectedColumn {
            name: column.into(),
            column_type: integer.into(),
        }],
    };
    let mut tables = vec![table("orders", "customer_id")];
    if both {
        tables.extend([table("customers", "id"), table("odd`name", "odd`col")]);
    }
    let result = sqlx::query(
        "INSERT INTO role_field_scopes(role_id,project_id,mode,selection_json)
         VALUES (?,?,'selected',?)
         ON CONFLICT(role_id,project_id) DO UPDATE SET selection_json=excluded.selection_json",
    )
    .bind(role)
    .bind(project)
    .bind(serde_json::to_string(&tables).unwrap())
    .execute(pool)
    .await
    .unwrap();
    assert_eq!(result.rows_affected(), 1);
}

async fn assert_schema(state: &AppState, cookie: &str, uri: &str, both: bool) {
    let sent = get(state, cookie, uri).await;
    assert_eq!(sent.status, StatusCode::OK);
    let tables = sent.body["tables"].as_array().unwrap();
    let mut expected = vec![("orders", "customer_id", false)];
    if both {
        expected.extend([("customers", "id", true), ("odd`name", "odd`col", true)]);
    }
    assert_eq!(tables.len(), expected.len());
    for (name, column, primary) in expected {
        assert!(
            tables.contains(&json!({
                "name": name, "approx_rows": null, "relations": [],
                "columns": [{"name":column,"type":"int","primary_key":primary}]
            })),
            "{name}"
        );
    }
}

async fn assert_rows(state: &AppState, cookie: &str, uri: &str, column: &str, rows: Value) {
    let sent = get(state, cookie, uri).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body,
        json!({"columns":[column],"rows":rows,"truncated":false})
    );
}

async fn assert_relation(state: &AppState, admin: &str, schema: &str) {
    let full = get(state, admin, schema).await;
    assert_eq!(full.status, StatusCode::OK);
    let orders = full.body["tables"]
        .as_array()
        .unwrap()
        .iter()
        .find(|table| table["name"] == "orders")
        .unwrap();
    assert_eq!(
        orders["relations"],
        json!([
            {"column":"customer_id","ref_table":"customers","ref_column":"id"}
        ])
    );
}
