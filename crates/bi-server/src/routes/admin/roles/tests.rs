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
