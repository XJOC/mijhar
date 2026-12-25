use super::super::{model::Grant, snapshot, write};
use super::*;
use crate::test_support::{TestResult, call, signed_in, state};
use axum::http::{Method, StatusCode};
use bi_store::models::Role;
use bi_store::repos::permissions::selection::{SelectedColumn, SelectedTable};
use sqlx::Executor;

async fn setup(conn: &mut SqliteConnection) -> TestResult<Plan> {
    conn.execute("
        INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES
        (1,'First','first','first','FIRST_URL'),(2,'Other','other','other','OTHER_URL');
        INSERT INTO roles(id,name) VALUES(81,'Readers'),(82,'Others');
        INSERT INTO users(id,email,is_active) VALUES
        (81,'a@example.test',1),(82,'b@example.test',0);
        INSERT INTO user_roles(user_id,role_id) VALUES(81,81),(82,81);
        INSERT INTO folders(id,name,parent_id) VALUES(1,'Parent',NULL),(2,'Child',1),(3,'Elsewhere',NULL);
        INSERT INTO role_folders(role_id,folder_id) VALUES(81,1),(82,3);
        INSERT INTO dashboards_all(id,title,folder_id) VALUES(1,'Board',2),(2,'Trash',2);
        UPDATE dashboards_all SET trashed_at=datetime('now') WHERE id=2;
        INSERT INTO dashboard_tabs(id,dashboard_id,name) VALUES(1,1,'First'),(2,1,'Second');
        INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query,rows_sql)
        VALUES(1,3,1,'Shared','table','SELECT 1','SELECT 2'),
              (2,NULL,2,'Private','table','SELECT 3',NULL);
        INSERT INTO widgets(id,dashboard_id,tab_id,question_id)
        VALUES(1,1,1,1),(2,1,2,1),(3,2,NULL,1),(4,1,2,2);
    ").await?;
    current_plan(conn).await
}

async fn current_plan(conn: &mut SqliteConnection) -> TestResult<Plan> {
    let before = snapshot::load(conn, 1).await?;
    let after = before.roles.iter().map(|r| r.grant.clone()).collect();
    Ok(Plan {
        before,
        after,
        fingerprint: [7; 32],
    })
}

#[tokio::test]
async fn inherited_folder_without_database_loses_board_and_every_card() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let mut tx = state.pool.begin().await?;
    let plan = setup(&mut tx).await?;
    let result = assess(&mut tx, &plan, 0).await?;
    let lost = |role, id, kind: &str, count| {
        result.impact.items.iter().any(|i| {
            i.kind == kind
                && i.id == id
                && i.role_id == Some(role)
                && i.effect == "hide"
                && i.count == count
        })
    };
    assert!(lost(81, 1, "dashboard", 1));
    for id in [1, 2, 4] {
        assert!(lost(81, id, "placement", 1));
    }
    assert!(!lost(81, 1, "question", 1));
    assert!(lost(82, 1, "question", 0));
    assert_eq!(effect(&result, 81, "dashboard", 2), None);
    assert_eq!(effect(&result, 81, "placement", 3), None);
    assert!(!lost(82, 1, "dashboard", 0));
    Ok(())
}

#[tokio::test]
async fn stamp_binds_identity_linked_definitions_tabs_and_trash() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let mut tx = state.pool.begin().await?;
    let plan = setup(&mut tx).await?;
    let mut previous = assess(&mut tx, &plan, 0).await?.stamp;
    for change in [
        "UPDATE users SET is_active=1-is_active WHERE id IN (81,82)",
        "UPDATE role_folders SET can_build=1 WHERE role_id=81",
        "UPDATE questions_all SET rows_sql='SELECT 4' WHERE id=1",
        "UPDATE questions_all SET sql_query='SELECT 5' WHERE id=2",
        "UPDATE widgets SET tab_id=2 WHERE id=1",
        "UPDATE dashboard_tabs SET name='Changed' WHERE id=1",
        "UPDATE widgets SET position=6 WHERE id=3",
        "UPDATE dashboards_all SET trashed_at=NULL WHERE id=2",
        "UPDATE questions_all SET project_id=2 WHERE id=1",
    ] {
        tx.execute(change).await?;
        let next = assess(&mut tx, &plan, 0).await?.stamp;
        assert_ne!(previous, next, "{change}");
        previous = next;
    }
    Ok(())
}

#[tokio::test]
async fn all_pages_share_one_stamp_and_overflow_is_rejected() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let mut tx = state.pool.begin().await?;
    let plan = setup(&mut tx).await?;
    tx.execute(
        "WITH RECURSIVE ids(n) AS (VALUES(5) UNION ALL SELECT n+1 FROM ids WHERE n<10000)
        INSERT INTO widgets(id,dashboard_id,question_id) SELECT n,1,1 FROM ids",
    )
    .await?;
    let first = assess(&mut tx, &plan, 0).await?;
    assert_eq!(first.impact.items.len(), 100);
    let next = assess(&mut tx, &plan, 100).await?;
    assert_eq!(next.stamp, first.stamp);
    tx.execute("UPDATE widgets SET position=9 WHERE id=10000")
        .await?;
    assert_ne!(assess(&mut tx, &plan, 0).await?.stamp, first.stamp);
    tx.execute("INSERT INTO widgets(dashboard_id,question_id) VALUES(1,1)")
        .await?;
    assert!(assess(&mut tx, &plan, 0).await.is_err());
    Ok(())
}

