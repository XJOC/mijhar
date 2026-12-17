//! The role editor must acknowledge protected grants without editing their selections.

use std::collections::HashMap;
use std::ops::RangeInclusive;

use serde::{Deserialize, Deserializer, Serialize};
use sqlx::{Sqlite, SqlitePool, Transaction};

use super::{RoleDatabase, RoleFolder, RoleGrants, RoleInput};
use crate::StoreError;
use crate::repos::sessions::AdminStamp;

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase", try_from = "String")]
enum Scope {
    All,
    Selected,
}

impl TryFrom<String> for Scope {
    type Error = &'static str;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        match value.as_str() {
            "all" => Ok(Self::All),
            "selected" => Ok(Self::Selected),
            _ => Err("invalid field scope"),
        }
    }
}

#[derive(PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Database {
    project_id: i64,
    #[serde(
        default,
        deserialize_with = "explicit",
        skip_serializing_if = "Option::is_none"
    )]
    builder_only: Option<bool>,
    #[serde(
        default,
        deserialize_with = "explicit",
        skip_serializing_if = "Option::is_none"
    )]
    field_scope: Option<Scope>,
}

// Missing keys are valid on legacy sources, but explicit null is never a level or scope.
fn explicit<'de, D: Deserializer<'de>, T: Deserialize<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

#[derive(PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Fields {
    name: String,
    folders: Vec<RoleFolder>,
    databases: Vec<Database>,
}

#[derive(PartialEq, Eq, Serialize)]
pub struct Summary {
    id: i64,
    is_admin: bool,
    users: i64,
    #[serde(flatten)]
    fields: Fields,
}

type ScopeRow = (i64, i64, bool, bool, Option<String>);
type Protected = HashMap<(i64, i64), (Scope, bool)>;

async fn protected(
    tx: &mut Transaction<'_, Sqlite>,
    ids: RangeInclusive<i64>,
) -> Result<Protected, StoreError> {
    let rows: Vec<ScopeRow> = sqlx::query_as(
        "SELECT p.role_id,p.project_id,p.builder_only,f.project_id IS NOT NULL,s.mode
         FROM role_projects p
         LEFT JOIN field_sources f ON f.project_id=p.project_id
         LEFT JOIN role_field_scopes s ON s.role_id=p.role_id AND s.project_id=p.project_id
         WHERE p.role_id BETWEEN ? AND ? AND (f.project_id IS NOT NULL OR s.role_id IS NOT NULL)",
    )
    .bind(ids.start())
    .bind(ids.end())
    .fetch_all(&mut **tx)
    .await?;
    let mut grants = Protected::new();
    for (role, project, builder, marked, mode) in rows {
        let scope = mode
            .and_then(|mode| Scope::try_from(mode).ok())
            .ok_or(StoreError::Conflict)?;
        if !marked || (scope == Scope::Selected && !builder) {
            return Err(StoreError::Conflict);
        }
        grants.insert((role, project), (scope, builder));
    }
    Ok(grants)
}

async fn summaries(
    tx: &mut Transaction<'_, Sqlite>,
    ids: RangeInclusive<i64>,
) -> Result<Vec<Summary>, StoreError> {
    let scopes = protected(tx, ids.clone()).await?;
    let roles = super::load_in(tx, ids).await?;
    Ok(roles
        .into_iter()
        .map(|role| {
            let id = role.id;
            let databases = role
                .grants
                .databases
                .into_iter()
                .map(|grant| {
                    let project_id = grant.project_id;
                    let field_scope = scopes.get(&(id, project_id)).map(|pair| pair.0);
                    Database {
                        project_id,
                        field_scope,
                        builder_only: (field_scope.is_some() || grant.builder_only)
                            .then_some(grant.builder_only),
                    }
                })
                .collect();
            Summary {
                id,
                is_admin: role.is_admin,
                users: role.users,
                fields: Fields {
                    name: role.name,
                    folders: role.grants.folders,
                    databases,
                },
            }
        })
        .collect())
}

pub async fn list(pool: &SqlitePool) -> Result<Vec<Summary>, StoreError> {
    let mut tx = pool.begin().await?;
    summaries(&mut tx, i64::MIN..=i64::MAX).await
}

async fn summary(tx: &mut Transaction<'_, Sqlite>, id: i64) -> Result<Summary, StoreError> {
    summaries(tx, id..=id)
        .await?
        .pop()
        .ok_or(StoreError::NotFound)
}

pub struct Saved {
    written: Summary,
    revision: i64,
    pub changed_access: bool,
}

impl Saved {
    // Only a fresh read authorized for the committed revision may reach the response.
    pub async fn read(self, pool: &SqlitePool, stamp: &AdminStamp) -> Result<Summary, StoreError> {
        let mut tx = pool.begin().await?;
        stamp.require(&mut tx).await?;
        if revision(&mut tx).await? != self.revision {
            return Err(StoreError::Conflict);
        }
        // A concurrent rename alone does not advance the access revision.
        let current = summary(&mut tx, self.written.id).await?;
        if current != self.written {
            return Err(StoreError::Conflict);
        }
        Ok(current)
    }
}

async fn revision(tx: &mut Transaction<'_, Sqlite>) -> Result<i64, StoreError> {
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id=1")
            .fetch_one(&mut **tx)
            .await?,
    )
}

pub async fn save(
    pool: &SqlitePool,
    id: Option<i64>,
    fields: Fields,
    stamp: &AdminStamp,
) -> Result<Saved, StoreError> {
    let databases = fields
        .databases
        .iter()
        .map(|db| RoleDatabase {
            project_id: db.project_id,
            builder_only: db.builder_only.unwrap_or(false),
        })
        .collect();
    let input = RoleInput {
        name: fields.name,
        grants: RoleGrants {
            folders: fields.folders,
            databases,
        },
    };
    let name = super::check(&input)?;
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    stamp.require(&mut tx).await?;
    let mut remaining = match id {
        Some(id) => protected(&mut tx, id..=id).await?,
        None => Protected::new(),
    };
    for db in fields.databases {
        match (
            id.and_then(|id| remaining.remove(&(id, db.project_id))),
            db.field_scope,
        ) {
            (None, None) => {}
            (Some((scope, level)), Some(requested))
                if scope == requested && db.builder_only == Some(level) => {}
            _ => return Err(StoreError::Conflict),
        }
    }
    if !remaining.is_empty() {
        return Err(StoreError::Conflict);
    }
    // The shared grant writer also rejects adding a marked source without a scope.
    let (id, changed_access) = match id {
        Some(id) => (
            id,
            super::update_in(&mut tx, id, name, &input.grants).await?,
        ),
        None => (super::create_in(&mut tx, name, &input.grants).await?, true),
    };
    let written = summary(&mut tx, id).await?;
    let revision = revision(&mut tx).await?;
    tx.commit().await?;
    Ok(Saved {
        written,
        revision,
        changed_access,
    })
}

pub async fn delete(pool: &SqlitePool, id: i64, stamp: &AdminStamp) -> Result<(), StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    stamp.require(&mut tx).await?;
    super::delete_in(&mut tx, id).await?;
    tx.commit().await?;
    Ok(())
}
