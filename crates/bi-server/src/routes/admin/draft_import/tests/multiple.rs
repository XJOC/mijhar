use super::{PREVIEW, World, fixtures, roles};
use axum::http::StatusCode;
use serde_json::{Value, json};

impl World {
    async fn two_sources(&self) -> Value {
        let project = fixtures::project(&self.state.pool, "returns", true).await;
        let mut body = self.draft();
        body.as_object_mut().unwrap().remove("engine");
        body["version"] = json!(2);
        let mut orders = body["questions"][0].take();
        orders["source"] = json!("Sales");
        orders["engine"] = json!("mysql");
        let mut returns = orders.clone();
        returns["ref"] = json!("returns");
        returns["source"] = json!("Returns");
        returns["project_id"] = json!(project.id);
        returns["title"] = json!("Refunds");
        returns["sql_query"] = json!("SELECT 1");
        returns["filters"] = json!([]);
        body["questions"] = json!([orders, returns]);
        let mut first = body["placements"][0].take();
        first["tab"] = json!("Overview");
        let mut second = first.clone();
        second["question_ref"] = json!("returns");
        second["tab"] = json!("تفاصيل");
        body["placements"] = json!([second, first]);
        body
    }
}

#[tokio::test]
async fn preview_and_retries_keep_question_order_and_bind_every_database_and_tab() {
    let w = World::new().await;
    let draft = w.two_sources().await;
    let review = w.post(&w.admin, PREVIEW, draft.clone()).await;
    assert_eq!(review.status, StatusCode::OK, "{review:?}");
    assert_eq!(review.body["sources"][1]["source"], "Returns");
    assert_eq!(w.counts().await, (0, 0, 0));
    let url = format!(
        "/api/v1/admin/drafts/import/{}",
        review.body["fingerprint"].as_str().unwrap()
    );
    let mut changed = draft.clone();
    changed["placements"][0]["tab"] = json!("Elsewhere");
    assert_eq!(
        w.post(&w.admin, &url, changed).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(w.counts().await, (0, 0, 0));
    let result = w.post(&w.admin, &url, draft.clone()).await;
    assert!(result.status.is_success(), "{result:?}");
    let retry = w.post(&w.admin, &url, draft.clone()).await;
    assert_eq!(retry.body, result.body);
    assert_eq!(w.counts().await, (2, 1, 2));
    let rows: Vec<(String, String, i64)> = sqlx::query_as(
        "SELECT t.name,q.title,q.project_id FROM dashboard_tabs t \
         JOIN widgets w ON w.tab_id=t.id JOIN questions q ON q.id=w.question_id \
         ORDER BY t.position",
    )
    .fetch_all(&w.state.pool)
    .await
    .unwrap();
    assert_eq!(
        rows,
        vec![
            ("Overview".into(), "Orders".into(), w.project),
            (
                "تفاصيل".into(),
                "Refunds".into(),
                draft["questions"][1]["project_id"].as_i64().unwrap()
            )
        ]
    );
}

#[tokio::test]
async fn a_second_database_needs_its_own_grant_on_both_requests() {
    let w = World::new().await;
    let draft = w.two_sources().await;
    let pool = &w.state.pool;
    let second = draft["questions"][1]["project_id"].as_i64().unwrap();
    let folder = [(w.folder, true)];
    let role = roles::role(pool, "Team", &folder, &[w.project, second]).await;
    let (user, writer) = roles::holder(pool, "author@example.org", role).await;
    let review = w.post(&writer, PREVIEW, draft.clone()).await;
    assert_eq!(review.status, StatusCode::OK, "{review:?}");
    let url = format!(
        "/api/v1/admin/drafts/import/{}",
        review.body["fingerprint"].as_str().unwrap()
    );
    let limited = roles::role(pool, "Sales only", &folder, &[w.project]).await;
    bi_store::repos::users::update(pool, user.id, limited, true)
        .await
        .unwrap();
    for path in [PREVIEW, &url] {
        assert_eq!(
            w.post(&writer, path, draft.clone()).await.status,
            StatusCode::FORBIDDEN
        );
    }
    assert_eq!(w.counts().await, (0, 0, 0));
}

#[tokio::test]
async fn a_draft_cannot_confuse_aliases_engines_or_tabs() {
    let w = World::new().await;
    let draft = w.two_sources().await;
    for (pointer, value) in [
        ("/version", json!(1)),
        ("/questions/0/source", json!("Returns")),
        ("/questions/1/source", json!(" ")),
        ("/questions/1/engine", json!("sqlite")),
        ("/questions/1/project_id", json!(w.project)),
        ("/questions/1/sql_query", json!("DELETE FROM orders")),
        ("/placements/0/tab", json!("Overview")),
        ("/placements/0/tab", json!("x".repeat(61))),
        ("/placements/0/tab", Value::Null),
        ("/placements/0/tab_id", json!(3)),
    ] {
        let mut invalid = draft.clone();
        *invalid.pointer_mut(pointer).unwrap() = value;
        let result = w.post(&w.admin, PREVIEW, invalid).await;
        assert_eq!(
            result.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{pointer}: {result:?}"
        );
    }
    let mut single = draft;
    for (index, place) in single["placements"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .enumerate()
    {
        place.as_object_mut().unwrap().remove("tab");
        place["position"] = json!(index);
    }
    assert_eq!(
        w.post(&w.admin, PREVIEW, single).await.status,
        StatusCode::OK
    );
    assert_eq!(w.counts().await, (0, 0, 0));
}

#[tokio::test]
async fn tabs_can_share_one_source_or_use_different_engines() {
    let w = World::new().await;
    let mut draft = w.two_sources().await;
    sqlx::query("UPDATE projects SET kind = 'sqlite' WHERE id = ?")
        .bind(draft["questions"][1]["project_id"].as_i64().unwrap())
        .execute(&w.state.pool)
        .await
        .unwrap();
    draft["questions"][1]["engine"] = json!("sqlite");
    let mixed = w.post(&w.admin, PREVIEW, draft.clone()).await;
    assert_eq!(mixed.status, StatusCode::OK, "{mixed:?}");
    assert_eq!(mixed.body["sources"].as_array().unwrap().len(), 2);

    draft["questions"][1]["source"] = json!("Sales");
    draft["questions"][1]["project_id"] = json!(w.project);
    let mismatch = w.post(&w.admin, PREVIEW, draft.clone()).await;
    assert_eq!(mismatch.status, StatusCode::UNPROCESSABLE_ENTITY);
    draft["questions"][1]["engine"] = json!("mysql");
    let single = w.post(&w.admin, PREVIEW, draft.clone()).await;
    assert_eq!(single.status, StatusCode::OK, "{single:?}");
    assert_eq!(single.body["sources"].as_array().unwrap().len(), 1);
    assert_ne!(mixed.body["fingerprint"], single.body["fingerprint"]);

    let mut extra = draft["questions"][1].clone();
    extra["ref"] = json!("third");
    draft["questions"].as_array_mut().unwrap().push(extra);
    let mut place = draft["placements"][1].clone();
    place["question_ref"] = json!("third");
    draft["placements"].as_array_mut().unwrap().push(place);
    let duplicate = w.post(&w.admin, PREVIEW, draft).await;
    assert_eq!(duplicate.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(w.counts().await, (0, 0, 0));
}

#[tokio::test]
async fn omitted_version_specific_fields_do_not_accept_explicit_nulls() {
    let w = World::new().await;
    for (pointer, field) in [
        ("/questions/0", "source"),
        ("/questions/0", "engine"),
        ("/placements/0", "tab"),
    ] {
        let mut draft = w.draft();
        draft.pointer_mut(pointer).unwrap()[field] = Value::Null;
        let reply = w.post(&w.admin, PREVIEW, draft).await;
        assert_eq!(reply.status, StatusCode::UNPROCESSABLE_ENTITY, "{field}");
    }
    let mut draft = w.two_sources().await;
    draft["engine"] = Value::Null;
    let reply = w.post(&w.admin, PREVIEW, draft.clone()).await;
    assert_eq!(reply.status, StatusCode::UNPROCESSABLE_ENTITY);
    draft.as_object_mut().unwrap().remove("engine");
    for (index, place) in draft["placements"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .enumerate()
    {
        place["tab"] = Value::Null;
        place["position"] = json!(index);
    }
    let reply = w.post(&w.admin, PREVIEW, draft).await;
    assert_eq!(reply.status, StatusCode::UNPROCESSABLE_ENTITY);
}
