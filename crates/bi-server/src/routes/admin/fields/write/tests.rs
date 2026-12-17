mod rollback;

use super::*;
use crate::test_support;
use bi_store::repos::permissions::selection::{SelectedColumn, SelectedTable};
use sqlx::Executor;

const DATA: &str = r#"
INSERT INTO projects(id,name,slug,db_name,db_host,db_port,db_user)
VALUES(71,'A','a','a','a.invalid',3306,'reader'),(72,'B','b','b','b.invalid',3306,'reader');
INSERT INTO folders(id,name) VALUES(71,'Reports');
INSERT INTO roles(id,name) VALUES(71,'Writer'),(72,'Independent'),(73,'Viewer only'),(74,'Other');
INSERT INTO role_projects(role_id,project_id) VALUES(71,71),(72,72),(74,71),(74,72);
INSERT INTO role_folders(role_id,folder_id,can_build) VALUES(71,71,1),(72,71,1),(74,71,1);
INSERT INTO users(id,email) VALUES(71,'a@example.test'),(72,'b@example.test'),(74,'c@example.test');
INSERT INTO user_roles VALUES(71,71),(72,72),(74,74);
UPDATE roles SET assistant_policy=json_object('project_id',CASE WHEN id=71 THEN 71 ELSE 72 END,
         'folder_id',71,'table','orders','fields',json('[{"label":"Total","column":"amount","operation":"sum"}]'))
         WHERE id IN (71,72,74);
INSERT INTO sessions(id,user_id,expires_at,assistant_hash,assistant_scope,assistant_review,assistant_until)
         SELECT printf('s%d',role_id),user_id,'2099-01-01',printf('h%d',role_id),
         json_object('role_id',role_id,'link','test','fields',json('[0]'),'policy_hash','sample'),
         'review',4000000000 FROM user_roles WHERE role_id IN (71,72,74);
INSERT INTO dashboards_all(id,folder_id,title) VALUES(71,71,'A');
INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query)
         VALUES(71,71,71,'Shared','table','SELECT 1');
INSERT INTO widgets(id,dashboard_id,question_id) VALUES(71,71,71);
INSERT INTO public_links(dashboard_id,token_hash,created_by) VALUES(71,printf('%064d',71),71);
INSERT INTO report_schedules(dashboard_id,name,cadence,hour,next_run_at,retry_at,retry_attempt,created_by)
         VALUES(71,'A','daily',1,'later','soon',1,71);
INSERT INTO alerts(widget_id,name,op,frequency,next_check_at,retry_at,retry_attempt,created_by)
         VALUES(71,'A','rows','hourly','later','soon',1,71);
"#;

async fn unchanged(conn: &mut SqliteConnection) -> Plan {
    let before = snapshot::load(conn, 71).await.unwrap();
    let after = before.roles.iter().map(|r| r.grant.clone()).collect();
    Plan {
        before,
        after,
        fingerprint: [0; 32],
    }
}

fn grant(plan: &mut Plan, id: i64) -> &mut Grant {
    plan.after.iter_mut().find(|g| g.role_id == id).unwrap()
}

async fn links(conn: &mut SqliteConnection) -> Vec<(i64, bool, bool)> {
    sqlx::query_as(
        "SELECT r.id,r.assistant_policy IS NOT NULL,s.assistant_hash IS NOT NULL
         FROM roles r JOIN user_roles u ON u.role_id=r.id JOIN sessions s ON s.user_id=u.user_id
         WHERE r.id IN (71,72,74) ORDER BY r.id",
    )
    .fetch_all(conn)
    .await
    .unwrap()
}

#[tokio::test]
async fn activation_preserves_eligible_policy_and_independent_links() {
    let (_dir, state) = test_support::state().await.unwrap();
    state.pool.execute(DATA).await.unwrap();
    let mut tx = state.pool.begin().await.unwrap();
    tx.execute(
        "CREATE TEMP TRIGGER untouched BEFORE UPDATE ON role_projects
         BEGIN SELECT RAISE(ABORT,'unexpected grant update'); END",
    )
    .await
    .unwrap();
    let plan = unchanged(&mut tx).await;
    let revision = apply(&mut tx, &state, &plan).await.unwrap();
    assert!(revision > plan.before.revision);
    assert_eq!(
        links(&mut tx).await,
        [(71, true, false), (72, true, true), (74, true, true)]
    );
    let closed: bool = sqlx::query_scalar(
        "SELECT NOT EXISTS(SELECT 1 FROM public_links)
         AND s.paused_at IS NOT NULL AND s.next_run_at IS NULL AND s.retry_at IS NULL AND s.retry_attempt=0
         AND a.paused_at IS NOT NULL AND a.next_check_at IS NULL AND a.retry_at IS NULL AND a.retry_attempt=0
         FROM report_schedules s CROSS JOIN alerts a",
    ).fetch_one(&mut *tx).await.unwrap();
    assert!(closed);
    let plan = unchanged(&mut tx).await;
    assert_eq!(apply(&mut tx, &state, &plan).await.unwrap(), revision);
}