#[tokio::test]
async fn second_source_must_already_be_visible_for_a_loss() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let mut tx = state.pool.begin().await?;
    let plan = setup(&mut tx).await?;
    tx.execute("INSERT INTO field_sources(project_id,source_revision) VALUES(2,1)")
        .await?;
    let board_loss = |result: &Assessment| {
        result.impact.items.iter().any(|item| {
            item.role_id == Some(81)
                && item.kind == "dashboard"
                && item.id == 1
                && item.effect == "hide"
        })
    };
    let denied = assess(&mut tx, &plan, 0).await?;
    assert!(!board_loss(&denied));
    tx.execute(
        "INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(81,2,1);
        INSERT INTO role_field_scopes(role_id,project_id,mode) VALUES(81,2,'all')",
    )
    .await?;
    let visible = assess(&mut tx, &plan, 0).await?;
    assert!(board_loss(&visible));
    assert_ne!(denied.stamp, visible.stamp);
    tx.execute("UPDATE field_sources SET suspended=1 WHERE project_id=2")
        .await?;
    assert!(!board_loss(&assess(&mut tx, &plan, 0).await?));
    Ok(())
}

#[tokio::test]
async fn a_role_let_in_again_with_less_than_it_had_is_told_so() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let mut tx = state.pool.begin().await?;
    setup(&mut tx).await?;
    tx.execute("INSERT INTO field_sources(project_id,source_revision,suspended) VALUES(1,1,1)")
        .await?;
    let mut plan = current_plan(&mut tx).await?;
    assert_eq!(plan.before.state, State::Suspended);
    let at = plan.before.roles.iter().position(|r| r.id == 81).unwrap();
    let selected = |columns: &[&str]| Grant {
        role_id: 81,
        mode: Mode::Selected,
        builder_only: Some(true),
        tables: vec![SelectedTable {
            name: "orders".into(),
            columns: columns
                .iter()
                .map(|&name| SelectedColumn {
                    name: name.into(),
                    column_type: "int".into(),
                })
                .collect(),
        }],
    };
    for (had, gets, said) in [
        (&["city", "amount"][..], &["city"][..], "hide"),
        (&["city"], &["city", "amount"], "keep"),
        (&["city", "amount"], &["amount", "city"], "keep"),
    ] {
        plan.before.roles[at].grant = selected(had);
        plan.after[at] = selected(gets);
        let result = assess(&mut tx, &plan, 0).await?;
        assert_eq!(effect(&result, 81, "role", 81), Some((said, 1)), "{had:?}");
    }
    Ok(())
}

#[tokio::test]
async fn filter_alone_hides_board_without_returning_query_text() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let mut tx = state.pool.begin().await?;
    let plan = setup(&mut tx).await?;
    tx.execute("UPDATE questions_all SET project_id=2").await?;
    let filter = crate::test_support::fixtures::values_filter("city", 1, "SELECT 98765");
    sqlx::query("UPDATE dashboards_all SET filters_json=? WHERE id=1")
        .bind(serde_json::to_string(&[filter])?)
        .execute(&mut *tx)
        .await?;
    let result = assess(&mut tx, &plan, 0).await?;
    assert!(
        result
            .impact
            .items
            .iter()
            .any(|item| item.role_id == Some(81)
                && item.kind == "filter"
                && item.effect == "hide"
                && item.count == 1)
    );
    assert!(!serde_json::to_string(&result.impact)?.contains("98765"));
    Ok(())
}

fn effect<'a>(result: &'a Assessment, role: i64, kind: &str, id: i64) -> Option<(&'a str, i64)> {
    let mut matches = result
        .impact
        .items
        .iter()
        .filter(|i| i.role_id == Some(role) && i.kind == kind && i.id == id);
    let item = matches.next()?;
    assert!(matches.next().is_none());
    Some((&item.effect, item.count))
}

async fn check_view_only(pool: &sqlx::SqlitePool, role: i64) -> TestResult<()> {
    let mut tx = pool.begin().await?;
    let plan = current_plan(&mut tx).await?;
    let viewer = assess(&mut tx, &plan, 0).await?;
    assert_eq!(effect(&viewer, role, "question", 1), None);
    assert_eq!(effect(&viewer, role, "role", role), Some(("keep", 1)));
    tx.rollback().await?;
    Ok(())
}

