use super::*;
use bi_store::repos::permissions::selection;

pub(super) fn changes(plan: &Plan) -> Result<i64, AppError> {
    let before = &plan.before;
    let legacy = before.state == State::Legacy;
    check(before.roles.len() == plan.after.len())?;
    let mut count = i64::from(before.state != State::Protected);
    for (role, new) in before.roles.iter().zip(&plan.after) {
        let old = &role.grant;
        check(role.id == new.role_id && old.role_id == role.id)?;
        if legacy && new.mode != Mode::None {
            check(
                old.mode == Mode::All
                    && old.builder_only.is_some()
                    && (new.builder_only != Some(false) || old.builder_only == Some(false)),
            )?;
        }
        match new.mode {
            Mode::None => check(new.builder_only.is_none() && new.tables.is_empty())?,
            Mode::All => check(new.builder_only.is_some() && new.tables.is_empty())?,
            Mode::Selected => {
                check(new.builder_only == Some(true))?;
                selection::validate(&new.tables)?;
            }
        }
        if old != new || (legacy && new.mode != Mode::None) {
            count += 1;
        }
    }
    Ok(count)
}

pub(super) async fn write(conn: &mut SqliteConnection, plan: &Plan) -> Result<(), AppError> {
    let project = plan.before.project.id;
    let legacy = plan.before.state == State::Legacy;
    for (role, new) in plan.before.roles.iter().zip(&plan.after) {
        let old = &role.grant;
        if new == old && (!legacy || new.mode == Mode::None) {
            continue;
        }
        let scope = legacy || old.mode != new.mode || old.tables != new.tables;
        if new.mode == Mode::None {
            let removed = sqlx::query("DELETE FROM role_projects WHERE role_id=? AND project_id=?")
                .bind(role.id)
                .bind(project)
                .execute(&mut *conn)
                .await
                .map_err(StoreError::from)?;
            check(removed.rows_affected() == 1)?;
            continue;
        }
        // A selected scope requires builder-only on both sides of every statement.
        let promote = old.mode == Mode::Selected && new.builder_only == Some(false);
        if scope && promote {
            save_scope(conn, project, new).await?;
        }
        if old.builder_only != new.builder_only {
            let sql = if old.builder_only.is_some() {
                "UPDATE role_projects SET builder_only=?3 WHERE role_id=?1 AND project_id=?2"
            } else {
                "INSERT INTO role_projects(role_id,project_id,builder_only) VALUES(?1,?2,?3)"
            };
            let result = sqlx::query(sql)
                .bind(role.id)
                .bind(project)
                .bind(new.builder_only)
                .execute(&mut *conn)
                .await
                .map_err(StoreError::from)?;
            check(result.rows_affected() == 1)?;
        }
        if scope && !promote {
            save_scope(conn, project, new).await?;
        }
    }
    Ok(())
}

async fn save_scope(
    conn: &mut SqliteConnection,
    project: i64,
    new: &Grant,
) -> Result<(), AppError> {
    let (mode, json) = match new.mode {
        Mode::Selected => (
            "selected",
            Some(serde_json::to_string(&new.tables).map_err(|_| AppError::InvalidInput)?),
        ),
        Mode::All => ("all", None),
        Mode::None => return Err(AppError::Conflict),
    };
    let result = sqlx::query(
        "INSERT INTO role_field_scopes(role_id,project_id,mode,selection_json)
         VALUES(?,?,?,?) ON CONFLICT(role_id,project_id) DO UPDATE
         SET mode=excluded.mode,selection_json=excluded.selection_json",
    )
    .bind(new.role_id)
    .bind(project)
    .bind(mode)
    .bind(json)
    .execute(conn)
    .await
    .map_err(StoreError::from)?;
    check(result.rows_affected() == 1)
}
