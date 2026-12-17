use super::questions::{QUESTIONS, question_body};
use super::*;
use axum::http::StatusCode;

pub(super) async fn protect(w: &World, id: i64) {
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(id)
        .execute(&w.state.pool)
        .await
        .unwrap();
}

async fn denied(w: &World, cookie: &str, id: i64) {
    let mut structured = question_body(w.sales_folder, id, "");
    structured["builder"] = question();
    for (uri, body) in [
        (QUESTIONS, structured),
        (QUESTIONS, question_body(w.sales_folder, id, "SELECT 1")),
        (WIDGETS, new_card(w.on_sales, id, question())),
    ] {
        let sent = w.send(cookie, Method::POST, uri, Some(body)).await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{uri} {id} {sent:?}");
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
}

#[tokio::test]
async fn folder_build_with_selected_or_no_grant_cannot_author() {
    let w = world().await;
    protect(&w, w.sales).await;
    protect(&w, w.hr).await;
    set_level(&w, true).await;
    sqlx::query(
        r#"INSERT INTO role_field_scopes VALUES
        (?, ?, 'selected', '[{"name":"orders","columns":["total"]}]')"#,
    )
    .bind(w.builder_role)
    .bind(w.sales)
    .execute(&w.state.pool)
    .await
    .unwrap();
    let (user, _) = roles::holder(&w.state.pool, "second@example.test", w.builder_role).await;
    let mut conn = w.state.pool.acquire().await.unwrap();
    let builder = crate::routes::build::BuildUser::load(&mut conn, user)
        .await
        .unwrap();
    drop(conn);
    for id in [w.sales, w.hr, 999999] {
        assert!(!builder.uses(id));
        assert!(!builder.writes_sql(id));
        denied(&w, &w.builder, id).await;
    }
}

#[tokio::test]
async fn all_respects_sql_level_and_suspension_even_for_admin() {
    let w = world().await;
    protect(&w, w.sales).await;
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'all', NULL)")
        .bind(w.builder_role)
        .bind(w.sales)
        .execute(&w.state.pool)
        .await
        .unwrap();
    for limited in [true, false] {
        set_level(&w, limited).await;
        let mut body = question_body(w.sales_folder, w.sales, "");
        body["builder"] = question();
        let sent = w.builds(Method::POST, QUESTIONS, Some(body)).await;
        assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
        let sql = question_body(w.sales_folder, w.sales, "SELECT 1");
        let sent = w.builds(Method::POST, QUESTIONS, Some(sql)).await;
        if limited {
            assert_eq!(sent.status, StatusCode::FORBIDDEN);
            assert_eq!(sent.body["code"], "sql_not_allowed");
        } else {
            assert_eq!(sent.status, StatusCode::CREATED, "{sent:?}");
        }
    }
    sqlx::query("UPDATE field_sources SET suspended = 1 WHERE project_id = ?")
        .bind(w.sales)
        .execute(&w.state.pool)
        .await
        .unwrap();
    denied(&w, &w.builder, w.sales).await;
    for body in [
        preview_body(question()),
        super::sql::sql_preview("SELECT 1"),
    ] {
        let sent = w
            .send(&w.admin, Method::POST, &preview_uri(w.sales), Some(body))
            .await;
        assert_eq!(sent.status, StatusCode::FORBIDDEN, "{sent:?}");
        assert_eq!(sent.body, json!({"code":"forbidden"}));
    }
}

