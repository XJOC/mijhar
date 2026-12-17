use super::tests::{boards, recent};
use super::*;
use crate::test_support::{self, fixtures, signed_in};
use bi_store::repos::permissions::selection::selected_in;

async fn setup(state: &AppState) -> (User, String, i64, Vec<i64>) {
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "selected@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let (_, folder, boards) = boards(state, 8).await;
    fixtures::grant_folder(pool, user.id, folder).await;
    let user = users::get(pool, user.id).await.unwrap();
    let id = fixtures::project(pool, "selected", true).await.id;
    sqlx::query("INSERT INTO role_projects(role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(user.role_id)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 7)")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'selected', ?)")
        .bind(user.role_id)
        .bind(id)
        .bind(r#"[{"name":"Orders/طلب","columns":[{"name":"city","column_type":"varchar(80)"}]}]"#)
        .execute(pool)
        .await
        .unwrap();
    (user, cookie, id, boards)
}

#[tokio::test]
async fn completed_table_and_dashboard_visits_share_local_exact_permissions() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, _, id, boards) = setup(&state).await;
    let pool = &state.pool;
    let target = format!("{id}/Orders/طلب");
    note_view(&state, user.id, Kind::Table, &target).await;
    note_view(&state, user.id, Kind::Dashboard, &boards[0].to_string()).await;
    let before = recent_views::list(pool, user.id).await.unwrap();
    assert_eq!(before.len(), 2);
    assert!(before.iter().any(|row| row.target == target));
    for name in ["orders/طلب", "Orders", "private"] {
        note_view(&state, user.id, Kind::Table, &format!("{id}/{name}")).await;
    }
    let revision = crate::query::cache::generation(pool).await.unwrap();
    sqlx::query("UPDATE field_sources SET suspended = 1 WHERE project_id = ?")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    note_view(&state, user.id, Kind::Table, &target).await;
    sqlx::query("UPDATE field_sources SET suspended = 0 WHERE project_id = ?")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    record_open(
        &state,
        user.id,
        Kind::Dashboard,
        &boards[1].to_string(),
        revision,
    )
    .await
    .unwrap();
    assert_eq!(recent_views::list(pool, user.id).await.unwrap(), before);
}

#[tokio::test]
async fn corrupt_selection_cannot_refresh_history_or_hide_older_boards() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, cookie, id, boards) = setup(&state).await;
    let pool = &state.pool;
    for board in boards {
        recent_views::record(pool, user.id, Kind::Dashboard, &board.to_string())
            .await
            .unwrap();
    }
    for n in 0..70 {
        sqlx::query("INSERT INTO recent_views VALUES (?, 'table', ?, '2099-01-01 00:00:00')")
            .bind(user.id)
            .bind(format!("{id}/private{n}"))
            .execute(pool)
            .await
            .unwrap();
    }
    let targets = recent_views::table_targets(&mut pool.acquire().await.unwrap(), user.id)
        .await
        .unwrap();
    assert_eq!(targets.len(), 70);
    let list = recent(&state, &cookie).await;
    assert_eq!(list.as_array().unwrap().len(), 8);
    sqlx::query("UPDATE role_field_scopes SET selection_json = '[{}]' WHERE project_id = ?")
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    let before = recent_views::list(pool, user.id).await.unwrap();
    note_view(&state, user.id, Kind::Table, &format!("{id}/Orders/طلب")).await;
    assert_eq!(recent_views::list(pool, user.id).await.unwrap(), before);
    let list = recent(&state, &cookie).await;
    let rows = list.as_array().unwrap();
    assert_eq!(rows.len(), 8);
    assert!(rows.iter().all(|row| row["kind"] == "dashboard"));
}

#[tokio::test]
async fn pinned_names_must_also_belong_to_the_selection() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (user, _, id, _) = setup(&state).await;
    let selection = selected_in(&mut state.pool.acquire().await.unwrap(), user.id, id)
        .await
        .unwrap()
        .unwrap();
    let mut access = RecentAccess::load(&state, &user).await.unwrap();
    let target = format!("{id}/Orders/طلب");
    access.include_pinned(&selection, ["private", "orders/طلب"]);
    assert_eq!(access.permitted_id(Kind::Table, &target), None);
    assert_eq!(
        access.permitted_id(Kind::Table, &format!("{id}/private")),
        None
    );
    access.include_pinned(&selection, ["Orders/طلب"]);
    assert_eq!(access.permitted_id(Kind::Table, &target), Some(id));
}
