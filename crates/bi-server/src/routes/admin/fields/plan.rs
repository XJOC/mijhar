use std::collections::BTreeMap;

use super::model::{Catalog, Decision, Draft, Grant, Mode, Plan, Snapshot, State, TableInput};
use crate::error::AppError;
use bi_engine::EngineError;

mod grants;
mod hash;
mod selection;
#[cfg(test)]
mod tests;

pub(super) fn build(
    mut before: Snapshot,
    draft: &Draft,
    catalog: &Catalog,
) -> Result<Plan, AppError> {
    if before.project.kind != "mysql" {
        return Err(EngineError::SourceKindUnsupported.into());
    }
    if !before.project.is_active {
        return Err(AppError::ProjectInactive);
    }
    if draft.revision != before.revision {
        return Err(AppError::Conflict);
    }
    if draft.roles.is_empty() || draft.roles.len() > before.roles.len() {
        return Err(AppError::InvalidInput);
    }
    let mut decisions = BTreeMap::new();
    for decision in &draft.roles {
        if decisions.insert(decision.role_id, decision).is_some() {
            return Err(AppError::InvalidInput);
        }
    }
    let index = selection::Index::new(catalog)?;
    before.roles.sort_unstable_by_key(|role| role.id);
    let mut after = Vec::with_capacity(before.roles.len());
    let mut previous = None;
    for role in &before.roles {
        if role.id <= 0 || previous == Some(role.id) || role.grant.role_id != role.id {
            return Err(AppError::Conflict);
        }
        previous = Some(role.id);
        let grant = match decisions.remove(&role.id) {
            Some(decision) => grants::resolve(before.state, &role.grant, decision, &index)?,
            None if before.state == State::Protected => role.grant.clone(),
            None => return Err(AppError::InvalidInput),
        };
        after.push(grant);
    }
    if !decisions.is_empty() {
        return Err(AppError::InvalidInput);
    }
    let fingerprint = hash::fingerprint(&before, draft, catalog, &after)?;
    Ok(Plan {
        before,
        after,
        fingerprint,
    })
}
