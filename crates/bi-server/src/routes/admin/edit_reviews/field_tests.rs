use super::{StatusCode, World, fixtures, locks, roles, users};

#[tokio::test]
async fn hidden_placement_with_a_second_protected_source_blocks_both_steps() {
    let w = World::new().await;
    let applied = w.approval().await;
    assert_eq!(w.apply(&applied).await, StatusCode::NO_CONTENT);
    w.change("UPDATE questions_all SET title='Orders'").await;
    let approval = w.approval().await;
    let second = fixtures::project(&w.state.pool, "secondary", true).await.id;
    sqlx::query("INSERT INTO field_sources(project_id,source_revision) VALUES (?,1)")
        .bind(second)
        .execute(&w.state.pool)
        .await
        .unwrap();
    fixtures::widget(&w.state.pool, 3, second, "Other", 1).await;
    assert_eq!(w.apply(&applied).await, StatusCode::FORBIDDEN);
    assert_eq!(w.apply(&approval).await, StatusCode::FORBIDDEN);
    assert_eq!(
        w.post(&w.writer, "preview", &w.edit).await.status,
        StatusCode::FORBIDDEN
    );
    let title: String = sqlx::query_scalar("SELECT title FROM questions_all WHERE id=1")
        .fetch_one(&w.state.pool)
        .await
        .unwrap();
    assert_eq!(title, "Orders");
}

#[tokio::test]
async fn protected_edit_binds_revision_and_rechecks_private_folder_viewers() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let role = roles::role(pool, "Full", &[(1, true), (2, true)], &[1]).await;
    users::update(pool, w.user, role, true).await.unwrap();
    w.change("INSERT INTO field_sources(project_id,source_revision) VALUES (1,1)")
        .await;
    sqlx::query("INSERT INTO role_field_scopes VALUES (?,1,'all',NULL)")
        .bind(role)
        .execute(pool)
        .await
        .unwrap();
    let approval = w.approval().await;
    w.change("UPDATE field_state SET revision=revision+1").await;
    assert_eq!(w.apply(&approval).await, StatusCode::CONFLICT);
    let approval = w.approval().await;
    let viewer = roles::role(pool, "Private reader", &[(3, false)], &[]).await;
    roles::holder(pool, "reader@example.org", viewer).await;
    assert_eq!(w.apply(&approval).await, StatusCode::FORBIDDEN);
    assert_eq!(
        w.post(&w.writer, "preview", &w.edit).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(w.values().await.0, "Orders");
}

#[tokio::test]
async fn a_link_a_report_and_an_alert_on_another_board_leave_the_review_open() {
    let w = World::new().await;
    let pool = &w.state.pool;
    let board = fixtures::dashboard(pool, 2, "Shared").await.id;
    let card = fixtures::widget(pool, board, 1, "Total", 0).await.id;
    locks::public_link(pool, board, w.admin).await;
    locks::schedule_on(pool, board, w.admin).await;
    locks::alert_on(pool, card, w.admin).await;
    let approval = w.approval().await;
    assert_eq!(w.apply(&approval).await, StatusCode::NO_CONTENT);
    assert_eq!(w.values().await.0, "Sales");
}