#[tokio::test]
async fn initial_expansion_rejected_and_interrupted_activation_rolls_back() {
    let (_dir, state) = test_support::state().await.unwrap();
    state.pool.execute(DATA).await.unwrap();
    let mut tx = state.pool.begin().await.unwrap();
    let mut plan = unchanged(&mut tx).await;
    let extra = grant(&mut plan, 73);
    extra.mode = Mode::All;
    extra.builder_only = Some(false);
    assert!(apply(&mut tx, &state, &plan).await.is_err());
    tx.rollback().await.unwrap();
    let mut tx = state.pool.begin().await.unwrap();
    tx.execute(
        "CREATE TEMP TRIGGER interrupt BEFORE INSERT ON role_field_scopes
         WHEN NEW.role_id=74 BEGIN SELECT RAISE(IGNORE); END",
    )
    .await
    .unwrap();
    let plan = unchanged(&mut tx).await;
    assert!(apply(&mut tx, &state, &plan).await.is_err());
    tx.rollback().await.unwrap();
    let mut conn = state.pool.acquire().await.unwrap();
    assert_eq!(
        links(&mut conn).await,
        [(71, true, true), (72, true, true), (74, true, true)]
    );
    let restored: bool = sqlx::query_scalar(
        "SELECT NOT EXISTS(SELECT 1 FROM field_sources)
         AND EXISTS(SELECT 1 FROM public_links) AND EXISTS(SELECT 1 FROM alerts WHERE retry_attempt=1)
         AND EXISTS(SELECT 1 FROM report_schedules WHERE retry_attempt=1)",
    )
    .fetch_one(&mut *conn)
    .await
    .unwrap();
    assert!(restored);
    assert_eq!(
        unchanged(&mut conn).await.before.revision,
        plan.before.revision
    );
}

#[tokio::test]
async fn level_only_and_scope_transitions_revoke_without_revival() {
    let (_dir, state) = test_support::state().await.unwrap();
    state.pool.execute(DATA).await.unwrap();
    let mut tx = state.pool.begin().await.unwrap();
    let mut plan = unchanged(&mut tx).await;
    grant(&mut plan, 74).builder_only = Some(true);
    let first = apply(&mut tx, &state, &plan).await.unwrap();
    assert_eq!(
        links(&mut tx).await,
        [(71, true, false), (72, true, true), (74, true, false)]
    );
    let mut plan = unchanged(&mut tx).await;
    grant(&mut plan, 71).builder_only = Some(true);
    let second = apply(&mut tx, &state, &plan).await.unwrap();
    assert!(second > first);
    assert_eq!(links(&mut tx).await[0], (71, false, false));
    let mut plan = unchanged(&mut tx).await;
    let g = grant(&mut plan, 71);
    g.mode = Mode::Selected;
    g.tables = vec![SelectedTable {
        name: "orders".into(),
        columns: vec![SelectedColumn {
            name: "amount".into(),
            column_type: "int".into(),
        }],
    }];
    let third = apply(&mut tx, &state, &plan).await.unwrap();
    assert!(third > second);
    let mut plan = unchanged(&mut tx).await;
    let g = grant(&mut plan, 71);
    g.mode = Mode::All;
    g.tables.clear();
    g.builder_only = Some(false);
    assert!(apply(&mut tx, &state, &plan).await.unwrap() > third);
    assert_eq!(
        links(&mut tx).await,
        [(71, false, false), (72, true, true), (74, true, false)]
    );
}

#[tokio::test]
async fn lost_build_removes_policy_and_pending_reviews_only() {
    let (_dir, state) = test_support::state().await.unwrap();
    state.pool.execute(DATA).await.unwrap();
    let mut tx = state.pool.begin().await.unwrap();
    tx.execute(r#"DELETE FROM role_folders WHERE role_id=71;
         UPDATE sessions SET edit_reviews_json='[
         {"id_hash":"first","user_id":72,"request_hash":"a","state_hash":"b","expires_at":4000000000,"applied":true},
         {"id_hash":"second","user_id":72,"request_hash":"c","state_hash":"d","expires_at":4000000000,"applied":false}
         ]' WHERE user_id=72"#).await.unwrap();
    let plan = unchanged(&mut tx).await;
    apply(&mut tx, &state, &plan).await.unwrap();
    assert_eq!(
        links(&mut tx).await,
        [(71, false, false), (72, true, true), (74, true, true)]
    );
    let retained: bool = sqlx::query_scalar(
        "SELECT assistant_review IS NULL
         AND json_array_length(edit_reviews_json)=1
         AND json_extract(edit_reviews_json,'$[0].id_hash')='first'
         FROM sessions WHERE user_id=72",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    assert!(retained);
}

#[tokio::test]
async fn postcondition_rejects_a_trigger_that_changes_the_saved_level() {
    let (_dir, state) = test_support::state().await.unwrap();
    state.pool.execute(DATA).await.unwrap();
    let mut tx = state.pool.begin().await.unwrap();
    tx.execute(
        "CREATE TEMP TRIGGER drift AFTER INSERT ON role_field_scopes
         WHEN NEW.role_id=74 BEGIN UPDATE role_projects SET builder_only=1
         WHERE role_id=74 AND project_id=71; END",
    )
    .await
    .unwrap();
    let plan = unchanged(&mut tx).await;
    assert!(matches!(
        apply(&mut tx, &state, &plan).await,
        Err(AppError::Conflict)
    ));
    tx.rollback().await.unwrap();
}

#[tokio::test]
async fn activation_cannot_upgrade_builder_to_sql() {
    let (_dir, state) = test_support::state().await.unwrap();
    state.pool.execute(DATA).await.unwrap();
    let mut tx = state.pool.begin().await.unwrap();
    tx.execute("UPDATE role_projects SET builder_only=1 WHERE project_id=71 AND role_id=74")
        .await
        .unwrap();
    let mut plan = unchanged(&mut tx).await;
    grant(&mut plan, 74).builder_only = Some(false);
    assert!(matches!(
        apply(&mut tx, &state, &plan).await,
        Err(AppError::Conflict)
    ));
}
