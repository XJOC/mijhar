mod common;

use common::TestResult;
use sqlx::{Executor, SqlitePool};

const SETUP: &str = r#"
INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES
 (1,'A','a','a','A_URL'),(2,'B','b','b','B_URL');
INSERT INTO folders(id,name) VALUES(1,'Reports');
INSERT INTO roles(id,name) VALUES(10,'Writer'),(11,'Independent'),(12,'Other writer');
INSERT INTO role_folders(role_id,folder_id,can_build) VALUES(10,1,1),(11,1,1),(12,1,1);
INSERT INTO role_projects(role_id,project_id) VALUES(10,1),(11,2),(12,1);
INSERT INTO field_sources VALUES(1,1,0),(2,1,0);
INSERT INTO role_field_scopes VALUES(10,1,'all',NULL),(11,2,'all',NULL),(12,1,'all',NULL);
INSERT INTO users(id,email) VALUES(1,'a@example.test'),(2,'b@example.test'),(3,'c@example.test');
INSERT INTO user_roles VALUES(1,10),(2,11),(3,12);
UPDATE roles SET assistant_policy=json_object('project_id',CASE WHEN id=11 THEN 2 ELSE 1 END,
 'folder_id',1,'table','orders','fields',json('[{"label":"Total","column":"amount","operation":"sum"}]'))
 WHERE id IN (10,11,12);
INSERT INTO sessions(id,user_id,expires_at,assistant_hash,assistant_scope,assistant_review,assistant_until)
 SELECT id,user_id,'2099-01-01',id,json_object('role_id',role_id,'link',id,'fields',json('[0]'),
 'policy_hash','sample'),'review',4000000000
 FROM (SELECT 'first' AS id,1 AS user_id UNION ALL SELECT 'second',1
       UNION ALL SELECT 'independent',2 UNION ALL SELECT 'other',3) JOIN user_roles USING(user_id);
"#;

async fn check(pool: &SqlitePool, role: i64, policy: bool, linked: bool) -> TestResult<()> {
    let sessions = if role == 10 { 2 } else { 1 };
    let active = if linked { sessions } else { 0 };
    let actual: (i64, bool, i64, i64, i64) = sqlx::query_as(
        "SELECT count(*), r.assistant_policy IS NOT NULL, count(s.assistant_hash),
                count(s.assistant_scope), count(s.assistant_review)
         FROM roles r JOIN user_roles u ON r.id=u.role_id JOIN sessions s ON s.user_id=u.user_id
         WHERE r.id=? GROUP BY r.id",
    )
    .bind(role)
    .fetch_one(pool)
    .await?;
    assert_eq!(
        actual,
        (sessions, policy, active, active, active),
        "role {role}"
    );
    Ok(())
}

#[tokio::test]
async fn restoring_access_without_a_request_never_restores_the_link() -> TestResult<()> {
    for change in [
        "DELETE FROM role_field_scopes WHERE role_id=10;
         INSERT INTO role_field_scopes VALUES(10,1,'all',NULL)",
        "UPDATE role_projects SET builder_only=1 WHERE role_id=10;
         UPDATE role_projects SET builder_only=0 WHERE role_id=10",
    ] {
        let (_dir, pool) = common::fresh_db().await?;
        pool.execute(SETUP).await?;
        pool.execute(change).await?;
        check(&pool, 10, false, false).await?;
        check(&pool, 12, true, true).await?;
        check(&pool, 11, true, true).await?;
    }
    Ok(())
}

#[tokio::test]
async fn source_changes_revoke_only_its_links_and_keep_eligible_policies() -> TestResult<()> {
    for (change, keep) in [
        (
            "UPDATE field_sources SET suspended=1 WHERE project_id=1;
          UPDATE field_sources SET suspended=0 WHERE project_id=1",
            false,
        ),
        (
            "UPDATE field_sources SET source_revision=2 WHERE project_id=1;
          UPDATE field_sources SET source_revision=1 WHERE project_id=1",
            true,
        ),
        (
            "UPDATE field_sources SET suspended=1,source_revision=2 WHERE project_id=1",
            false,
        ),
    ] {
        let (_dir, pool) = common::fresh_db().await?;
        pool.execute(SETUP).await?;
        pool.execute(change).await?;
        check(&pool, 10, keep, false).await?;
        check(&pool, 12, keep, false).await?;
        check(&pool, 11, true, true).await?;
    }
    Ok(())
}

#[tokio::test]
async fn failed_session_revocation_rolls_back_scope_policy_and_revision() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(
        "CREATE TRIGGER skip_link BEFORE UPDATE ON sessions WHEN OLD.id='second'
        BEGIN SELECT RAISE(IGNORE); END",
    )
    .await?;
    let state = "SELECT revision,(SELECT count(*) FROM role_field_scopes) FROM field_state";
    let before: (i64, i64) = sqlx::query_as(state).fetch_one(&pool).await?;
    assert!(
        pool.execute("DELETE FROM role_field_scopes WHERE role_id=10")
            .await
            .is_err()
    );
    let after: (i64, i64) = sqlx::query_as(state).fetch_one(&pool).await?;
    assert_eq!(before, after);
    check(&pool, 10, true, true).await?;
    Ok(())
}

#[tokio::test]
async fn activation_keeps_admin_policy_but_requires_a_fresh_selection() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute(
        "INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES(3,'C','c','c','C_URL');
         INSERT INTO role_projects(role_id,project_id) VALUES(10,3);
         INSERT INTO users(id,email) VALUES(4,'admin@example.test');
         INSERT INTO user_roles SELECT 4,id FROM roles WHERE is_admin=1;
         UPDATE roles SET assistant_policy=json_set(
           (SELECT assistant_policy FROM roles WHERE id=10),'$.project_id',3)
         WHERE id=10 OR is_admin=1;
         UPDATE sessions SET assistant_hash=id,assistant_scope=json_object('role_id',10),
           assistant_review='review' WHERE user_id=1;
         INSERT INTO sessions(id,user_id,expires_at,assistant_hash,assistant_scope,assistant_review)
           SELECT 'admin',4,'2099-01-01','admin',json_object('role_id',id),'review'
           FROM roles WHERE is_admin=1;
         INSERT INTO field_sources VALUES(3,1,0);
         INSERT INTO role_field_scopes VALUES(10,3,'all',NULL)",
    )
    .await?;
    let admin: i64 = sqlx::query_scalar("SELECT id FROM roles WHERE is_admin=1")
        .fetch_one(&pool)
        .await?;
    check(&pool, admin, true, false).await?;
    check(&pool, 10, false, false).await?;
    check(&pool, 11, true, true).await?;
    check(&pool, 12, true, true).await?;
    Ok(())
}
