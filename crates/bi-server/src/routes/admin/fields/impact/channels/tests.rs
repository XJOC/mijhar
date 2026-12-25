use super::*;
use crate::routes::admin::fields::snapshot;
use sqlx::Executor;

const SETUP: &str = r#"
INSERT INTO projects(id,name,slug,db_name,env_url_key) VALUES
 (1,'A','a','a','A_URL'),(2,'B','b','b','B_URL');
INSERT INTO folders(id,name) VALUES(1,'Reports');
INSERT INTO roles(id,name) VALUES(10,'Cross'),(11,'Independent'),(12,'Both');
INSERT INTO role_folders(role_id,folder_id,can_build) VALUES(10,1,1),(11,1,1),(12,1,1);
INSERT INTO role_projects(role_id,project_id) VALUES(10,1),(10,2),(11,2),(12,1);
INSERT INTO users(id,email) VALUES(1,'a@example.test'),(2,'b@example.test'),(3,'c@example.test');
INSERT INTO user_roles VALUES(1,10),(2,11),(3,12);
UPDATE roles SET assistant_policy=json_object('project_id',CASE WHEN id=12 THEN 1 ELSE 2 END,
 'folder_id',1,'table','orders','fields',json('[{"label":"Total","column":"amount","operation":"sum"}]'))
 WHERE id IN (10,11,12);
INSERT INTO sessions(id,user_id,expires_at,assistant_hash,assistant_scope,assistant_until,
 assistant_review,assistant_review_until)
 SELECT 'private-'||user_id,user_id,'2099-01-01','secret-'||user_id,
 json_object('role_id',role_id,'link','private','fields',json('[0]'),'policy_hash','sample'),
 4000000000,'private-review',4000000000 FROM user_roles;
"#;

async fn preview(
    conn: &mut SqliteConnection,
    plan: &Plan,
    deps: &Dependencies,
) -> (Vec<ImpactItem>, [u8; 32]) {
    let mut items = Vec::new();
    let mut hash = Sha256::new();
    append(conn, plan, deps, &mut items, &mut hash)
        .await
        .unwrap();
    (items, hash.finalize().into())
}

async fn setup() -> (
    tempfile::TempDir,
    sqlx::Transaction<'static, sqlx::Sqlite>,
    Plan,
) {
    let dir = tempfile::tempdir().unwrap();
    let pool = bi_store::db::open(&dir.path().join("test.sqlite"))
        .await
        .unwrap();
    let mut conn = pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
    conn.execute(SETUP).await.unwrap();
    let before = snapshot::load(&mut conn, 1).await.unwrap();
    let after = before.roles.iter().map(|r| r.grant.clone()).collect();
    (
        dir,
        conn,
        Plan {
            before,
            after,
            fingerprint: [0; 32],
        },
    )
}

#[tokio::test]
async fn matches_trigger_union_once_and_keeps_independent_link() {
    let (_dir, mut conn, mut plan) = setup().await;
    let deps = Dependencies::default();
    let (initial, _) = preview(&mut conn, &plan, &deps).await;
    assert_eq!(
        initial
            .iter()
            .filter(|i| i.kind == "assistant" && i.effect == "revoke")
            .map(|i| i.role_id)
            .collect::<Vec<_>>(),
        [Some(12)]
    );
    assert!(
        initial
            .iter()
            .any(|i| i.kind == "policy" && i.role_id == Some(12) && i.effect == "keep")
    );
    for g in &mut plan.after {
        if matches!(g.role_id, 10 | 12) {
            g.builder_only = Some(true);
        }
    }
    let (items, stamp) = preview(&mut conn, &plan, &deps).await;
    let revoked = items
        .iter()
        .filter(|i| i.kind == "assistant" && i.effect == "revoke")
        .map(|i| (i.role_id, i.count))
        .collect::<Vec<_>>();
    assert!(
        items
            .iter()
            .any(|i| i.kind == "policy" && i.role_id == Some(12) && i.effect == "revoke")
    );
    assert_eq!(revoked, [(Some(10), 1), (Some(12), 1)]);
    assert_eq!(
        items
            .iter()
            .filter(|i| i.kind == "review" && i.effect == "revoke")
            .map(|i| i.count)
            .sum::<i64>(),
        3
    );
    assert!(items.iter().all(|i| i.title.is_empty()));
    conn.execute("UPDATE sessions SET assistant_hash='replacement' WHERE user_id=1")
        .await
        .unwrap();
    assert_ne!(stamp, preview(&mut conn, &plan, &deps).await.1);
    conn.execute(
        "INSERT INTO field_sources VALUES(1,1,0);
 UPDATE role_projects SET builder_only=1 WHERE project_id=1;
 INSERT INTO role_field_scopes VALUES(10,1,'all',NULL),(12,1,'all',NULL)",
    )
    .await
    .unwrap();
    let remaining: Vec<i64> =
        sqlx::query_scalar("SELECT user_id FROM sessions WHERE assistant_hash IS NOT NULL")
            .fetch_all(&mut *conn)
            .await
            .unwrap();
    assert_eq!(remaining, [2]);
}

