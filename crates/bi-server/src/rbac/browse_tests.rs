use super::*;
use crate::rbac::{authors_questions, writes_sql};
use crate::test_support::{TestResult, fixtures as fx, state};
use bi_store::models::Role;

async fn viewer(pool: &SqlitePool) -> TestResult<User> {
    Ok(fx::user(pool, "reader@example.test", "Reader", Role::Viewer).await?)
}

async fn grant(pool: &SqlitePool, user: &User, id: i64) -> TestResult<()> {
    sqlx::query("INSERT INTO role_projects(role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(user.role_id)
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

async fn select(pool: &SqlitePool, user: &User, id: i64) -> TestResult<()> {
    grant(pool, user, id).await?;
    sqlx::query("INSERT INTO field_sources(project_id, source_revision) VALUES (?, 7)")
        .bind(id)
        .execute(pool)
        .await?;
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, 'selected', ?)")
        .bind(user.role_id)
        .bind(id)
        .bind(r#"[{"name":"orders","columns":[{"name":"city","column_type":"varchar(80)"}]}]"#)
        .execute(pool)
        .await?;
    Ok(())
}

async fn denied(pool: &SqlitePool, user: &User, id: i64) {
    assert!(matches!(
        load(pool, user, id).await,
        Err(AppError::Forbidden)
    ));
}

#[tokio::test]
async fn discover_only_valid_selections_without_authoring() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let pool = &state.pool;
    let user = viewer(pool).await?;
    let id = fx::project(pool, "sales", true).await.id;
    let second = fx::project(pool, "other", true).await.id;
    let off = fx::project(pool, "off", false).await.id;
    let bad = fx::project(pool, "bad", true).await.id;
    for project in [second, off, bad, id] {
        select(pool, &user, project).await?;
    }
    sqlx::query("UPDATE role_field_scopes SET selection_json = '[{}]' WHERE project_id = ?")
        .bind(bad)
        .execute(pool)
        .await?;
    assert_eq!(selected_projects(pool, &user).await?, vec![id, second]);
    denied(pool, &user, off).await;
    denied(pool, &user, bad).await;
    sqlx::query("UPDATE role_field_scopes SET selection_json = ? WHERE project_id = ?")
        .bind(r#"[["orders",[{"name":"city","column_type":"varchar(80)"}]]]"#)
        .bind(bad)
        .execute(pool)
        .await?;
    denied(pool, &user, bad).await;
    assert_eq!(selected_projects(pool, &user).await?, vec![id, second]);
    let (project, scope) = load(pool, &user, id).await?;
    assert_eq!(project.id, id);
    let BrowseScope::Selected(selection) = scope else {
        panic!("expected selected")
    };
    assert_eq!((selection.project_id, selection.source_revision), (id, 7));
    assert_eq!(selection.tables[0].columns[0].name, "city");
    let perms = permissions::for_user(pool, user.id).await?;
    assert!(!authors_questions(user.role, &perms, id));
    assert!(!writes_sql(user.role, &perms, id));
    sqlx::query("DELETE FROM role_projects WHERE project_id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    denied(pool, &user, id).await;
    assert_eq!(selected_projects(pool, &user).await?, vec![second]);
    Ok(())
}

#[tokio::test]
async fn legacy_and_all_survive_but_only_mysql_can_be_selected() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let pool = &state.pool;
    let user = viewer(pool).await?;
    for kind in ["postgres", "sqlite", "mysql"] {
        let id = fx::project(pool, kind, true).await.id;
        sqlx::query("UPDATE projects SET kind = ? WHERE id = ?")
            .bind(kind)
            .bind(id)
            .execute(pool)
            .await?;
        denied(pool, &user, id).await;
        grant(pool, &user, id).await?;
        assert!(matches!(load(pool, &user, id).await?.1, BrowseScope::Full));
        sqlx::query("DELETE FROM role_projects WHERE project_id = ?")
            .bind(id)
            .execute(pool)
            .await?;
        select(pool, &user, id).await?;
        if kind != "mysql" {
            denied(pool, &user, id).await;
            assert!(selected_projects(pool, &user).await?.is_empty());
        }
        sqlx::query(
            "UPDATE role_field_scopes SET mode = 'all', selection_json = NULL WHERE project_id = ?",
        )
        .bind(id)
        .execute(pool)
        .await?;
        assert!(matches!(load(pool, &user, id).await?.1, BrowseScope::Full));
        assert!(selected_projects(pool, &user).await?.is_empty());
        sqlx::query("DELETE FROM role_field_scopes WHERE project_id = ?")
            .bind(id)
            .execute(pool)
            .await?;
        denied(pool, &user, id).await;
    }
    Ok(())
}

#[tokio::test]
async fn admin_keeps_legacy_errors_and_cannot_bypass_suspension() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let pool = &state.pool;
    let admin = fx::user(pool, "admin@example.test", "Admin", Role::Admin).await?;
    let user = viewer(pool).await?;
    let off = fx::project(pool, "off", false).await.id;
    grant(pool, &user, off).await?;
    denied(pool, &user, off).await;
    denied(pool, &user, 999).await;
    assert!(matches!(
        load(pool, &admin, off).await,
        Err(AppError::ProjectInactive)
    ));
    assert!(matches!(
        load(pool, &admin, 999).await,
        Err(AppError::Store(StoreError::NotFound))
    ));
    let id = fx::project(pool, "sales", true).await.id;
    select(pool, &user, id).await?;
    assert!(matches!(load(pool, &admin, id).await?.1, BrowseScope::Full));
    sqlx::query("UPDATE field_sources SET suspended = 1 WHERE project_id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    denied(pool, &admin, id).await;
    denied(pool, &user, id).await;
    assert!(selected_projects(pool, &user).await?.is_empty());
    Ok(())
}

#[tokio::test]
async fn stale_account_cannot_use_either_entry_point() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let pool = &state.pool;
    let user = viewer(pool).await?;
    let id = fx::project(pool, "sales", true).await.id;
    select(pool, &user, id).await?;
    let mut tx = pool.begin().await?;
    assert!(matches!(
        resolve(&mut tx, &user, id).await?,
        BrowseScope::Selected(_)
    ));
    tx.commit().await?;
    for stale in [
        User {
            role: Role::Admin,
            ..user.clone()
        },
        User {
            role_id: user.role_id + 1,
            ..user.clone()
        },
        User {
            is_active: false,
            ..user.clone()
        },
    ] {
        denied(pool, &stale, id).await;
        assert!(matches!(
            selected_projects(pool, &stale).await,
            Err(AppError::Forbidden)
        ));
    }
    sqlx::query("UPDATE users SET is_active = 0 WHERE id = ?")
        .bind(user.id)
        .execute(pool)
        .await?;
    denied(pool, &user, id).await;
    assert!(matches!(
        selected_projects(pool, &user).await,
        Err(AppError::Forbidden)
    ));
    Ok(())
}
