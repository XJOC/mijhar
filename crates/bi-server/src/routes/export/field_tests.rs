use axum::extract::FromRequestParts;
use axum::http::{HeaderMap, header};
use futures_util::StreamExt;
use tower::ServiceExt;

use super::super::{file::Work, report};
use super::*;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::test_support::api_request;

#[tokio::test]
async fn protection_on_another_tab_blocks_the_board_tab_and_single_card() {
    let (_dir, state, exports) = state().await;
    let pool = &state.pool;
    let board = board(pool, 1).await;
    let other = fixtures::project(pool, "beta", true).await;
    let hidden = fixtures::widget(pool, board.dashboard, other.id, "Hidden", 1).await;
    let second = tabs::add(pool, board.dashboard, "Hidden tab", Some("First"))
        .await
        .unwrap();
    sqlx::query("UPDATE widgets SET tab_id = ? WHERE id = ?")
        .bind(second.id)
        .bind(hidden.id)
        .execute(pool)
        .await
        .unwrap();
    let first = widgets::get(pool, board.cards[0])
        .await
        .unwrap()
        .widget
        .tab_id
        .unwrap();
    assert_ne!(first, second.id);
    let (viewer, cookie) = signed_in(pool, "viewer@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(other.id)
        .execute(pool)
        .await
        .unwrap();

    for (uri, body) in [
        (dashboard_uri(board.dashboard), scope(None)),
        (dashboard_uri(board.dashboard), scope(Some(first))),
        (
            format!("/api/v1/widgets/{}/export.xlsx", board.cards[0]),
            json!({"filters": {}}),
        ),
    ] {
        let request = api_request(Method::POST, &uri, Some(&cookie), Some(body));
        let response = crate::routes::router(state.clone())
            .oneshot(request)
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::FORBIDDEN, "{uri}");
        assert!(!response.headers().contains_key(report::REPORT));
        assert!(!response.headers().contains_key(header::CONTENT_DISPOSITION));
    }
    assert!(fixtures::query_logs(pool).await.is_empty());
    assert_eq!(leftovers(&exports), 0);
}

async fn browser(state: &AppState) -> BrowserAccess {
    let cookie = admin(state).await;
    let (mut parts, _) = api_request(Method::POST, "/", Some(&cookie), None).into_parts();
    BrowserAccess::from_request_parts(&mut parts, state)
        .await
        .unwrap()
}

