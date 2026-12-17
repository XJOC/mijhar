use super::*;
use crate::test_support::signed_in;
use bi_store::models::Role;
use sqlx::{Connection, Executor, MySqlConnection};

const ROLES: &str = "/api/v1/admin/roles";

fn decision(draft: &mut Value, id: i64) -> &mut Value {
    draft["roles"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|r| r["role_id"] == id)
        .unwrap()
}

async fn editor(live: &Live) -> Value {
    let roles = live.read(&live.admin, ROLES, StatusCode::OK).await;
    roles
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["id"] == live.sales.id)
        .unwrap()
        .clone()
}

#[tokio::test]
async fn competing_admins_commit_only_one_selection_and_neither_can_replay() {
    let live = Live::new().await;
    let (_, other) = signed_in(&live.state.pool, "second@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    assert!(other != live.admin);
    let old = editor(&live).await;
    let first = live.review().await;
    let mut second = json!({"revision":first["revision"],"roles":first["roles"]});
    decision(&mut second, live.sales.id)["tables"][0]["columns"] = json!(["city"]);
    let preview = call(
        &live.state,
        Method::POST,
        &live.fields("/preview"),
        &other,
        Some(second.clone()),
    )
    .await
    .unwrap();
    assert_eq!(preview.status, StatusCode::OK);
    assert!(preview.body["review"].is_string());
    second["review"] = preview.body["review"].clone();
    second["confirm_losses"] = json!(true);

    let path = live.fields("");
    let put = |cookie, body| call(&live.state, Method::PUT, &path, cookie, Some(body));
    let (a, b) = tokio::join!(put(&live.admin, first.clone()), put(&other, second.clone()));
    let (a, b) = (a.unwrap(), b.unwrap());
    let (winner, loser, columns) = match (a.status, b.status) {
        (StatusCode::OK, StatusCode::CONFLICT) => (a, b, json!(["city", "amount"])),
        (StatusCode::CONFLICT, StatusCode::OK) => (b, a, json!(["city"])),
        pair => panic!("unexpected confirmation statuses {pair:?}"),
    };
    assert_eq!(loser.body, json!({"code":"conflict"}));
    let detail = format!("?role_id={}", live.sales.id);
    let saved = live.get(&detail).await;
    assert_eq!(saved["state"], "protected");
    assert_eq!(saved["revision"], winner.body["revision"]);
    assert!(saved["revision"].as_i64().unwrap() > first["revision"].as_i64().unwrap());
    let grant = role(&saved, live.sales.id);
    assert_eq!(grant["mode"], "selected");
    assert_eq!(grant["builder_only"], true);
    assert_eq!(
        grant["tables"],
        json!([{"name":"sales_orders","columns":columns}])
    );
    for (cookie, body) in [(&live.admin, first), (&other, second)] {
        let replay = put(cookie, body).await.unwrap();
        assert_eq!(replay.status, StatusCode::CONFLICT);
        assert_eq!(replay.body, json!({"code":"conflict"}));
        assert_eq!(live.get(&detail).await, saved);
    }
    check_editor(&live, old, &detail, &saved).await;
}

async fn check_editor(live: &Live, old: Value, detail: &str, saved: &Value) {
    let current = editor(live).await;
    assert_eq!(
        current["databases"],
        json!([{"project_id":live.project,
        "builder_only":true,"field_scope":"selected"}])
    );
    assert!(!old["folders"].as_array().unwrap().is_empty());
    let uri = format!("{ROLES}/{}", live.sales.id);
    let mut edit = json!({"name":"Renamed sales","folders":[],"databases":old["databases"]});
    let stale = call(
        &live.state,
        Method::PUT,
        &uri,
        &live.admin,
        Some(edit.clone()),
    )
    .await
    .unwrap();
    assert_eq!(stale.status, StatusCode::CONFLICT);
    assert_eq!(editor(live).await, current);
    assert_eq!(&live.get(detail).await, saved);

    edit["databases"] = current["databases"].clone();
    let updated = call(
        &live.state,
        Method::PUT,
        &uri,
        &live.admin,
        Some(edit.clone()),
    )
    .await
    .unwrap();
    assert_eq!(updated.status, StatusCode::OK);
    let after = editor(live).await;
    for key in ["name", "folders", "databases"] {
        assert_eq!(after[key], edit[key]);
    }
    let fields = live.get(detail).await;
    let mut expected = role(saved, live.sales.id).clone();
    expected["name"] = edit["name"].clone();
    assert_eq!(role(&fields, live.sales.id), &expected);
}

#[tokio::test]
async fn neither_sqlite_nor_postgres_can_start_or_confirm_activation() {
    let live = Live::new().await;
    for kind in ["sqlite", "postgres"] {
        sqlx::query("UPDATE projects SET kind=? WHERE id=?")
            .bind(kind)
            .bind(live.project)
            .execute(&live.state.pool)
            .await
            .unwrap();
        let before = live.get("").await;
        assert_eq!(before["state"], "legacy");
        let roles: Vec<_> = before["roles"]
            .as_array()
            .unwrap()
            .iter()
            .map(|r| json!({"role_id":r["id"],"mode":"none"}))
            .collect();
        let draft = json!({"revision":before["revision"],"roles":roles});
        let mut confirm = draft.clone();
        confirm["review"] = json!("unused");
        confirm["confirm_losses"] = json!(true);
        for (method, suffix, body) in [
            (Method::GET, "/catalog", None),
            (Method::POST, "/preview", Some(draft)),
            (Method::PUT, "", Some(confirm)),
        ] {
            let sent = call(&live.state, method, &live.fields(suffix), &live.admin, body)
                .await
                .unwrap();
            assert_eq!(
                sent.status,
                StatusCode::UNPROCESSABLE_ENTITY,
                "{kind}{suffix}"
            );
            assert_eq!(sent.body, json!({"code":"source_kind_unsupported"}));
            assert_eq!(live.get("").await, before);
        }
    }
}

// Keep the catalog fingerprint stable for parallel reviews. Neither the invisible
// input nor the generated output contributes a selectable column.
async fn excluded_objects() -> MySqlConnection {
    let url = bi_engine::source::resolve_env_url("MIJHAR_TEST_DDL_URL").unwrap();
    let mut db = MySqlConnection::connect(&url)
        .await
        .map_err(|_| ())
        .unwrap();
    let schema: String = sqlx::query_scalar("SELECT DATABASE()")
        .fetch_one(&mut db)
        .await
        .unwrap();
    assert_eq!(schema, "projection_race");
    db.execute(
        "CREATE TABLE atomic_generated (base_value INT INVISIBLE,
        computed INT GENERATED ALWAYS AS (base_value + 1) VIRTUAL) ENGINE=InnoDB",
    )
    .await
    .unwrap();
    db.execute("CREATE VIEW atomic_view AS SELECT city FROM sales_orders")
        .await
        .unwrap();
    db
}

