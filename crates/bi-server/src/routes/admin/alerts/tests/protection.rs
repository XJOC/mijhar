use std::time::Duration;

use bi_store::repos::alerts;
use tokio::time::timeout;

use super::*;
use crate::mail::config::{MailConfig, Security};
use crate::query::slot::Slots;

const ROOT: &str = "/api/v1/admin/alerts";

async fn mixed() -> (tempfile::TempDir, AppState, String, Value, Value, i64) {
    let mail = MailConfig {
        host: "unused.invalid".into(),
        port: 0,
        security: Security::Plain,
        login: None,
        from: "reports@example.test".parse().unwrap(),
    };
    let (dir, mut state) = cards::state_with_mail(mail).await.unwrap();
    state.slots = Slots::new(1);
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let first = fixtures::project(pool, "first", true).await;
    let second = fixtures::project(pool, "second", true).await;
    let folder = fixtures::folder(pool, "F", 0).await;
    let board = fixtures::dashboard(pool, folder.id, "Mixed").await;
    let other = fixtures::dashboard(pool, folder.id, "Open").await;
    let card = cards::widget_of(pool, board.id, first.id, ChartType::Kpi).await;
    let open = cards::widget_of(pool, other.id, first.id, ChartType::Kpi).await;
    fixtures::sql_widget(pool, board.id, second.id, "SELECT 2").await;
    let draft = body(card.id, &[admin.id]);
    let made = create(&state, &cookie, draft.clone()).await;
    assert_eq!(made.status, StatusCode::CREATED);
    let id = made.body["id"].as_i64().unwrap();
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(second.id)
        .execute(pool)
        .await
        .unwrap();
    (dir, state, cookie, draft, body(open.id, &[admin.id]), id)
}

#[tokio::test]
async fn protected_sibling_stops_admin_before_validation_query_or_mail_wait() {
    let (_dir, state, cookie, draft, open, id) = mixed().await;
    let before = alerts::get(&state.pool, id).await.unwrap();
    let _turn = state.mail_turn.take().await.unwrap();
    let _slot = state.slots.take().await.unwrap();
    let uri = format!("{ROOT}/{id}");
    let mut invalid = draft.clone();
    invalid["name"] = json!("");
    for (method, path, payload) in [
        (Method::POST, ROOT.to_owned(), Some(draft.clone())),
        (Method::POST, format!("{ROOT}/preview"), Some(invalid)),
        (Method::POST, format!("{ROOT}/preview"), Some(draft.clone())),
        (Method::POST, format!("{ROOT}/test"), Some(draft.clone())),
        (Method::PUT, uri.clone(), Some(draft)),
        (Method::PUT, uri.clone(), Some(open)),
        (Method::POST, format!("{uri}/check"), None),
        (Method::GET, uri.clone(), None),
    ] {
        let sent = timeout(
            Duration::from_secs(2),
            send(&state, method, &path, &cookie, payload),
        )
        .await
        .expect("blocked requests must not queue");
        assert_eq!(sent.status, StatusCode::NOT_FOUND, "{path}");
        assert_eq!(sent.body, json!({"code":"not_found"}), "{path}");
    }
    assert_eq!(alerts::list(&state.pool, None).await.unwrap(), vec![before]);
    assert!(alerts::events(&state.pool, id, 1).await.unwrap().is_empty());
    let deleted = send(&state, Method::DELETE, &uri, &cookie, None).await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);
    assert!(alerts::list(&state.pool, None).await.unwrap().is_empty());
}

#[tokio::test]
async fn open_alert_stays_visible_and_cannot_move_to_a_protected_dashboard() {
    let (_dir, state, cookie, draft, open, _) = mixed().await;
    let made = create(&state, &cookie, open).await;
    assert_eq!(made.status, StatusCode::CREATED);
    let uri = format!("{ROOT}/{}", made.body["id"]);
    let moved = send(&state, Method::PUT, &uri, &cookie, Some(draft.clone())).await;
    assert_eq!(moved.status, StatusCode::NOT_FOUND);
    let listed = send(&state, Method::GET, ROOT, &cookie, None).await;
    assert_eq!(listed.body, json!([made.body]));
    let filtered = format!("{ROOT}?widget_id={}", draft["widget_id"]);
    let hidden = send(&state, Method::GET, &filtered, &cookie, None).await;
    assert_eq!(hidden.body, json!([]));
}

#[tokio::test]
async fn suspended_source_hides_alert_and_leave_name_without_blocking_other_alerts() {
    let (_dir, state, cookie, _, open, id) = mixed().await;
    sqlx::query("UPDATE field_sources SET suspended = 1")
        .execute(&state.pool)
        .await
        .unwrap();
    let made = create(&state, &cookie, open).await;
    assert_eq!(made.status, StatusCode::CREATED);
    let hidden = send(&state, Method::GET, &format!("{ROOT}/{id}"), &cookie, None).await;
    assert_eq!(hidden.status, StatusCode::NOT_FOUND);
    assert_eq!(hidden.body, json!({"code":"not_found"}));
    let listed = send(&state, Method::GET, ROOT, &cookie, None).await;
    assert_eq!(listed.body, json!([made.body]));
    let visible = send(
        &state,
        Method::GET,
        &format!("{ROOT}/{}", made.body["id"]),
        &cookie,
        None,
    )
    .await;
    assert_eq!(visible.status, StatusCode::OK);
    assert_eq!(visible.body["recipients"], made.body["recipients"]);
    let path = format!("/api/v1/alerts/{id}/leave");
    let name = send(&state, Method::GET, &path, &cookie, None).await;
    assert_eq!(name.body, json!({"name":""}));
    let left = send(&state, Method::POST, &path, &cookie, None).await;
    assert_eq!(left.status, StatusCode::NO_CONTENT);
    assert!(
        alerts::recipients(&state.pool, id).await.unwrap()[0]
            .left_at
            .is_some()
    );
}

#[path = "authority.rs"]
mod authority;
