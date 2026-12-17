use bi_store::{
    StoreError,
    repos::{
        permissions::selection::{self, SelectedTable},
        projects,
    },
};
use futures_util::TryStreamExt;
use sqlx::SqliteConnection;

use super::model::{Grant, Mode, RoleState, Snapshot, State};
use crate::error::AppError;

mod body;
#[cfg(test)]
mod tests;

pub(super) use body::Settings;

pub(super) fn body(snapshot: &Snapshot, role_id: Option<i64>) -> Result<Settings, AppError> {
    Settings::build(snapshot, role_id)
}

// Match the role repository. Even with every scope selected this bounds
// stored JSON at 500 * 64 KiB and decoded columns at 500 * 512.
const MAX_ROLES: usize = 500;

pub(super) async fn load(
    conn: &mut SqliteConnection,
    project_id: i64,
) -> Result<Snapshot, AppError> {
    let project = projects::get(&mut *conn, project_id).await?;
    let (revision, write_revision, source, suspended) =
        sqlx::query_as::<_, (i64, i64, Option<i64>, Option<i64>)>(
            "SELECT s.revision, s.write_revision, f.source_revision, f.suspended
             FROM field_state s LEFT JOIN field_sources f ON f.project_id = ?
             WHERE s.id = 1 AND s.revision >= 0 AND s.write_revision >= s.revision",
        )
        .bind(project_id)
        .fetch_one(&mut *conn)
        .await
        .map_err(StoreError::from)?;
    let (state, source_revision) = match (source, suspended) {
        (None, None) => (State::Legacy, 0),
        (Some(n), Some(0)) if n > 0 => (State::Protected, n),
        (Some(n), Some(1)) if n > 0 => (State::Suspended, n),
        _ => return Err(AppError::InvalidInput),
    };
    let roles = roles(conn, project_id, state).await?;
    Ok(Snapshot {
        project,
        state,
        revision,
        write_revision,
        source_revision,
        roles,
    })
}

#[derive(sqlx::FromRow)]
struct Row {
    id: i64,
    name: String,
    users: i64,
    builder_only: Option<i64>,
    mode: Option<String>,
    selection_json: Option<String>,
    has_selection: bool,
}

async fn roles(
    conn: &mut SqliteConnection,
    project_id: i64,
    state: State,
) -> Result<Vec<RoleState>, AppError> {
    // Group before joining scopes so a large audience never multiplies the JSON.
    // Require named table objects: serde also accepts positional struct arrays.
    let mut rows = sqlx::query_as::<_, Row>(
        "WITH audience AS (
            SELECT role_id, count(*) AS total FROM user_accounts
            WHERE is_active = 1 GROUP BY role_id
         )
         SELECT r.id, CASE WHEN octet_length(r.name) <= 240 THEN r.name ELSE '' END AS name,
                coalesce(a.total, 0) AS users, p.builder_only, s.mode,
                s.selection_json IS NOT NULL AS has_selection,
                CASE WHEN octet_length(s.selection_json) <= 65536 THEN
                    CASE WHEN NOT EXISTS (
                        SELECT 1 FROM json_each(s.selection_json) WHERE type <> 'object'
                    ) THEN s.selection_json END
                END AS selection_json
         FROM roles r
         LEFT JOIN audience a ON a.role_id = r.id
         LEFT JOIN role_projects p ON p.role_id = r.id AND p.project_id = ?1
         LEFT JOIN role_field_scopes s ON s.role_id = r.id AND s.project_id = ?1
         WHERE r.is_admin = 0 ORDER BY r.id LIMIT ?2",
    )
    .bind(project_id)
    .bind((MAX_ROLES + 1) as i64)
    .fetch(conn);
    let mut roles = Vec::new();
    while let Some(row) = rows.try_next().await.map_err(StoreError::from)? {
        if roles.len() >= MAX_ROLES || row.name.trim().is_empty() || row.name.contains('\0') {
            return Err(AppError::InvalidInput);
        }
        let grant = row.grant(state)?;
        roles.push(RoleState {
            id: row.id,
            name: row.name,
            users: row.users,
            grant,
        });
    }
    Ok(roles)
}

impl Row {
    fn grant(&self, state: State) -> Result<Grant, AppError> {
        let builder_only = match self.builder_only {
            None => None,
            Some(0) => Some(false),
            Some(1) => Some(true),
            _ => return Err(AppError::InvalidInput),
        };
        let protected = state != State::Legacy;
        let (mode, tables) = match (
            protected,
            builder_only,
            self.mode.as_deref(),
            self.has_selection,
        ) {
            (_, None, None, false) => (Mode::None, Vec::new()),
            (false, Some(_), None, false) | (true, Some(_), Some("all"), false) => {
                (Mode::All, Vec::new())
            }
            (true, Some(true), Some("selected"), true) => {
                let json = self
                    .selection_json
                    .as_deref()
                    .ok_or(AppError::InvalidInput)?;
                let tables = serde_json::from_str::<Vec<SelectedTable>>(json)
                    .map_err(|_| AppError::InvalidInput)?;
                selection::validate(&tables)?;
                (Mode::Selected, tables)
            }
            _ => return Err(AppError::InvalidInput),
        };
        Ok(Grant {
            role_id: self.id,
            mode,
            builder_only,
            tables,
        })
    }
}
