use super::*;

async fn add_filter(pool: &SqlitePool, id: i64) -> i64 {
    let source = fixtures::project(pool, "Lookup", true).await.id;
    let filters = json!([{"name":"city","label":"City","kind":"text","multiple":false,
        "allowed_values":[],"values_query":{"project_id":source,"sql":"SELECT 3"}}]);
    sqlx::query("UPDATE dashboards_all SET filters_json = ? WHERE id = ?")
        .bind(filters.to_string())
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 1)")
        .bind(source)
        .execute(pool)
        .await
        .unwrap();
    source
}

async fn suspend(pool: &SqlitePool, source: i64) {
    sqlx::query("UPDATE field_sources SET suspended = 1 WHERE project_id = ?")
        .bind(source)
        .execute(pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn suspending_a_second_filter_source_rolls_back_every_layout() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "a@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let first = create(pool, "First").await;
    let second = create(pool, "Private").await;
    let source = add_filter(pool, second).await;
    let mut other = remote("Private");
    other["id"] = json!(73);
    let file = json!({"dashboards":[remote("First"),other]});
    let url = format!("{PATH}/file");
    let preview = call(&state, Method::POST, &url, &admin, Some(file.clone()))
        .await
        .unwrap();
    let items = &preview.body["items"];
    assert_eq!(items[0]["plan"]["id"], first);
    assert_eq!(items[1]["plan"]["id"], second);
    let batch = json!({"boards":[items[0]["plan"],items[1]["plan"]]});
    let before = json!([
        read(pool, first).await.unwrap(),
        read(pool, second).await.unwrap()
    ]);
    suspend(pool, source).await;
    let result = call(&state, Method::PUT, PATH, &admin, Some(batch))
        .await
        .unwrap();
    assert_eq!(result.status, StatusCode::CONFLICT);
    assert_eq!(
        json!([
            read(pool, first).await.unwrap(),
            read(pool, second).await.unwrap()
        ]),
        before
    );
    for input in [file, json!({"dashboards":[remote("First")]})] {
        let result = call(&state, Method::POST, &url, &admin, Some(input))
            .await
            .unwrap();
        assert_eq!(result.body, json!({"items":[items[0]]}));
    }
    let single = json!({"boards":[items[0]["plan"]]});
    let result = call(&state, Method::PUT, PATH, &admin, Some(single))
        .await
        .unwrap();
    assert_eq!(result.status, StatusCode::NO_CONTENT);
    assert_eq!(read(pool, first).await.unwrap().cards[0].grid_col, Some(13));
}

#[tokio::test]
async fn hidden_names_never_compete_and_direct_previews_are_not_found() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "a@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let hidden = create(pool, "Private").await;
    let source = add_filter(pool, hidden).await;
    let mut board = remote("Private");
    board["dashcards"][1]["card"]["name"] = json!("Renamed");
    let file = json!({"dashboard_id":hidden,"dashboards":[board]});
    let url = format!("{PATH}/file");
    let preview = call(&state, Method::POST, &url, &admin, Some(file.clone()))
        .await
        .unwrap();
    let choices = &preview.body["items"][0]["manual"];
    assert!(choices["matches"][0].is_number());
    let manual = json!({"id":hidden,"sources":choices["sources"],
        "matches":choices["matches"],"fingerprint":choices["fingerprint"]});
    suspend(pool, source).await;
    for (path, body) in [(url.clone(), file), (format!("{PATH}/manual"), manual)] {
        let result = call(&state, Method::POST, &path, &admin, Some(body))
            .await
            .unwrap();
        assert_eq!(result.status, StatusCode::NOT_FOUND);
        assert!(!result.body.to_string().contains("Private"));
    }
    let visible = create(pool, "Visible").await;
    sqlx::query("UPDATE dashboards_all SET title = 'Private' WHERE id = ?")
        .bind(visible)
        .execute(pool)
        .await
        .unwrap();
    let file = json!({"dashboards":[remote("Private")]});
    let result = call(&state, Method::POST, &url, &admin, Some(file))
        .await
        .unwrap();
    let items = result.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["plan"]["id"], visible);
}

#[tokio::test]
async fn unknown_dependencies_block_even_a_previously_valid_plan() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "a@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let id = create(pool, "Private").await;
    add_filter(pool, id).await;
    let plan = review(pool, id, remote("Private")).await.plan.unwrap();
    sqlx::query("UPDATE dashboards_all SET filters_json = '[{}]' WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    let url = format!("{PATH}/file");
    let file = json!({"dashboards":[remote("Private")]});
    let preview = call(&state, Method::POST, &url, &admin, Some(file))
        .await
        .unwrap();
    assert_eq!(preview.body, json!({"items":[]}));
    let batch = json!({"boards":[plan]});
    let result = call(&state, Method::PUT, PATH, &admin, Some(batch))
        .await
        .unwrap();
    assert_eq!(result.status, StatusCode::CONFLICT);
    assert!(read(pool, id).await.unwrap().cards[0].grid_col.is_none());
}

#[tokio::test]
async fn hidden_boards_do_not_consume_the_local_preview_limit() {
    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (_, admin) = signed_in(pool, "a@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let hidden = create(pool, "Hidden").await;
    let visible = create(pool, "Visible").await;
    let source = add_filter(pool, hidden).await;
    suspend(pool, source).await;
    sqlx::query(
        "WITH RECURSIVE copies(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM copies WHERE n < ?)
         INSERT INTO dashboards_all(folder_id, title, filters_json)
         SELECT folder_id, 'Hidden ' || n, filters_json FROM dashboards_all CROSS JOIN copies WHERE id = ?",
    )
    .bind(BOARD_LIMIT as i64)
    .bind(hidden)
    .execute(pool)
    .await
    .unwrap();
    let url = format!("{PATH}/file");
    let file = json!({"dashboards":[remote("Visible")]});
    let preview = call(&state, Method::POST, &url, &admin, Some(file))
        .await
        .unwrap();
    let items = preview.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["plan"]["id"], visible);
}
