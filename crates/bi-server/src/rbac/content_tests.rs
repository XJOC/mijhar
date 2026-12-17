use super::*;
use crate::rbac::FolderAccess;
use crate::routes::access::grants_and_folders;
use crate::test_support::{TestResult, fixtures as fx, state};
use bi_store::models::User;
use bi_store::repos::{folders, permissions};

async fn access_for(pool: &SqlitePool, user: &User) -> Result<ContentAccess, AppError> {
    let (perms, _) = grants_and_folders(pool, user.role, user.id).await?;
    ContentAccess::load(pool, user.role, &perms).await
}

async fn protect(pool: &SqlitePool, project: i64) -> TestResult<()> {
    sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
        .bind(project)
        .execute(pool)
        .await?;
    Ok(())
}

async fn grant(pool: &SqlitePool, role: i64, project: i64, selected: bool) -> TestResult<()> {
    sqlx::query("INSERT INTO role_projects (role_id, project_id, builder_only) VALUES (?, ?, 1)")
        .bind(role)
        .bind(project)
        .execute(pool)
        .await?;
    let (mode, selection) = if selected {
        (
            "selected",
            Some(r#"[{"name":"orders","columns":["total"]}]"#),
        )
    } else {
        ("all", None)
    };
    sqlx::query("INSERT INTO role_field_scopes VALUES (?, ?, ?, ?)")
        .bind(role)
        .bind(project)
        .bind(mode)
        .bind(selection)
        .execute(pool)
        .await?;
    Ok(())
}

#[tokio::test]
async fn folder_and_all_fields_are_independent() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let pool = &state.pool;
    let viewer = fx::user(pool, "reader@example.test", "Reader", Role::Viewer).await?;
    let folder = fx::folder(pool, "Reports", 0).await.id;
    let project = fx::project(pool, "orders", true).await.id;
    let board = fx::dashboard(pool, folder, "Orders").await.id;
    let card = fx::sql_widget(pool, board, project, "SELECT 1").await;
    let question: i64 = sqlx::query_scalar("SELECT question_id FROM widgets WHERE id = ?")
        .bind(card.id)
        .fetch_one(pool)
        .await?;
    let tree = folders::tree(pool).await?;
    let legacy = access_for(pool, &viewer).await?;
    assert!(legacy.question(question) && legacy.dashboard(board));
    assert!(!legacy.questions.contains_key(&question) && !legacy.protected_dashboard(board));
    assert!(unprotected_dashboard(pool, board).await?);

    protect(pool, project).await?;
    for (scope, allowed) in [("none", false), ("selected", false), ("all", true)] {
        match scope {
            "selected" => grant(pool, viewer.role_id, project, true).await?,
            "all" => {
                sqlx::query("UPDATE role_field_scopes SET mode = 'all', selection_json = NULL WHERE role_id = ? AND project_id = ?")
                    .bind(viewer.role_id).bind(project).execute(pool).await?;
            }
            _ => {}
        }
        let mut perms = permissions::for_user(pool, viewer.id).await?;
        let access = ContentAccess::load(pool, viewer.role, &perms).await?;
        assert!(!FolderAccess::new(viewer.role, &perms, &tree).sees(folder));
        assert_eq!(access.question(question), allowed, "{scope}");
        assert_eq!(access.dashboard(board), allowed, "{scope}");
        assert_eq!(access.questions.get(&question), Some(&allowed));
        assert!(access.protected_dashboard(board));
        assert!(!unprotected_dashboard(pool, board).await?);
        perms.folders.push(folder);
        assert!(FolderAccess::new(viewer.role, &perms, &tree).sees(folder));
        let access = ContentAccess::load(pool, viewer.role, &perms).await?;
        assert_eq!(access.dashboard(board), allowed, "{scope}");
        assert_eq!(access.question(question), allowed, "{scope}");
    }
    Ok(())
}

