use crate::error::AppError;
use crate::routes::admin::fields::model::{ImpactItem, Plan, State};
use bi_store::StoreError;
use bi_store::repos::permissions::content::Dependencies;
use futures_util::TryStreamExt;
use sha2::{Digest, Sha256};
use sqlx::SqliteConnection;

mod assistant;
mod mail;
#[cfg(test)]
mod tests;

pub(super) async fn append(
    conn: &mut SqliteConnection,
    plan: &Plan,
    deps: &Dependencies,
    items: &mut Vec<ImpactItem>,
    hash: &mut Sha256,
) -> Result<(), AppError> {
    hash.update(b"field-channels-v1");

    if plan.before.roles.len() != plan.after.len() {
        return Err(AppError::Conflict);
    }
    // apply returns before touching channels or reviews for a no-op.
    if plan.before.state == State::Protected
        && plan
            .before
            .roles
            .iter()
            .zip(&plan.after)
            .all(|(r, g)| &r.grant == g)
    {
        return Ok(());
    }
    mail::append(conn, plan.before.state == State::Legacy, deps, items, hash).await?;
    assistant::append(conn, plan, items, hash).await?;
    Ok(())
}

fn record(hash: &mut Sha256, kind: &str, data: &str) -> Result<(), AppError> {
    if data.len() > 1024 * 1024 {
        return Err(AppError::InvalidInput);
    }
    super::fingerprint::record(hash, &(kind, data))
}

/// `title` is what the admin calls it: a report's or an alert's name, a link's
/// dashboard. The assistant's lines are told by their role and have none.
fn push(
    items: &mut Vec<ImpactItem>,
    kind: &str,
    id: i64,
    title: String,
    role_id: Option<i64>,
    effect: &str,
    count: i64,
) -> Result<(), AppError> {
    if items.len() >= super::MAX_ITEMS {
        return Err(AppError::InvalidInput);
    }
    items.push(ImpactItem {
        kind: kind.into(),
        id,
        title,
        role_id,
        effect: effect.into(),
        count,
    });
    Ok(())
}