#[tokio::test]
async fn recipients_change_stamp_without_duplicating_channels() {
    let (_dir, mut conn, plan) = setup().await;
    conn.execute("INSERT INTO dashboards_all(id,folder_id,title) VALUES(1,1,'Board');
 INSERT INTO public_links(dashboard_id,token_hash,created_by) VALUES(1,printf('%064d',1),1);
 INSERT INTO report_schedules(id,dashboard_id,name,cadence,hour,created_by) VALUES(1,1,'Private','daily',1,1);
 INSERT INTO report_recipients(schedule_id,user_id) VALUES(1,1),(1,2)").await.unwrap();
    let mut deps = Dependencies::default();
    deps.dashboards.insert(1, Default::default());
    let (items, stamp) = preview(&mut conn, &plan, &deps).await;
    for (kind, title) in [("schedule", "Private"), ("link", "Board")] {
        let named: Vec<_> = items
            .iter()
            .filter(|i| i.kind == kind)
            .map(|i| i.title.as_str())
            .collect();
        assert_eq!(named, [title]);
    }
    conn.execute("UPDATE report_recipients SET user_id=3 WHERE user_id=2")
        .await
        .unwrap();
    assert_ne!(stamp, preview(&mut conn, &plan, &deps).await.1);
}

#[tokio::test]
async fn counts_only_pending_live_reviews_on_independent_session() {
    let (_dir, mut conn, plan) = setup().await;
    conn.execute(
        r#"UPDATE sessions SET assistant_review_until=0,
        edit_reviews_json='[{"expires_at":4000000000,"applied":false},
        {"expires_at":4000000000,"applied":true},{"expires_at":1,"applied":false}]'
        WHERE user_id=2;
        UPDATE sessions SET assistant_until=0 WHERE user_id=1"#,
    )
    .await
    .unwrap();
    let (items, _) = preview(&mut conn, &plan, &Dependencies::default()).await;
    assert!(
        !items
            .iter()
            .any(|i| i.role_id == Some(10) && i.kind == "assistant")
    );
    assert!(items.iter().any(|i| i.role_id == Some(11)
        && i.kind == "review"
        && i.effect == "revoke"
        && i.count == 1));
    assert!(
        items
            .iter()
            .any(|i| i.role_id == Some(11) && i.kind == "assistant" && i.effect == "keep")
    );
}

#[tokio::test]
async fn paused_alert_stops_only_if_work_remains() {
    let (_dir, mut conn, plan) = setup().await;
    conn.execute(
        "INSERT INTO dashboards_all(id,folder_id,title) VALUES(1,1,'Board');
        INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query)
        VALUES(1,1,1,'Shared','table','SELECT 1');
        INSERT INTO widgets(id,dashboard_id,question_id) VALUES(1,1,1);
        INSERT INTO alerts(widget_id,name,op,frequency,paused_at,created_by)
        VALUES(1,'Private','rows','hourly','paused',1)",
    )
    .await
    .unwrap();
    let deps = bi_store::repos::permissions::content::dependencies_with_in(&mut conn, 1)
        .await
        .unwrap();
    let (items, stamp) = preview(&mut conn, &plan, &deps).await;
    assert!(
        items
            .iter()
            .any(|i| i.kind == "alert" && i.effect == "keep" && i.title == "Private")
    );
    conn.execute("UPDATE alerts SET retry_attempt=1")
        .await
        .unwrap();
    let (items, next) = preview(&mut conn, &plan, &deps).await;
    assert_ne!(stamp, next);
    assert!(
        items
            .iter()
            .any(|i| i.kind == "alert" && i.effect == "stop")
    );
}

#[tokio::test]
async fn unchanged_protected_grants_leave_reviews_alone() {
    let (_dir, mut conn, mut plan) = setup().await;
    conn.execute(
        "INSERT INTO field_sources VALUES(1,1,0);
        INSERT INTO role_field_scopes VALUES(10,1,'all',NULL),(12,1,'all',NULL)",
    )
    .await
    .unwrap();
    plan.before = snapshot::load(&mut conn, 1).await.unwrap();
    let (items, _) = preview(&mut conn, &plan, &Dependencies::default()).await;
    assert!(items.is_empty());
}