#[tokio::test]
async fn second_source_requires_all_and_suspension_denies_even_admin() -> TestResult<()> {
    let (_dir, state) = state().await?;
    let pool = &state.pool;
    let viewer = fx::user(pool, "reader@example.test", "Reader", Role::Viewer).await?;
    let admin = fx::user(pool, "admin@example.test", "Admin", Role::Admin).await?;
    let folder = fx::folder(pool, "Reports", 0).await.id;
    let first = fx::project(pool, "orders", true).await.id;
    let second = fx::project(pool, "cities", true).await.id;
    let filter = fx::values_filter("city", second, "SELECT 2");
    let board = fx::dashboard_with_filters(pool, folder, vec![filter])
        .await
        .id;
    let card = fx::sql_widget(pool, board, first, "SELECT 1").await;
    let question: i64 = sqlx::query_scalar("SELECT question_id FROM widgets WHERE id = ?")
        .bind(card.id)
        .fetch_one(pool)
        .await?;
    protect(pool, first).await?;
    protect(pool, second).await?;
    grant(pool, viewer.role_id, first, false).await?;
    let partial = access_for(pool, &viewer).await?;
    assert!(partial.question(question));
    assert!(!partial.dashboard(board));
    grant(pool, viewer.role_id, second, false).await?;
    for suspended in [false, true] {
        sqlx::query("UPDATE field_sources SET suspended = ? WHERE project_id = ?")
            .bind(suspended)
            .bind(second)
            .execute(pool)
            .await?;
        for user in [&viewer, &admin] {
            let access = access_for(pool, user).await?;
            assert!(access.question(question));
            assert_eq!(access.dashboard(board), !suspended);
            assert!(access.protected_dashboard(board));
        }
        assert!(!unprotected_dashboard(pool, board).await?);
    }
    Ok(())
}

#[tokio::test]
async fn inactive_protected_source_hides_dependent_content_even_with_all_fields() -> TestResult<()>
{
    let (_dir, state) = state().await?;
    let pool = &state.pool;
    let viewer = fx::user(pool, "reader@example.test", "Reader", Role::Viewer).await?;
    let folder = fx::folder(pool, "Reports", 0).await.id;
    let orders = fx::project(pool, "orders", true).await.id;
    let cities = fx::project(pool, "cities", true).await.id;
    let filter = fx::values_filter("city", cities, "SELECT 2");
    let board = fx::dashboard_with_filters(pool, folder, vec![filter])
        .await
        .id;
    let card = fx::sql_widget(pool, board, orders, "SELECT 1").await;
    let question: i64 = sqlx::query_scalar("SELECT question_id FROM widgets WHERE id = ?")
        .bind(card.id)
        .fetch_one(pool)
        .await?;
    for project in [orders, cities] {
        protect(pool, project).await?;
        grant(pool, viewer.role_id, project, false).await?;
    }

    for (project, active) in [
        (cities, false),
        (cities, true),
        (orders, false),
        (orders, true),
    ] {
        sqlx::query("UPDATE projects SET is_active = ? WHERE id = ?")
            .bind(active)
            .bind(project)
            .execute(pool)
            .await?;
        let access = access_for(pool, &viewer).await?;
        assert_eq!(access.question(question), project == cities || active);
        assert_eq!(access.dashboard(board), active);
        assert!(access.protected_dashboard(board));
        assert!(!unprotected_dashboard(pool, board).await?);
    }
    Ok(())
}

#[test]
fn unknown_dependencies_and_missing_source_state_deny_even_admin() {
    let perms = UserPermissions::default();
    for role in [Role::Viewer, Role::Admin] {
        let decisions = decide(
            BTreeMap::from([(1, BTreeSet::new()), (2, BTreeSet::from([7]))]),
            &allowed_sources(role, &perms),
        );
        assert_eq!(decisions, BTreeMap::from([(1, false), (2, false)]));
    }
}
