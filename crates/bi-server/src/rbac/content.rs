//! Protected content requires active grants for viewers. Folder checks remain separate.

use std::collections::{BTreeMap, BTreeSet};

use bi_store::models::{FieldSourceState, Role, UserPermissions};
use bi_store::repos::permissions::content;
use sqlx::SqlitePool;

use super::is_admin;
use crate::error::AppError;

/// Only protected items have entries, including those allowed for this user.
#[derive(Debug)]
pub(crate) struct ContentAccess {
    questions: BTreeMap<i64, bool>,
    dashboards: BTreeMap<i64, bool>,
}

impl ContentAccess {
    pub(crate) async fn load(
        pool: &SqlitePool,
        role: Role,
        perms: &UserPermissions,
    ) -> Result<Self, AppError> {
        let sources = content::dependencies(pool).await?;
        let allowed = allowed_sources(role, perms);
        Ok(Self {
            questions: decide(sources.questions, &allowed),
            dashboards: decide(sources.dashboards, &allowed),
        })
    }

    pub(crate) fn question(&self, id: i64) -> bool {
        self.questions.get(&id).copied().unwrap_or(true)
    }

    pub(crate) fn dashboard(&self, id: i64) -> bool {
        self.dashboards.get(&id).copied().unwrap_or(true)
    }

    pub(crate) fn protected_dashboard(&self, id: i64) -> bool {
        self.dashboards.contains_key(&id)
    }
}

fn allowed_sources(role: Role, perms: &UserPermissions) -> BTreeSet<i64> {
    // The store excludes selected grants. A grant loaded before protection
    // began cannot prove full access without a positive source state.
    let ready = |id: &i64| perms.field_sources.get(id) == Some(&FieldSourceState::Ready);
    if is_admin(role) {
        perms.field_sources.keys().copied().filter(ready).collect()
    } else {
        perms
            .databases
            .iter()
            .filter(|grant| grant.is_active)
            .map(|grant| grant.project_id)
            .filter(ready)
            .collect()
    }
}

fn decide(items: BTreeMap<i64, BTreeSet<i64>>, allowed: &BTreeSet<i64>) -> BTreeMap<i64, bool> {
    items
        .into_iter()
        .map(|(id, sources)| {
            // Empty means the dependency could not be established.
            (id, !sources.is_empty() && sources.is_subset(allowed))
        })
        .collect()
}

pub(crate) async fn unprotected_dashboard(pool: &SqlitePool, id: i64) -> Result<bool, AppError> {
    Ok(!content::dependencies(pool)
        .await?
        .dashboards
        .contains_key(&id))
}

#[cfg(test)]
#[path = "content_tests.rs"]
mod tests;
