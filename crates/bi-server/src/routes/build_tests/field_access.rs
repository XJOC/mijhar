use super::questions::{QUESTIONS, question_body};
use super::*;
use axum::http::StatusCode;

async fn protect(w: &World, id: i64) {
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
