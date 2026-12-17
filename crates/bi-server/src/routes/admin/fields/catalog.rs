use super::model::{Catalog, Snapshot};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::secret::{OriginInput, SecretKey};
use crate::state::AppState;
use crate::{query, rbac};
use bi_engine::EngineError;
use bi_engine::explorer::selected::{self, ChoiceTable};
use bi_engine::source::resolve_env_url;
use bi_store::models::Project;
use bi_store::repos::permissions::selection::{SelectedColumn, SelectedTable};
use sha2::{Digest, Sha256};

#[cfg(test)]
mod tests;

pub(super) async fn fresh(
    state: &AppState,
    browser: &BrowserAccess,
    before: &Snapshot,
) -> Result<Catalog, AppError> {
    rbac::require_admin(browser.user.role)?;
    recheck(state, browser, before).await?;
    let project = &before.project;
    let environment = connection(state, project)?;
    let slot = state.limiter.acquire().await?;
    recheck(state, browser, before).await?;
    if let Some((name, _)) = environment {
        resolve(name, resolve_env_url)?;
    }
    let source = query::runnable_source(state, project)?;
    let tables = selected::choices(&state.sources, &slot, &source).await?;
    drop(slot);
    recheck(state, browser, before).await?;
    Ok(catalog(project, before.source_revision, tables))
}

pub(super) async fn for_commit(
    state: &AppState,
    browser: &BrowserAccess,
    before: &Snapshot,
) -> Result<Catalog, AppError> {
    match fresh(state, browser, before).await {
        Err(AppError::Forbidden) => {
            // The browser stamp includes the global revision. Check the original
            // session and role separately to classify the rejection, never retry.
            let current = browser.after_write(&state.pool).await?;
            rbac::require_admin(current.user.role)?;
            Err(AppError::Conflict)
        }
        result => result,
    }
}

async fn recheck(
    state: &AppState,
    browser: &BrowserAccess,
    before: &Snapshot,
) -> Result<(), AppError> {
    browser.recheck(&state.pool).await?;
    let current: (i64, i64) =
        sqlx::query_as("SELECT revision, write_revision FROM field_state WHERE id = 1")
            .fetch_one(&state.pool)
            .await
            .map_err(bi_store::StoreError::from)?;
    if current != (before.revision, before.write_revision) {
        return Err(AppError::Conflict);
    }
    Ok(())
}

fn connection<'a>(
    state: &'a AppState,
    project: &'a Project,
) -> Result<Option<(&'a str, &'a SecretKey)>, AppError> {
    if project.kind != "mysql" {
        return Err(EngineError::SourceKindUnsupported.into());
    }
    if !project.is_active {
        return Err(AppError::ProjectInactive);
    }
    let invalid = EngineError::SourceNotConfigured;
    if project.db_name.trim().is_empty() {
        return Err(invalid.into());
    }
    let Some(name) = project.env_url_key.as_deref() else {
        if project
            .db_host
            .as_deref()
            .is_none_or(|s| s.trim().is_empty())
            || project
                .db_user
                .as_deref()
                .is_none_or(|s| s.trim().is_empty())
            || !matches!(project.db_port, Some(1..=65535))
        {
            return Err(invalid.into());
        }
        return Ok(None);
    };
    if project.db_host.is_some()
        || project.db_port.is_some()
        || project.db_user.is_some()
        || project.db_password_enc.is_some()
        || name.is_empty()
        || name.len() > 64 * 1024
        || !name
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
    {
        return Err(invalid.into());
    }
    let key = state
        .config
        .secret_key
        .as_ref()
        .ok_or(AppError::SecretKeyMissing)?;
    Ok(Some((name, key)))
}

fn resolve(name: &str, lookup: impl FnOnce(&str) -> Option<String>) -> Result<String, AppError> {
    lookup(name)
        .filter(|s| s.len() <= 64 * 1024 && !s.trim().is_empty())
        .ok_or_else(|| EngineError::SourceNotConfigured.into())
}

// Only the activation writer calls this, with the revision it will persist.
pub(super) fn origin(
    state: &AppState,
    project: &Project,
    source_revision: i64,
) -> Result<Option<[u8; 28]>, AppError> {
    proof(state, project, source_revision, resolve_env_url)
}

fn proof(
    state: &AppState,
    project: &Project,
    source_revision: i64,
    lookup: impl FnOnce(&str) -> Option<String>,
) -> Result<Option<[u8; 28]>, AppError> {
    if source_revision <= 0 {
        return Err(AppError::Conflict);
    }
    let Some((name, key)) = connection(state, project)? else {
        return Ok(None);
    };
    let value = resolve(name, lookup)?;
    let input = OriginInput {
        project_id: project.id,
        source_revision,
        kind: &project.kind,
        db_name: &project.db_name,
        env_url_key: name,
        value: &value,
    };
    key.origin_tag(&input)
        .map(Some)
        .map_err(|_| AppError::Internal("field origin proof failed"))
}

fn text(hash: &mut Sha256, value: &str) {
    hash.update(value.len().to_be_bytes());
    hash.update(value.as_bytes());
}

fn catalog(project: &Project, revision: i64, choices: Vec<ChoiceTable>) -> Catalog {
    let mut hash = Sha256::new();
    hash.update(b"mijhar/field-catalog/v1");
    hash.update(project.id.to_be_bytes());
    hash.update(revision.to_be_bytes());
    text(&mut hash, &project.kind);
    text(&mut hash, &project.db_name);
    // Reviews live only in this process. Its environment is fixed until restart,
    // when origin reconciliation runs before serving and old reviews are gone.
    if let Some(name) = &project.env_url_key {
        hash.update([1]);
        text(&mut hash, name);
    } else {
        hash.update([0]);
        text(&mut hash, project.db_host.as_deref().unwrap_or_default());
        hash.update(project.db_port.unwrap_or_default().to_be_bytes());
        text(&mut hash, project.db_user.as_deref().unwrap_or_default());
    }
    hash.update(choices.len().to_be_bytes());
    let tables = choices
        .into_iter()
        .map(|table| {
            text(&mut hash, &table.name);
            hash.update(table.columns.len().to_be_bytes());
            let columns = table
                .columns
                .into_iter()
                .map(|column| {
                    text(&mut hash, &column.name);
                    text(&mut hash, &column.column_type);
                    SelectedColumn {
                        name: column.name,
                        column_type: column.column_type,
                    }
                })
                .collect();
            SelectedTable {
                name: table.name,
                columns,
            }
        })
        .collect();
    Catalog {
        tables,
        fingerprint: hash.finalize().into(),
    }
}
