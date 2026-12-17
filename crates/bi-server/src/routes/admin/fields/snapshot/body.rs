use serde::Serialize;

use super::super::model::{Mode, Snapshot, State, TableInput};
use crate::error::AppError;

#[derive(Serialize)]
pub(in super::super) struct Settings {
    state: State,
    revision: i64,
    roles: Vec<Role>,
}

#[derive(Serialize)]
struct Role {
    id: i64,
    name: String,
    users: i64,
    mode: Mode,
    builder_only: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tables: Option<Vec<TableInput>>,
}

impl Settings {
    pub(super) fn build(snapshot: &Snapshot, role_id: Option<i64>) -> Result<Settings, AppError> {
        if role_id.is_some_and(|id| !snapshot.roles.iter().any(|r| r.id == id)) {
            return Err(AppError::InvalidInput);
        }
        let mut roles = Vec::with_capacity(snapshot.roles.len());
        for role in &snapshot.roles {
            let grant = &role.grant;
            let tables = (role_id == Some(role.id)).then(|| {
                grant
                    .tables
                    .iter()
                    .map(|table| TableInput {
                        name: table.name.clone(),
                        columns: table
                            .columns
                            .iter()
                            .map(|column| column.name.clone())
                            .collect(),
                    })
                    .collect()
            });
            roles.push(Role {
                id: role.id,
                name: role.name.clone(),
                users: role.users,
                mode: grant.mode,
                builder_only: grant.builder_only,
                tables,
            });
        }
        Ok(Settings {
            state: snapshot.state,
            revision: snapshot.revision,
            roles,
        })
    }
}
