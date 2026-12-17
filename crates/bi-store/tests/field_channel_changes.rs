mod common;

use common::TestResult;
use sqlx::{Executor, SqlitePool};

async fn revision(pool: &SqlitePool) -> TestResult<i64> {
    Ok(sqlx::query_scalar("SELECT revision FROM field_state")
        .fetch_one(pool)
        .await?)
}

#[tokio::test]
async fn restoring_content_scope_or_protection_invalidates_pending_delivery() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(
        "INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES(1,'A','a','a','A_URL');
        INSERT INTO folders(id,name) VALUES(1,'A'),(2,'B');
        INSERT INTO dashboards_all(id,folder_id,title) VALUES(1,1,'A');
        INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query)
        VALUES(1,1,1,'A','table','SELECT 1');
        INSERT INTO roles(id,name) VALUES(10,'Readers');
        INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(10,1,1)",
    )
    .await?;
    assert_eq!(revision(&pool).await?, 0);
    for change in [
        "INSERT INTO field_sources VALUES(1,1,0)",
        "INSERT INTO role_field_scopes VALUES(10,1,'all',NULL)",
        "UPDATE role_field_scopes SET mode='selected',selection_json='[1]'",
        "UPDATE role_field_scopes SET mode='all',selection_json=NULL",
        "DELETE FROM role_field_scopes",
        "INSERT INTO role_field_scopes VALUES(10,1,'all',NULL)",
        "UPDATE field_sources SET suspended=1",
        "UPDATE field_sources SET suspended=0",
        "UPDATE questions_all SET rows_sql='SELECT 2'",
        "UPDATE questions_all SET rows_sql=NULL",
        "UPDATE dashboards_all SET folder_id=2",
        "UPDATE dashboards_all SET folder_id=1",
        "INSERT INTO widgets(dashboard_id,question_id) VALUES(1,1)",
        "UPDATE widgets SET position=1",
        "DELETE FROM widgets",
    ] {
        let before = revision(&pool).await?;
        pool.execute(change).await?;
        assert!(revision(&pool).await? > before, "{change}");
    }
    Ok(())
}
