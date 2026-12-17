mod audience;
mod channels;
mod dependencies;
mod fingerprint;
mod items;
#[cfg(test)]
mod tests;

use super::model::{Assessment, Impact, ImpactItem, Mode, Plan, State};
use crate::error::AppError;
use bi_store::{StoreError, repos::permissions::content};
use sha2::{Digest, Sha256};
use sqlx::SqliteConnection;

const PAGE: usize = 100;
const MAX_PLACEMENTS: usize = 10_000;
// A shared placement may need separate decisions for several roles.
const MAX_ITEMS: usize = 65_536;
const MAX_TITLE: usize = 512;

pub(super) async fn assess(
    conn: &mut SqliteConnection,
    plan: &Plan,
    start: usize,
) -> Result<Assessment, AppError> {
    let mut hash = Sha256::new();
    hash.update(b"field-impact-v1");
    hash.update(plan.fingerprint);
    let project = plan.before.project.id;
    let after = content::dependencies_with_in(conn, project).await?;
    let current = if plan.before.state == State::Legacy {
        Some(content::dependencies_in(conn).await?)
    } else {
        None
    };
    let before = current.as_ref().unwrap_or(&after);
    fingerprint::record(
        &mut hash,
        &(
            &before.questions,
            &before.dashboards,
            &after.questions,
            &after.dashboards,
        ),
    )?;
    fingerprint::snapshot(conn, &mut hash).await?;
    let records = dependencies::load(conn, &after, project, &mut hash).await?;
    let audience = audience::load(conn, plan).await?;
    let mut items = items::collect(plan, audience, &records, before, &after)?;
    channels::append(conn, plan, &after, &mut items, &mut hash).await?;
    let total = items.len();
    if total > MAX_ITEMS || items.iter().any(|i| i.title.len() > MAX_TITLE) {
        return Err(AppError::InvalidInput);
    }
    if start > 0 && (start >= total || !start.is_multiple_of(PAGE)) {
        return Err(AppError::Conflict);
    }
    for item in &items {
        fingerprint::record(&mut hash, item)?;
    }
    let items = items.into_iter().skip(start).take(PAGE).collect();
    Ok(Assessment {
        impact: Impact { items, total },
        stamp: hash.finalize().into(),
    })
}
