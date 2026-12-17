use super::*;

// Include grants on the independent project and the fields touched by 025 and 027.
// Keep the generated link and session values out of assertion diagnostics.
async fn stored(conn: &mut SqliteConnection) -> String {
    sqlx::query_scalar(
        "SELECT json_array(
            revision,write_revision,
            (SELECT json_group_array(json_array(project_id,source_revision,suspended)
                ORDER BY project_id) FROM field_sources),
            (SELECT json_group_array(json_array(role_id,project_id,builder_only)
                ORDER BY role_id,project_id) FROM role_projects),
            (SELECT json_group_array(json_array(role_id,project_id,mode,selection_json)
                ORDER BY role_id,project_id) FROM role_field_scopes),
            (SELECT json_group_array(json_array(id,assistant_policy) ORDER BY id) FROM roles),
            (SELECT json_group_array(json_array(id,user_id,assistant_hash,assistant_scope,
                assistant_review,edit_reviews_json) ORDER BY id) FROM sessions),
            (SELECT json_group_array(json_array(id,dashboard_id,token_hash,created_by,
                filters_json,created_at,last_opened_at) ORDER BY id) FROM public_links),
            (SELECT json_group_array(json_array(id,dashboard_id,paused_at,next_run_at,
                retry_at,retry_attempt,updated_at) ORDER BY id) FROM report_schedules),
            (SELECT json_group_array(json_array(id,widget_id,paused_at,next_check_at,
                retry_at,retry_attempt,updated_at) ORDER BY id) FROM alerts)
         ) FROM field_state WHERE id=1",
    )
    .fetch_one(conn)
    .await
    .unwrap()
}

async fn assert_partial_write(conn: &mut SqliteConnection, revision: i64) {
    let changed: bool = sqlx::query_scalar(
        "SELECT revision > ? AND EXISTS(
            SELECT 1 FROM role_projects JOIN role_field_scopes USING(role_id,project_id)
            WHERE project_id=71 AND role_id=71 AND builder_only=1 AND mode='selected'
              AND json_extract(selection_json,'$[0].columns[0].name')='amount')
         AND NOT EXISTS(SELECT 1 FROM role_projects WHERE project_id=71 AND role_id=73)
         AND NOT EXISTS(SELECT 1 FROM role_field_scopes WHERE project_id=71 AND role_id=74)
         AND NOT EXISTS(SELECT 1 FROM public_links WHERE dashboard_id=71)
         AND EXISTS(SELECT 1 FROM report_schedules WHERE dashboard_id=71 AND paused_at IS NOT NULL
             AND next_run_at IS NULL AND retry_at IS NULL AND retry_attempt=0)
         AND EXISTS(SELECT 1 FROM alerts WHERE widget_id=71 AND paused_at IS NOT NULL
             AND next_check_at IS NULL AND retry_at IS NULL AND retry_attempt=0)
         FROM field_state WHERE id=1",
    )
    .bind(revision)
    .fetch_one(&mut *conn)
    .await
    .unwrap();
    assert!(changed);
    assert_eq!(
        links(conn).await,
        [(71, false, false), (72, true, true), (74, true, true)]
    );
}

#[tokio::test]
async fn interrupted_reductions_restore_all_grants_revisions_and_channels() {
    let (_dir, state) = test_support::state().await.unwrap();
    state.pool.execute(DATA).await.unwrap();
    state
        .pool
        .execute("INSERT INTO role_projects(role_id,project_id) VALUES(73,71)")
        .await
        .unwrap();
    let mut tx = state.pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    let original = stored(&mut tx).await;
    let mut plan = unchanged(&mut tx).await;
    let reduced = grant(&mut plan, 71);
    assert_eq!(
        (reduced.mode, reduced.builder_only),
        (Mode::All, Some(false))
    );
    reduced.mode = Mode::Selected;
    reduced.builder_only = Some(true);
    reduced.tables = vec![SelectedTable {
        name: "orders".into(),
        columns: vec![SelectedColumn {
            name: "amount".into(),
            column_type: "int".into(),
        }],
    }];
    let removed = grant(&mut plan, 73);
    assert_eq!(removed.mode, Mode::All);
    removed.mode = Mode::None;
    removed.builder_only = None;
    tx.execute(
        "CREATE TEMP TRIGGER interrupt_reductions BEFORE INSERT ON role_field_scopes
         WHEN NEW.project_id=71 AND NEW.role_id=74 BEGIN SELECT RAISE(IGNORE); END",
    )
    .await
    .unwrap();

    assert!(matches!(
        apply(&mut tx, &state, &plan).await,
        Err(AppError::Conflict)
    ));
    assert_partial_write(&mut tx, plan.before.revision).await;
    tx.rollback().await.unwrap();

    let mut conn = state.pool.acquire().await.unwrap();
    assert!(stored(&mut conn).await == original);
    let restored = snapshot::load(&mut conn, 71).await.unwrap();
    assert_eq!(restored.state, State::Legacy);
    assert!(
        restored
            .roles
            .iter()
            .map(|r| &r.grant)
            .eq(plan.before.roles.iter().map(|r| &r.grant))
    );
}
