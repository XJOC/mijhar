use super::*;
use crate::routes::admin::fields::model::{Grant, Mode};
use bi_store::repos::{assistant::Policy, folders};
use std::collections::{BTreeMap, BTreeSet};

fn sql(grant: &Grant) -> bool {
    grant.mode == Mode::All && grant.builder_only == Some(false)
}

pub(super) async fn append(
    conn: &mut SqliteConnection,
    plan: &Plan,
    items: &mut Vec<ImpactItem>,
    hash: &mut Sha256,
) -> Result<(), AppError> {
    let mut revoke = BTreeSet::new();
    let mut roles = BTreeMap::new();
    for (role, next) in plan.before.roles.iter().zip(&plan.after) {
        let old = &role.grant;
        if role.id != next.role_id {
            return Err(AppError::Conflict);
        }
        // Only UPDATE and DELETE on an existing grant fire the cross-source trigger.
        if old.builder_only.is_some() && old.builder_only != next.builder_only {
            revoke.insert(role.id);
        }
        roles.insert(role.id, (old, next));
    }
    let tree = folders::tree(&mut *conn).await?;
    let mut rows = sqlx::query_as::<_, (i64, bool, String, String)>(
        "SELECT id,is_admin,assistant_policy,
         (SELECT json_group_array(folder_id ORDER BY folder_id) FROM role_folders
          WHERE role_id=r.id AND can_build=1)
         FROM roles r WHERE assistant_policy IS NOT NULL ORDER BY id",
    )
    .fetch(&mut *conn);
    while let Some((id, admin, text, builds)) = rows.try_next().await.map_err(StoreError::from)? {
        if builds.len() > 1024 * 1024 || text.len() > 65536 {
            return Err(AppError::InvalidInput);
        }
        super::super::fingerprint::record(hash, &(id, admin, &text, &builds))?;
        let policy: Policy = serde_json::from_str(&text).map_err(|_| AppError::Conflict)?;
        if policy.project_id != plan.before.project.id {
            continue;
        }
        let path = crate::rbac::grants_that_show(&tree, policy.folder_id);
        let grants: BTreeSet<i64> =
            serde_json::from_str(&builds).map_err(|_| AppError::Conflict)?;
        let mut keep = plan.before.project.is_active
            && plan.before.state != State::Suspended
            && !path.is_empty();
        let mut reset = plan.before.state != State::Protected;
        if !admin {
            let &(old, next) = roles.get(&id).ok_or(AppError::Conflict)?;
            reset |= old != next;
            keep &= sql(old) && sql(next) && path.iter().any(|folder| grants.contains(folder));
        }
        if reset || !keep {
            revoke.insert(id);
        }
        push(
            items,
            "policy",
            id,
            String::new(),
            Some(id),
            if keep { "keep" } else { "revoke" },
            1,
        )?;
    }
    drop(rows);
    super::super::fingerprint::record(hash, &revoke)?;
    sessions(conn, &revoke, items, hash).await
}

// Review state includes the global write revision, even on an independent link.
// Bind expiry decisions, never the changing clock reading itself.
const SESSIONS: &str = "
SELECT u.role_id,json_extract(s.assistant_scope,'$.role_id'),
 s.assistant_hash IS NOT NULL AND s.assistant_until>unixepoch(),
 s.assistant_review IS NOT NULL AND s.assistant_review_until>unixepoch(),
 (SELECT count(*) FROM json_each(s.edit_reviews_json) j
  WHERE json_extract(j.value,'$.applied')=0 AND json_extract(j.value,'$.expires_at')>unixepoch()),
 s.expires_at>datetime('now') AND a.is_active=1,
 json_array(s.id,s.user_id,u.role_id,s.expires_at,s.assistant_hash,s.assistant_scope,
 s.assistant_until,s.assistant_review,s.assistant_review_until,s.edit_reviews_json)
 FROM sessions s JOIN users a ON a.id=s.user_id LEFT JOIN user_roles u ON u.user_id=s.user_id
 WHERE s.assistant_hash IS NOT NULL OR s.assistant_scope IS NOT NULL
 OR s.assistant_review IS NOT NULL OR s.edit_reviews_json<>'[]' ORDER BY s.id";

async fn sessions(
    conn: &mut SqliteConnection,
    revoke: &BTreeSet<i64>,
    items: &mut Vec<ImpactItem>,
    hash: &mut Sha256,
) -> Result<(), AppError> {
    let mut totals = BTreeMap::new();
    let mut rows =
        sqlx::query_as::<_, (Option<i64>, Option<i64>, bool, bool, i64, bool, String)>(SESSIONS)
            .fetch(conn);
    while let Some((role, scope, linked, review, edits, active, data)) =
        rows.try_next().await.map_err(StoreError::from)?
    {
        record(hash, "session", &data)?;
        super::super::fingerprint::record(hash, &(active, linked, review, edits))?;
        if !active {
            continue;
        }
        let revoked = role.is_some_and(|id| revoke.contains(&id))
            || scope.is_some_and(|id| revoke.contains(&id));
        let effect = if revoked { "revoke" } else { "keep" };
        if linked {
            *totals.entry((role, "assistant", effect)).or_insert(0) += 1;
        }
        let pending = edits + i64::from(linked && review);
        if pending > 0 {
            *totals.entry((role, "review", "revoke")).or_insert(0) += pending;
        }
        if totals.len() > super::super::MAX_ITEMS {
            return Err(AppError::InvalidInput);
        }
    }
    for ((role, kind, effect), count) in totals {
        push(
            items,
            kind,
            role.unwrap_or_default(),
            String::new(),
            role,
            effect,
            count,
        )?;
    }
    Ok(())
}
