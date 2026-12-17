mod common;
mod role_common;

use bi_store::StoreError;
use bi_store::repos::roles::{self, RoleInput};
use role_common::{build, role, see};
use sqlx::SqlitePool;

const SELECTION: &str = r#"[ { "table": "orders", "columns": ["city"] } ]"#;

async fn protect(pool: &SqlitePool, project: i64, suspended: bool) -> common::TestResult<()> {
    sqlx::query("INSERT INTO field_sources VALUES (?, 1, ?)")
        .bind(project)
        .bind(suspended)
        .execute(pool)
        .await?;
    Ok(())
}

#[tokio::test]
async fn rename_preserves_selected_fields_verbatim() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let project = common::project(&pool, "orders").await?.id;
    let mut input = role("before", vec![], &[project]);
    input.grants.databases[0].builder_only = true;
    let id = roles::create(&pool, &input).await?.id;
    protect(&pool, project, false).await?;
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'selected', ?)")
        .bind(id)
        .bind(project)
        .bind(SELECTION)
        .execute(&pool)
        .await?;
    let before = revision(&pool).await?;
    let mut upgrade = input.clone();
    upgrade.grants.databases[0].builder_only = false;
    rejected(&pool, id, &upgrade).await?;
    input.name = "after".into();
    let saved = roles::update(&pool, id, &input).await?;
    assert_eq!(revision(&pool).await?, before);
    assert_eq!(saved.name, input.name);
    assert_eq!(saved.grants, input.grants);
    let selection: Option<String> = sqlx::query_scalar(
        "SELECT selection_json FROM role_field_scopes WHERE role_id = ? AND project_id = ? AND mode = 'selected'",
    )
    .bind(id)
    .bind(project)
    .fetch_optional(&pool)
    .await?;
    assert_eq!(selection.as_deref(), Some(SELECTION));
    Ok(())
}

async fn revision(pool: &SqlitePool) -> common::TestResult<i64> {
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
            .fetch_one(pool)
            .await?,
    )
}

async fn rejected(pool: &SqlitePool, id: i64, input: &RoleInput) -> common::TestResult<()> {
    let original = roles::get(pool, id).await?;
    let before = revision(pool).await?;
    assert!(matches!(
        roles::update(pool, id, input).await,
        Err(StoreError::Conflict)
    ));
    assert_eq!(roles::get(pool, id).await?, original);
    assert_eq!(revision(pool).await?, before);
    Ok(())
}

#[tokio::test]
async fn suspended_all_survives_ordinary_edits_and_cannot_be_dropped_or_reduced()
-> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let protected = common::project(&pool, "protected").await?.id;
    let ordinary = common::project(&pool, "ordinary").await?.id;
    let folder = common::folder(&pool, "reports").await?.id;
    let input = role("before", vec![see(folder)], &[protected, ordinary]);
    let id = roles::create(&pool, &input).await?.id;
    protect(&pool, protected, true).await?;
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'all', NULL)")
        .bind(id)
        .bind(protected)
        .execute(&pool)
        .await?;
    for action in ["DELETE", "UPDATE"] {
        let sql = format!(
            "CREATE TRIGGER forbid_{action} BEFORE {action} ON role_projects
            WHEN OLD.project_id = {protected} BEGIN SELECT RAISE(ABORT, 'grant touched'); END"
        );
        sqlx::query(sqlx::AssertSqlSafe(sql)).execute(&pool).await?;
    }
    let mut edit = role("after", vec![build(folder)], &[]);
    rejected(&pool, id, &edit).await?;
    edit.grants.databases = input.grants.databases;
    edit.grants.databases[0].builder_only = true;
    rejected(&pool, id, &edit).await?;
    edit.grants.databases[0].builder_only = false;
    edit.grants.databases[1].builder_only = true;
    let before = revision(&pool).await?;
    assert_eq!(roles::update(&pool, id, &edit).await?.grants, edit.grants);
    assert_eq!(revision(&pool).await?, before + 1);
    edit.grants.databases.pop();
    assert_eq!(roles::update(&pool, id, &edit).await?.grants, edit.grants);
    assert_eq!(revision(&pool).await?, before + 2);
    let all: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM role_field_scopes WHERE role_id = ? AND project_id = ? AND mode = 'all' AND selection_json IS NULL)",
    ).bind(id).bind(protected).fetch_one(&pool).await?;
    assert!(all);
    Ok(())
}

#[tokio::test]
async fn no_grants_are_implied_by_folders_or_allowed_on_marked_sources() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let folder = common::folder(&pool, "reports").await?.id;
    let active = common::project(&pool, "active").await?.id;
    let suspended = common::project(&pool, "suspended").await?.id;
    protect(&pool, active, false).await?;
    protect(&pool, suspended, true).await?;
    let start = revision(&pool).await?;
    let mut input = role("empty", vec![], &[]);
    let empty = roles::create(&pool, &input).await?;
    assert_eq!(empty.grants, input.grants);
    assert_eq!(revision(&pool).await?, start + 1);
    input.grants.folders.push(see(folder));
    assert_eq!(
        roles::update(&pool, empty.id, &input).await?.grants,
        input.grants
    );
    assert_eq!(revision(&pool).await?, start + 2);
    let original = roles::list(&pool).await?;
    for project in [active, suspended] {
        let mut attempt = role("changed", vec![build(folder)], &[project]);
        for level in [false, true] {
            attempt.grants.databases[0].builder_only = level;
            assert!(matches!(
                roles::create(&pool, &attempt).await,
                Err(StoreError::Conflict)
            ));
            assert_eq!(roles::list(&pool).await?, original);
            rejected(&pool, empty.id, &attempt).await?;
        }
    }
    assert_eq!(revision(&pool).await?, start + 2);
    roles::delete(&pool, empty.id).await?;
    assert_eq!(revision(&pool).await?, start + 3);
    Ok(())
}

