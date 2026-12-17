use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use serde_json::{Value, json};

use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, roles, signed_in};

const URI: &str = "/api/v1/admin/roles";

struct Seed {
    _dir: tempfile::TempDir,
    state: AppState,
    cookie: String,
    folder: i64,
    database: i64,
}

async fn seed() -> Seed {
    let (dir, state) = test_support::state().await.unwrap();
    let (_me, cookie) = signed_in(&state.pool, "a@x.com", Role::Admin, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(&state.pool, "Sales", 0).await.id;
    let database = fixtures::project(&state.pool, "sales", true).await.id;
    Seed {
        _dir: dir,
        state,
        cookie,
        folder,
        database,
    }
}

async fn send(seed: &Seed, method: Method, uri: &str, body: Option<Value>) -> Sent {
    call(&seed.state, method, uri, &seed.cookie, body)
        .await
        .unwrap()
}

fn body(name: &str, folder: i64, database: i64) -> Value {
    json!({
        "name": name,
        "folders": [{ "folder_id": folder, "can_build": true }],
        "databases": [{ "project_id": database }],
    })
}

/// A role every database holds, as the list shows it.
async fn built_in(seed: &Seed, name: &str, is_admin: bool, users: i64) -> Value {
    let id = fixtures::role_id(&seed.state.pool, name).await;
    json!({ "id": id, "name": name, "is_admin": is_admin, "users": users, "folders": [], "databases": [] })
}

#[tokio::test]
async fn the_admin_role_is_neither_changed_nor_deleted() {
    let seed = seed().await;
    let uri = format!(
        "{URI}/{}",
        fixtures::role_id(&seed.state.pool, "مدير").await
    );
    let before = send(&seed, Method::GET, URI, None).await.body;
    for (method, body) in [
        (Method::PUT, Some(body("Boss", seed.folder, seed.database))),
        (Method::PUT, Some(body("مدير", seed.folder, seed.database))),
        (Method::DELETE, None),
    ] {
        let sent = send(&seed, method.clone(), &uri, body).await;
        assert_eq!(sent.status, StatusCode::CONFLICT, "{method}");
        assert_eq!(sent.body, json!({ "code": "conflict" }), "{method}");
    }
    assert_eq!(send(&seed, Method::GET, URI, None).await.body, before);
}

#[tokio::test]
async fn a_role_is_written_listed_changed_and_deleted() {
    let seed = seed().await;
    let (folder, database) = (seed.folder, seed.database);
    let sent = send(
        &seed,
        Method::POST,
        URI,
        Some(body(" المبيعات ", folder, database)),
    )
    .await;
    assert_eq!(sent.status, StatusCode::CREATED);
    let id = sent.body["id"].as_i64().unwrap();
    let mut expected = body("المبيعات", folder, database);
    expected["id"] = json!(id);
    expected["is_admin"] = json!(false);
    expected["users"] = json!(0);
    assert_eq!(sent.body, expected);

    roles::holder(&seed.state.pool, "v@x.com", id).await;
    expected["users"] = json!(1);
    let list = send(&seed, Method::GET, URI, None).await;
    // The admin role first, then the rest by name.
    let admin = built_in(&seed, "مدير", true, 1).await;
    let viewer = built_in(&seed, "مشاهد", false, 0).await;
    assert_eq!(
        (list.status, list.body),
        (StatusCode::OK, json!([admin, expected, viewer]))
    );

    // A save replaces every grant.
    let uri = format!("{URI}/{id}");
    let emptied = json!({ "name": "Shops", "folders": [], "databases": [] });
    let sent = send(&seed, Method::PUT, &uri, Some(emptied)).await;
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(
        sent.body,
        json!({ "id": id, "name": "Shops", "is_admin": false, "users": 1, "folders": [], "databases": [] })
    );

    let sent = send(&seed, Method::DELETE, &uri, None).await;
    assert_eq!(sent.status, StatusCode::CONFLICT);
    assert_eq!(sent.body, json!({ "code": "role_in_use" }));
    let free = roles::role(&seed.state.pool, "Free", &[], &[]).await;
    let uri = format!("{URI}/{free}");
    let sent = send(&seed, Method::DELETE, &uri, None).await;
    assert_eq!(
        (sent.status, sent.body),
        (StatusCode::NO_CONTENT, Value::Null)
    );
    let again = send(&seed, Method::DELETE, &uri, None).await;
    assert_eq!(again.status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_role_that_breaks_a_rule_is_refused() {
    let seed = seed().await;
    let (folder, database) = (seed.folder, seed.database);
    roles::role(&seed.state.pool, "Sales", &[], &[]).await;
    let conflicts = ["sales", "مدير", "مشاهد", "Admin"];
    for name in conflicts {
        let sent = send(&seed, Method::POST, URI, Some(body(name, folder, database))).await;
        assert_eq!(sent.status, StatusCode::CONFLICT, "{name}");
        assert_eq!(sent.body, json!({ "code": "conflict" }), "{name}");
    }
    let mut twice = body("Twice", folder, database);
    twice["folders"] = json!([
        { "folder_id": folder, "can_build": true },
        { "folder_id": folder, "can_build": false },
    ]);
    let invalid = [
        body("  ", folder, database),
        body(&"x".repeat(61), folder, database),
        body("Missing folder", 999, database),
        body("Missing database", folder, 999),
        twice,
        json!({ "name": "No lists" }),
        json!({ "name": "Extra", "folders": [], "databases": [], "users": 0 }),
        json!({ "name": "Bad grant", "folders": [{ "folder_id": folder }], "databases": [] }),
        json!({ "name": "Extra key", "folders": [], "databases": [{ "project_id": database, "can_build": true }] }),
    ];
    for body in invalid {
        let sent = send(&seed, Method::POST, URI, Some(body.clone())).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(sent.body, json!({ "code": "invalid_input" }), "{body}");
    }
    let missing = send(
        &seed,
        Method::PUT,
        &format!("{URI}/999"),
        Some(body("X", folder, database)),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

const CHOICE: &str = r#"[ { "table":"orders", "columns":["city"] } ]"#;

async fn marked(seed: &Seed, scope: &str, builder: bool) -> i64 {
    let pool = &seed.state.pool;
    let id = roles::role(pool, "Before", &[], &[seed.database]).await;
    sqlx::query("UPDATE role_projects SET builder_only=? WHERE role_id=?")
        .bind(builder)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO field_sources VALUES (?,1,1)")
        .bind(seed.database)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_field_scopes VALUES (?,?,?,?)")
        .bind(id)
        .bind(seed.database)
        .bind(scope)
        .bind((scope == "selected").then_some(CHOICE))
        .execute(pool)
        .await
        .unwrap();
    id
}

#[tokio::test]
async fn suspended_grants_need_an_exact_explicit_echo() {
    for (scope, builder) in [("all", false), ("all", true), ("selected", true)] {
        let seed = seed().await;
        let id = marked(&seed, scope, builder).await;
        let uri = format!("{URI}/{id}");
        let db = seed.database;
        let grant = json!({"project_id":db,"builder_only":builder,"field_scope":scope});
        let before = send(&seed, Method::GET, URI, None).await.body;
        assert_eq!(before[1]["databases"], json!([grant]));
        let mut edit = body("After", seed.folder, db);
        let other = if scope == "all" { "selected" } else { "all" };
        let pool = &seed.state.pool;
        let snapshot = || {
            sqlx::query_as::<_, (i64, Option<String>)>(
                "SELECT revision,selection_json FROM field_state CROSS JOIN role_field_scopes",
            )
            .fetch_one(pool)
        };
        let initial = snapshot().await.unwrap();
        for databases in [
            json!([]),
            json!([{"project_id":db}]),
            json!([{"project_id":db,"builder_only":builder}]),
            json!([{"project_id":db,"field_scope":scope}]),
            json!([{"project_id":db,"builder_only":builder,"field_scope":other}]),
            json!([{"project_id":db,"builder_only":!builder,"field_scope":scope}]),
        ] {
            edit["databases"] = databases;
            let sent = send(&seed, Method::PUT, &uri, Some(edit.clone())).await;
            assert_eq!(sent.status, StatusCode::CONFLICT, "{edit}");
        }
        assert_eq!(send(&seed, Method::GET, URI, None).await.body, before);
        assert_eq!(snapshot().await.unwrap(), initial);
        let plain = fixtures::project(pool, "plain", true).await.id;
        edit["databases"] = json!([grant,{"project_id":plain}]);
        let saved = send(&seed, Method::PUT, &uri, Some(edit.clone())).await;
        assert_eq!(saved.status, StatusCode::OK);
        assert_eq!(saved.body["databases"], edit["databases"]);
        assert_eq!(saved.body["folders"], edit["folders"]);
        assert_eq!(snapshot().await.unwrap().1, initial.1);
    }
}

#[tokio::test]
async fn invented_revoked_and_malformed_scopes_are_rejected() {
    let seed = seed().await;
    let db = seed.database;
    let mut edit = body("New", seed.folder, db);
    let grant = json!({"project_id":db,"field_scope":"all","builder_only":false});
    for invalid in [
        json!([grant, grant]),
        json!([{"project_id":db,"field_scope":"some"}]),
        json!([{"project_id":db,"field_scope":{"all":null}}]),
        json!([{"project_id":db,"builder_only":null}]),
        json!([{"project_id":db,"field_scope":null}]),
    ] {
        edit["databases"] = invalid;
        assert_eq!(
            send(&seed, Method::POST, URI, Some(edit.clone()))
                .await
                .status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    edit["databases"] = json!([grant]);
    assert_eq!(
        send(&seed, Method::POST, URI, Some(edit.clone()))
            .await
            .status,
        StatusCode::CONFLICT
    );
    let id = marked(&seed, "all", false).await;
    assert_eq!(
        send(&seed, Method::POST, URI, Some(edit.clone()))
            .await
            .status,
        StatusCode::CONFLICT
    );
    sqlx::query("DELETE FROM role_projects WHERE role_id=?")
        .bind(id)
        .execute(&seed.state.pool)
        .await
        .unwrap();
    assert_eq!(
        send(&seed, Method::PUT, &format!("{URI}/{id}"), Some(edit))
            .await
            .status,
        StatusCode::CONFLICT
    );
}

#[tokio::test]
async fn a_later_revision_stops_pending_role_bodies() {
    use futures_util::StreamExt;
    use tower::ServiceExt;
    let seed = seed().await;
    let router = crate::routes::router(seed.state.clone());
    let mut pending = Vec::new();
    for (method, data, status) in [
        (
            Method::POST,
            Some(body("New", seed.folder, seed.database)),
            StatusCode::CREATED,
        ),
        (Method::GET, None, StatusCode::OK),
    ] {
        let req = test_support::api_request(method, URI, Some(&seed.cookie), data);
        let response = router.clone().oneshot(req).await.unwrap();
        assert_eq!(response.status(), status);
        assert_eq!(response.headers()["cache-control"], "private, no-store");
        pending.push(response);
    }
    roles::role(&seed.state.pool, "Later", &[], &[]).await;
    for response in pending {
        assert!(
            response
                .into_body()
                .into_data_stream()
                .next()
                .await
                .unwrap()
                .is_err()
        );
    }
}

#[tokio::test]
async fn admin_revoked_while_waiting_cannot_save() {
    use crate::auth::AdminAccess;
    use axum::extract::FromRequestParts;
    let seed = seed().await;
    let pool = &seed.state.pool;
    let req = test_support::api_request(Method::GET, URI, Some(&seed.cookie), None);
    let AdminAccess(access) = AdminAccess::from_request_parts(&mut req.into_parts().0, &seed.state)
        .await
        .unwrap();
    let stamp = access.admin_stamp().unwrap();
    let viewer = fixtures::role_id(pool, "مشاهد").await;
    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    sqlx::query("UPDATE user_roles SET role_id=? WHERE user_id=?")
        .bind(viewer)
        .bind(access.user.id)
        .execute(&mut *writer)
        .await
        .unwrap();
    let fields = serde_json::from_value(body("New", seed.folder, seed.database)).unwrap();
    let mut save = std::pin::pin!(bi_store::repos::roles::admin::save(
        pool, None, fields, &stamp
    ));
    tokio::select! {
        _=&mut save=>panic!("save bypassed writer"),
        _=tokio::time::sleep(std::time::Duration::from_millis(50))=>{}
    }
    writer.commit().await.unwrap();
    assert!(matches!(save.await, Err(bi_store::StoreError::Conflict)));
    assert_eq!(bi_store::repos::roles::list(pool).await.unwrap().len(), 2);
}
