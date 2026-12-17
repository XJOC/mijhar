mod common;

use bi_store::StoreError;
use bi_store::models::ChartType;
use bi_store::repos::permissions::content::dependencies;
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::widgets;
use common::TestResult;
use sqlx::{Executor, SqlitePool};

const SETUP: &str = "
INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES
 (1,'A','a','a','A_URL'),(2,'B','b','b','B_URL');
INSERT INTO folders(id,name) VALUES(1,'Restricted'),(2,'Wide');
INSERT INTO dashboards_all(id,folder_id,title) VALUES(1,1,'First'),(2,2,'Second');
INSERT INTO field_sources VALUES(1,1,0);
INSERT INTO role_projects(role_id,project_id) SELECT id,1 FROM roles WHERE is_admin=0;
INSERT INTO role_field_scopes SELECT role_id,1,'all',NULL FROM role_projects WHERE project_id=1;
";

async fn revision(pool: &SqlitePool) -> TestResult<i64> {
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id=1")
            .fetch_one(pool)
            .await?,
    )
}

fn input() -> QuestionInput {
    QuestionInput {
        folder_id: 1,
        project_id: 1,
        title: "Original".into(),
        chart_type: ChartType::Table,
        sql_query: "SELECT 1".into(),
        builder: None,
        rows_sql: None,
        visual_config: Default::default(),
        filters: Vec::new(),
    }
}

#[tokio::test]
async fn waiting_create_rejects_revoked_and_restored_scope() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    let stamp = revision(&pool).await?;
    let mut writer = pool.begin_with("BEGIN IMMEDIATE").await?;
    writer.execute("DELETE FROM role_field_scopes WHERE project_id=1;
        INSERT INTO role_field_scopes SELECT role_id,1,'all',NULL FROM role_projects WHERE project_id=1;").await?;
    let draft = input();
    let (created, committed) = tokio::join!(
        biased;
        questions::create_at(&pool, &draft, stamp),
        writer.commit()
    );
    committed?;
    assert!(matches!(created, Err(StoreError::Conflict)));
    assert!(questions::list(&pool, &[1]).await?.is_empty());
    questions::create_at(&pool, &draft, revision(&pool).await?).await?;
    Ok(())
}

#[tokio::test]
async fn a_new_placement_prevents_a_stale_edit_from_widening_access() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    let mut draft = input();
    let id = questions::create(&pool, &draft).await?.id;
    let place = "INSERT INTO widgets(dashboard_id,question_id) VALUES(?,?)";
    sqlx::query(place).bind(1).bind(id).execute(&pool).await?;
    draft.title = "Reviewed".into();
    let (_, cards) = questions::update_at(&pool, id, &draft, revision(&pool).await?).await?;
    assert_eq!(cards.len(), 1);
    let stamp = revision(&pool).await?;
    sqlx::query(place).bind(2).bind(id).execute(&pool).await?;
    draft.project_id = 2;
    draft.folder_id = 2;
    draft.sql_query = "SELECT 2".into();
    assert!(matches!(
        questions::update_at(&pool, id, &draft, stamp).await,
        Err(StoreError::Conflict)
    ));
    let saved = questions::get(&pool, id).await?;
    assert_eq!((saved.folder_id, saved.project_id), (1, 1));
    assert_eq!(saved.sql_query, "SELECT 1");
    assert!(questions::list(&pool, &[2]).await?.is_empty());
    let protected = dependencies(&pool).await?;
    assert!(protected.questions[&id].contains(&1));
    for board in [1, 2] {
        assert!(protected.dashboards[&board].contains(&1));
        let cards = widgets::list(&pool, board).await?;
        assert_eq!(cards.len(), 1);
        assert_eq!(cards[0].project_id, Some(1));
        assert_eq!(cards[0].question.as_ref().unwrap().id, id);
    }
    Ok(())
}

#[tokio::test]
async fn new_public_lock_keeps_a_private_card_out_of_the_destination_folder() -> TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    pool.execute(SETUP).await?;
    pool.execute("INSERT INTO users(id,email) VALUES(1,'test@example.test')")
        .await?;
    let card = common::card(&pool, 1, None, 2).await?;
    let stamp = revision(&pool).await?;
    pool.execute(
        "INSERT INTO public_links(dashboard_id,token_hash,created_by)
        VALUES(1,printf('%064d',1),1)",
    )
    .await?;
    assert!(matches!(
        questions::save_card_at(&pool, card, 2, &[], stamp).await,
        Err(StoreError::Conflict)
    ));
    assert!(widgets::get(&pool, card).await?.widget.question.is_none());
    assert!(questions::list(&pool, &[2]).await?.is_empty());
    pool.execute("DELETE FROM public_links WHERE dashboard_id=1")
        .await?;
    questions::save_card_at(&pool, card, 2, &[], revision(&pool).await?).await?;
    assert_eq!(questions::list(&pool, &[2]).await?.len(), 1);
    Ok(())
}