#[tokio::test]
async fn only_inherited_builders_lose_the_trashed_question_and_restore() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let pool = &state.pool;
    let (user, cookie) = signed_in(pool, "builder@example.test", Role::Viewer, 3600).await?;
    pool.execute(
        "INSERT INTO projects(id,name,slug,db_name,db_host,db_port,db_user)
        VALUES(1,'First','first','first','first.invalid',3306,'reader');
        INSERT INTO folders(id,name,parent_id) VALUES(1,'Parent',NULL),(2,'Child',1);
        INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query,trashed_at)
        VALUES(1,2,1,'Archived','table','SELECT 1',datetime('now'))",
    )
    .await?;
    sqlx::query("INSERT INTO role_folders(role_id,folder_id,can_build) VALUES(?,1,0)")
        .bind(user.role_id)
        .execute(pool)
        .await?;
    check_view_only(pool, user.role_id).await?;
    pool.execute("UPDATE role_folders SET can_build=1").await?;
    let list = "/api/v1/admin/trash";
    let restore = "/api/v1/admin/trash/question/1/restore";
    let before = call(&state, Method::GET, list, &cookie, None).await?;
    assert_eq!(before.status, StatusCode::OK);
    assert_eq!(before.body["items"][0]["id"], 1);
    assert_eq!(
        call(&state, Method::POST, restore, &cookie, None)
            .await?
            .status,
        StatusCode::NO_CONTENT
    );
    pool.execute("UPDATE questions_all SET trashed_at=datetime('now') WHERE id=1")
        .await?;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let plan = current_plan(&mut tx).await?;
    let builder = assess(&mut tx, &plan, 0).await?;
    assert_eq!(
        effect(&builder, user.role_id, "question", 1),
        Some(("hide", 1))
    );
    assert_eq!(
        effect(&builder, user.role_id, "role", user.role_id),
        Some(("hide", 1))
    );
    write::apply(&mut tx, &state, &plan).await?;
    tx.commit().await?;
    let after = call(&state, Method::GET, list, &cookie, None).await?;
    assert_eq!(after.status, StatusCode::OK);
    assert_eq!(after.body["items"], serde_json::json!([]));
    assert_eq!(
        call(&state, Method::POST, restore, &cookie, None)
            .await?
            .status,
        StatusCode::FORBIDDEN
    );
    Ok(())
}

#[tokio::test]
async fn trash_entry_has_builders_but_deleted_placements_have_no_viewers() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let mut tx = state.pool.begin().await?;
    setup(&mut tx).await?;
    tx.execute("UPDATE role_folders SET can_build=1 WHERE role_id=81")
        .await?;
    let plan = current_plan(&mut tx).await?;
    let result = assess(&mut tx, &plan, 0).await?;
    assert_eq!(effect(&result, 81, "dashboard", 2), Some(("hide", 1)));
    assert_eq!(effect(&result, 81, "placement", 3), Some(("hide", 0)));
    Ok(())
}

#[tokio::test]
async fn selected_to_all_gains_live_board_unless_another_source_blocks_it() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let mut tx = state.pool.begin().await?;
    setup(&mut tx).await?;
    tx.execute(
        r#"INSERT INTO field_sources(project_id,source_revision) VALUES(1,1);
        INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(81,1,1);
        INSERT INTO role_field_scopes VALUES(81,1,'selected',
        '[{"name":"orders","columns":[{"name":"city","column_type":"varchar(42)"}]}]')"#,
    )
    .await?;
    let mut plan = current_plan(&mut tx).await?;
    let grant = plan.after.iter_mut().find(|g| g.role_id == 81).unwrap();
    assert_eq!(grant.mode, Mode::Selected);
    assert_eq!(grant.builder_only, Some(true));
    grant.mode = Mode::All;
    grant.tables.clear();
    let gain = assess(&mut tx, &plan, 0).await?;
    assert_eq!(effect(&gain, 81, "role", 81), Some(("keep", 1)));
    assert_eq!(effect(&gain, 81, "dashboard", 1), Some(("gain", 1)));
    for id in [1, 2, 4] {
        assert_eq!(effect(&gain, 81, "placement", id), Some(("gain", 1)));
    }
    sqlx::query("SAVEPOINT second_source")
        .execute(&mut *tx)
        .await?;
    tx.execute("INSERT INTO field_sources(project_id,source_revision) VALUES(2,1)")
        .await?;
    let blocked = assess(&mut tx, &plan, 0).await?;
    assert_eq!(effect(&blocked, 81, "dashboard", 1), None);
    for id in [1, 2, 4] {
        assert_eq!(effect(&blocked, 81, "placement", id), None);
    }
    tx.execute("ROLLBACK TO second_source; RELEASE second_source")
        .await?;
    write::apply(&mut tx, &state, &plan).await?;
    let saved = current_plan(&mut tx).await?;
    let kept = assess(&mut tx, &saved, 0).await?;
    assert_eq!(effect(&kept, 81, "dashboard", 1), Some(("keep", 1)));
    for id in [1, 2, 4] {
        assert_eq!(effect(&kept, 81, "placement", id), Some(("keep", 1)));
    }
    Ok(())
}