async fn set_level(w: &World, limited: bool) {
    sqlx::query("UPDATE role_projects SET builder_only = ? WHERE role_id = ? AND project_id = ?")
        .bind(limited)
        .bind(w.builder_role)
        .bind(w.sales)
        .execute(&w.state.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn a_second_source_blocks_direct_edits_even_on_the_allowed_card() {
    let w = world().await;
    let card = w.plain_card(w.on_sales, w.sales).await.id;
    w.queried_filter(w.on_sales).await;
    protect(&w, w.hr).await;
    let before = w.written(w.on_sales).await;
    let board = board_uri(w.on_sales);
    for (method, uri, body) in [
        (
            Method::PUT,
            board.clone(),
            Some(board_body(w.sales_folder, json!([]))),
        ),
        (
            Method::PUT,
            board.clone(),
            Some(board_body(w.shops, json!([]))),
        ),
        (
            Method::POST,
            format!("{board}/tabs"),
            Some(json!({"name":"More"})),
        ),
        (Method::DELETE, widget_uri(card), None),
        (Method::DELETE, board, None),
    ] {
        questions::assert_refused_as(&w, &w.builder, (method, uri), body, "forbidden").await;
    }
    assert_eq!(w.written(w.on_sales).await, before);
    let saved = dashboards::get(&w.state.pool, w.on_sales).await.unwrap();
    assert_eq!(saved.folder_id, w.sales_folder);
    assert_eq!(saved.title, "Board");
    let other = board_body(w.shops, json!([]));
    let sent = w
        .builds(Method::PUT, &board_uri(w.on_shops), Some(other))
        .await;
    assert_eq!(sent.status, StatusCode::OK);
}

#[tokio::test]
async fn a_proposed_filter_cannot_add_an_ungranted_protected_source() {
    let w = world().await;
    w.plain_card(w.on_sales, w.sales).await;
    protect(&w, w.hr).await;
    let mut city = filter("city");
    city["values_query"] = json!({"project_id":w.hr,"sql":"SELECT 1"});
    let body = board_body(w.sales_folder, json!([city]));
    for call in [
        (Method::POST, BOARDS.to_owned()),
        (Method::PUT, board_uri(w.on_sales)),
    ] {
        questions::assert_refused_as(&w, &w.builder, call, Some(body.clone()), "forbidden").await;
    }
    assert!(
        dashboards::get(&w.state.pool, w.on_sales)
            .await
            .unwrap()
            .filters
            .is_empty()
    );
}

#[tokio::test]
async fn all_fields_does_not_unlock_a_scheduled_dashboard() {
    let w = world().await;
    w.plain_card(w.on_sales, w.sales).await;
    crate::test_support::locks::schedule_on(&w.state.pool, w.on_sales, w.admin_id).await;
    protect(&w, w.sales).await;
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'all', NULL)")
        .bind(w.builder_role)
        .bind(w.sales)
        .execute(&w.state.pool)
        .await
        .unwrap();
    let uri = board_uri(w.on_sales);
    let rename = board_body(w.sales_folder, json!([]));
    let sent = w.builds(Method::PUT, &uri, Some(rename)).await;
    assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
    let moved = board_body(w.shops, json!([]));
    questions::assert_refused_as(
        &w,
        &w.builder,
        (Method::PUT, uri),
        Some(moved),
        "edit_locked",
    )
    .await;
}

#[tokio::test]
async fn builder_reads_grants_tree_and_revision_from_the_callers_snapshot() {
    use crate::routes::build::BuildUser;
    let w = world().await;
    let pool = &w.state.pool;
    let (user, _) = roles::holder(pool, "snapshot@example.test", w.builder_role).await;
    let mut reader = pool.begin().await.unwrap();
    let before: i64 = sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
        .fetch_one(&mut *reader)
        .await
        .unwrap();

    // A second WAL connection changes both effective grants and inheritance.
    let mut writer = pool.begin().await.unwrap();
    sqlx::query("UPDATE folders SET parent_id = ? WHERE id = ?")
        .bind(w.people)
        .bind(w.shops)
        .execute(&mut *writer)
        .await
        .unwrap();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(w.sales)
        .execute(&mut *writer)
        .await
        .unwrap();
    writer.commit().await.unwrap();

    let old = BuildUser::load(&mut reader, user.clone()).await.unwrap();
    assert_eq!(old.revision(), before);
    assert!(old.uses(w.sales));
    assert!(old.require_folder(w.shops).is_ok());
    reader.rollback().await.unwrap();

    let mut conn = pool.acquire().await.unwrap();
    let fresh = BuildUser::load(&mut conn, user).await.unwrap();
    assert!(fresh.revision() > before);
    assert!(!fresh.uses(w.sales));
    assert!(fresh.require_folder(w.shops).is_err());
}

#[tokio::test]
async fn builder_rejects_stale_admin_reassigned_builder_and_disabled_account() {
    use crate::error::AppError;
    use crate::routes::build::BuildUser;
    use bi_store::repos::users;

    let w = world().await;
    let pool = &w.state.pool;
    let (admin, _) = signed_in(pool, "former@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let other = roles::role(pool, "Other builders", &[(w.people, true)], &[]).await;
    let builder = users::update(pool, admin.id, w.builder_role, true)
        .await
        .unwrap();
    let mut conn = pool.acquire().await.unwrap();
    assert!(matches!(
        BuildUser::load(&mut conn, admin).await,
        Err(AppError::Forbidden)
    ));
    let current = users::update(pool, builder.id, other, true).await.unwrap();
    assert!(matches!(
        BuildUser::load(&mut conn, builder).await,
        Err(AppError::Forbidden)
    ));
    let fresh = BuildUser::load(&mut conn, current.clone()).await.unwrap();
    assert!(fresh.require_folder(w.people).is_ok());
    users::update(pool, current.id, other, false).await.unwrap();
    assert!(matches!(
        BuildUser::load(&mut conn, current).await,
        Err(AppError::Forbidden)
    ));
}

mod expressions;
mod queries;

async fn select_amount(w: &World) {
    set_level(w, true).await;
    protect(w, w.sales).await;
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'selected', ?)")
        .bind(w.builder_role)
        .bind(w.sales)
        .bind(
            json!([{"name":"sales_orders","columns":[{"name":"amount","column_type":"int"}]}])
                .to_string(),
        )
        .execute(&w.state.pool)
        .await
        .unwrap();
}

async fn allow_all(w: &World) {
    let changed = sqlx::query(
        "UPDATE role_field_scopes SET mode='all', selection_json=NULL WHERE role_id=? AND project_id=?",
    )
    .bind(w.builder_role)
    .bind(w.sales)
    .execute(&w.state.pool)
    .await
    .unwrap();
    assert_eq!(changed.rows_affected(), 1);
}

async fn content_counts(w: &World) -> (i64, i64) {
    sqlx::query_as("SELECT (SELECT count(*) FROM questions), (SELECT count(*) FROM widgets)")
        .fetch_one(&w.state.pool)
        .await
        .unwrap()
}