#[tokio::test]
async fn missing_scope_does_not_make_a_marked_source_editable() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let project = common::project(&pool, "marked").await?.id;
    let input = role("before", vec![], &[project]);
    let id = roles::create(&pool, &input).await?.id;
    protect(&pool, project, false).await?;
    assert!(matches!(
        roles::admin::list(&pool).await,
        Err(StoreError::Conflict)
    ));
    rejected(&pool, id, &role("after", vec![], &[])).await?;
    roles::update(&pool, id, &input).await?;
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM role_field_scopes")
        .fetch_one(&pool)
        .await?;
    assert_eq!(count, 0);
    Ok(())
}

#[tokio::test]
async fn recreating_the_empty_viewer_advances_the_review_revision() -> common::TestResult<()> {
    let (_dir, pool) = common::fresh_db().await?;
    let viewer = common::role_id(&pool, "مشاهد").await?;
    roles::delete(&pool, viewer).await?;
    let before = revision(&pool).await?;
    let account = bi_store::repos::users::create_from_sign_in(
        &pool,
        "viewer@example.invalid",
        "Viewer",
        "https://issuer.invalid",
        "subject",
    )
    .await?;
    assert!(account.is_some());
    assert_eq!(revision(&pool).await?, before + 1);
    Ok(())
}

async fn admin_stamp(
    pool: &SqlitePool,
) -> common::TestResult<bi_store::repos::sessions::AdminStamp> {
    let access = bi_store::repos::sessions::find_active_access(pool, "editor")
        .await?
        .ok_or("inactive")?;
    access
        .admin_stamp("editor".into())
        .ok_or_else(|| "not an admin".into())
}

async fn setup_scope_switch(pool: &SqlitePool) -> common::TestResult<(i64, i64, RoleInput)> {
    use bi_store::repos::{sessions, users};
    use std::time::Duration;

    let user = users::create_admin(pool, "admin@example.invalid", "Editor").await?;
    let expiry = sqlx::types::chrono::Utc::now().naive_utc() + Duration::from_secs(3600);
    sessions::create(pool, "editor", user.id, expiry).await?;
    let project = common::project(pool, "marked").await?.id;
    let mut original = role("Before", vec![], &[project]);
    original.grants.databases[0].builder_only = true;
    let id = roles::create(pool, &original).await?.id;
    protect(pool, project, false).await?;
    Ok((id, project, original))
}

#[tokio::test]
async fn scope_switch_invalidates_both_waiting_and_freshly_submitted_old_forms()
-> common::TestResult<()> {
    use bi_store::repos::roles::admin;
    use std::time::Duration;
    let (_dir, pool) = common::fresh_db().await?;
    let (id, project, original) = setup_scope_switch(&pool).await?;
    let fields = |scope: &str| {
        serde_json::from_value::<admin::Fields>(serde_json::json!({
            "name":"After","folders":[],"databases":[{"project_id":project,"builder_only":true,"field_scope":scope}]
        }))
    };
    let stamp = admin_stamp(&pool).await?;
    assert!(matches!(
        admin::save(&pool, Some(id), fields("all")?, &stamp).await,
        Err(StoreError::Conflict)
    ));
    sqlx::query("INSERT INTO role_field_scopes VALUES (?,?,'all',NULL)")
        .bind(id)
        .bind(project)
        .execute(&pool)
        .await?;
    for (old, new) in [("all", "selected"), ("selected", "all")] {
        let stamp = admin_stamp(&pool).await?;
        let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
        sqlx::query("UPDATE role_field_scopes SET mode=?,selection_json=? WHERE role_id=?")
            .bind(new)
            .bind((new == "selected").then_some(SELECTION))
            .bind(id)
            .execute(&mut *tx)
            .await?;
        let mut pending = std::pin::pin!(admin::save(&pool, Some(id), fields(old)?, &stamp));
        tokio::select! {
            _ = &mut pending => panic!("save bypassed the writer"),
            _ = tokio::time::sleep(Duration::from_millis(50)) => {}
        }
        tx.commit().await?;
        assert!(matches!(pending.await, Err(StoreError::Conflict)));
        let fresh = admin_stamp(&pool).await?;
        assert!(matches!(
            admin::save(&pool, Some(id), fields(old)?, &fresh).await,
            Err(StoreError::Conflict)
        ));
        assert_eq!(roles::get(&pool, id).await?.name, "Before");
        let saved = admin::save(&pool, Some(id), fields(new)?, &fresh).await?;
        assert!(!saved.changed_access);
        if new == "selected" {
            saved.read(&pool, &fresh).await?;
            roles::update(&pool, id, &original).await?;
        } else {
            // The other writer wins the rename before the response is read.
            roles::update(&pool, id, &original).await?;
            assert!(matches!(
                saved.read(&pool, &fresh).await,
                Err(StoreError::Conflict)
            ));
        }
    }
    Ok(())
}