#[tokio::test]
async fn preview_rejects_sql_and_invalid_selections_without_changing_legacy_grants() {
    let live = Live::new().await;
    let before = live.get("").await;
    let valid = live.review().await;
    let draft = json!({"revision":valid["revision"],"roles":valid["roles"]});
    let mut db = excluded_objects().await;
    let mut sql = draft.clone();
    decision(&mut sql, live.sales.id)["builder_only"] = json!(false);
    reject(&live, sql, "selected with SQL").await;
    assert_eq!(live.get("").await, before);
    let mut duplicate = draft.clone();
    duplicate["roles"][1] = draft["roles"][0].clone();
    reject(&live, duplicate, "duplicate role").await;
    let mut unknown = draft.clone();
    decision(&mut unknown, live.sales.id)["role_id"] = json!(i64::MAX);
    reject(&live, unknown, "unknown role").await;
    let table = json!({"name":"sales_orders","columns":["city"]});
    let excessive: Vec<_> = (0..65)
        .map(|i| json!({"name":format!("table_{i}"),"columns":["city"]}))
        .collect();
    for (case, tables) in [
        ("empty tables", json!([])),
        (
            "empty columns",
            json!([{"name":"sales_orders","columns":[]}]),
        ),
        ("duplicate tables", json!([table, table])),
        (
            "duplicate columns",
            json!([{"name":"sales_orders","columns":["city","city"]}]),
        ),
        (
            "unknown table",
            json!([table,{"name":"missing","columns":["city"]}]),
        ),
        (
            "unknown column",
            json!([{"name":"sales_orders","columns":["city","missing"]}]),
        ),
        ("too many tables", Value::Array(excessive)),
        (
            "generated",
            json!([{"name":"atomic_generated","columns":["computed"]}]),
        ),
        ("view", json!([{"name":"atomic_view","columns":["city"]}])),
    ] {
        let mut invalid = draft.clone();
        decision(&mut invalid, live.sales.id)["tables"] = tables;
        reject(&live, invalid, case).await;
        assert_eq!(live.get("").await, before, "{case}");
    }
    db.execute("DROP VIEW atomic_view").await.unwrap();
    db.execute("DROP TABLE atomic_generated").await.unwrap();
    live.commit(valid).await;
}

async fn reject(live: &Live, draft: Value, case: &str) {
    let sent = call(
        &live.state,
        Method::POST,
        &live.fields("/preview"),
        &live.admin,
        Some(draft),
    )
    .await
    .unwrap();
    assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{case}");
    assert_eq!(sent.body, json!({"code":"invalid_input"}), "{case}");
}