async fn revoke(state: &AppState) {
    sqlx::query("UPDATE field_state SET revision = revision + 1")
        .execute(&state.pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn a_late_workbook_is_discarded_before_headers_or_the_first_chunk() {
    for before_headers in [true, false] {
        let (_dir, state, exports) = state().await;
        let access = browser(&state).await;
        let permit = state.exports.try_take().unwrap();
        let slot = state.slots.take().await.unwrap();
        let mut work = Work::new(&state).unwrap();
        let sheet = work.book.sheet("Private").unwrap();
        work.book.add(sheet);
        let saved = work.save().await.unwrap();
        if before_headers {
            revoke(&state).await;
        }
        let result = saved
            .deliver(
                &state,
                access,
                slot,
                HeaderMap::new(),
                "attachment",
                Some(permit),
            )
            .await;
        if before_headers {
            assert!(matches!(result, Err(AppError::Forbidden)));
        } else {
            let response = result.unwrap();
            assert!(
                response.headers()[header::CACHE_CONTROL]
                    .to_str()
                    .unwrap()
                    .contains("no-store")
            );
            revoke(&state).await;
            let mut body = response.into_body().into_data_stream();
            assert!(matches!(body.next().await, Some(Err(_))));
        }
        assert_eq!(leftovers(&exports), 0);
        assert!(state.exports.try_take().is_ok());
    }
}

#[tokio::test]
async fn protected_workbook_opens_each_placement_only_for_admin_and_full_grant() {
    use super::super::open;
    use bi_store::repos::users;

    let (_dir, state, _exports) = state().await;
    let pool = &state.pool;
    let board = board(pool, 2).await;
    let project = widgets::get(pool, board.cards[0])
        .await
        .unwrap()
        .widget
        .project_id
        .unwrap();
    let (admin, _) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let (viewer, cookie) = signed_in(pool, "reader@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    let viewer = users::get(pool, viewer.id).await.unwrap();
    protect_for_selected(pool, viewer.role_id, project).await;
    let denied = post(
        &state,
        &cookie,
        &dashboard_uri(board.dashboard),
        scope(None),
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    assert!(fixtures::query_logs(pool).await.is_empty());

    sqlx::query("UPDATE role_field_scopes SET mode = 'all', selection_json = NULL WHERE role_id = ? AND project_id = ?")
        .bind(viewer.role_id).bind(project).execute(pool).await.unwrap();
    let other = fixtures::dashboard(pool, board.folder, "Other").await;
    let foreign = fixtures::widget(pool, other.id, project, "Other card", 0).await;
    for user in [&admin, &viewer] {
        let (_, access, scope) = open(&state, user, board.dashboard, None).await.unwrap();
        assert_eq!(scope.cards.len(), 2);
        for card in scope.cards {
            let target = access.target(&state, card.id).await.unwrap();
            assert_eq!(target.widget.id, card.id);
            assert_eq!(target.widget.dashboard_id, board.dashboard);
        }
        assert!(matches!(
            access.target(&state, foreign.id).await,
            Err(AppError::Forbidden)
        ));
    }
}

async fn protect_for_selected(pool: &SqlitePool, role_id: i64, project: i64) {
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_projects (role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(role_id)
        .bind(project)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(r#"INSERT INTO role_field_scopes VALUES (?, ?, 'selected', '[{"name":"orders","columns":["total"]}]')"#)
        .bind(role_id).bind(project).execute(pool).await.unwrap();
}

async fn set_sales_scope(pool: &SqlitePool, role: i64, project: i64, all: bool) {
    let city = r#"[{"name":"orders","columns":["city"]}]"#;
    let changed = sqlx::query(
        "UPDATE role_field_scopes SET mode = ?, selection_json = ? WHERE role_id = ? AND project_id = ?",
    )
    .bind(if all { "all" } else { "selected" })
    .bind((!all).then_some(city))
    .bind(role)
    .bind(project)
    .execute(pool)
    .await
    .unwrap();
    assert_eq!(changed.rows_affected(), 1);
}

fn write_summary(work: &mut Work) {
    use bi_engine::xlsx::Overview;
    use sha2::{Digest, Sha256};

    // Distinct generated values keep the zipped file larger than a single chunk.
    let facts = (0..2400_u32)
        .map(|i| {
            (
                i.to_string(),
                format!("{:x}", Sha256::digest(i.to_le_bytes())),
            )
        })
        .collect();
    work.book
        .write_overview(&Overview {
            title: "Sales".into(),
            facts,
            head: ["City", "Amount", "Rows", "Note"].map(str::to_owned),
            rows: vec![],
            footnote: "Generated".into(),
        })
        .unwrap();
}

#[tokio::test]
async fn losing_amount_between_sheets_invalidates_the_file_even_after_restoration() {
    check_workbook_revocation(false).await;
}

#[tokio::test]
async fn restoring_amount_after_the_first_chunk_does_not_release_the_next_chunk() {
    check_workbook_revocation(true).await;
}

async fn check_workbook_revocation(streaming: bool) {
    use super::super::open;

    let (_dir, state, exports) = state().await;
    let pool = &state.pool;
    let (board, project, viewer, access) = sales_workbook(&state).await;
    let (_, _, scope) = open(&state, &access.user, board.dashboard, None)
        .await
        .unwrap();
    assert_eq!(scope.cards.len(), 2);
    let permit = state.exports.try_take().unwrap();
    let slot = state.slots.take().await.unwrap();
    let mut work = Work::new(&state).unwrap();
    work.book.start_overview("Summary").unwrap();
    let first = work.book.sheet("Amount").unwrap();
    work.book.add(first);
    assert_eq!(leftovers(&exports), 1);

    let restrict_and_restore = async || {
        set_sales_scope(pool, viewer.role_id, project, false).await;
        assert!(matches!(
            open(&state, &viewer, board.dashboard, None).await,
            Err(AppError::Forbidden)
        ));
        set_sales_scope(pool, viewer.role_id, project, true).await;
        open(&state, &viewer, board.dashboard, None).await.unwrap();
    };
    if !streaming {
        restrict_and_restore().await;
    }
    let second = work.book.sheet("City").unwrap();
    work.book.add(second);
    write_summary(&mut work);
    let saved = work.save().await.unwrap();
    let result = saved
        .deliver(
            &state,
            access,
            slot,
            HeaderMap::new(),
            "attachment",
            Some(permit),
        )
        .await;
    if streaming {
        assert_stream_stops(result.unwrap(), restrict_and_restore()).await;
    } else {
        assert!(matches!(result, Err(AppError::Forbidden)));
    }
    assert_eq!(leftovers(&exports), 0);
    assert!(state.exports.try_take().is_ok());
}

async fn assert_stream_stops(
    response: axum::response::Response,
    restrict_and_restore: impl Future<Output = ()>,
) {
    let length: usize = response.headers()[header::CONTENT_LENGTH]
        .to_str()
        .unwrap()
        .parse()
        .unwrap();
    let mut body = response.into_body().into_data_stream();
    let first = body.next().await.unwrap().unwrap();
    assert!(first.starts_with(b"PK") && first.len() < length);
    restrict_and_restore.await;
    assert!(matches!(body.next().await, Some(Err(_))));
    drop(body);
}

async fn sales_workbook(state: &AppState) -> (Board, i64, bi_store::models::User, BrowserAccess) {
    let pool = &state.pool;
    let board = board(pool, 2).await;
    let project = widgets::get(pool, board.cards[0])
        .await
        .unwrap()
        .widget
        .project_id
        .unwrap();
    let (viewer, cookie) = signed_in(pool, "sales@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    fixtures::grant_folder(pool, viewer.id, board.folder).await;
    let viewer = bi_store::repos::users::get(pool, viewer.id).await.unwrap();
    protect_for_selected(pool, viewer.role_id, project).await;
    set_sales_scope(pool, viewer.role_id, project, true).await;
    let (mut parts, _) = api_request(Method::POST, "/", Some(&cookie), None).into_parts();
    let access = BrowserAccess::from_request_parts(&mut parts, state)
        .await
        .unwrap();
    (board, project, viewer, access)
}
