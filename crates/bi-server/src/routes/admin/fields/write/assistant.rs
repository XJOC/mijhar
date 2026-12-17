use super::*;
use bi_store::repos::{
    assistant::{Operation, Policy},
    folders,
};
use futures_util::TryStreamExt;
use std::collections::{BTreeMap, BTreeSet};

pub(super) struct Policies {
    expected: BTreeMap<i64, Option<String>>,
    target: BTreeSet<i64>,
    revoke: String,
    retained: [u8; 32],
}

fn sql(g: &Grant) -> bool {
    g.mode == Mode::All && g.builder_only == Some(false)
}

fn valid(p: &Policy) -> bool {
    let identifier = |s: &str| {
        (1..=63).contains(&s.len())
            && s.trim() == s
            && s.chars()
                .all(|c| c.is_alphanumeric() || matches!(c, '_' | ' '))
    };
    let mut labels = BTreeSet::new();
    identifier(&p.table)
        && (1..=24).contains(&p.fields.len())
        && p.fields
            .iter()
            .any(|f| !matches!(f.operation, Operation::Group | Operation::Month))
        && p.fields.iter().all(|f| {
            let s = &f.label;
            identifier(&f.column)
                && (1..=48).contains(&s.chars().count())
                && s.trim() == s
                && s.chars().any(char::is_alphanumeric)
                && s.chars().all(|c| {
                    c.is_alphanumeric() || matches!(c, ' ' | '-' | '_' | '(' | ')' | '%' | '٪')
                })
                && labels.insert(s.to_lowercase())
        })
}

fn cross_source_revocations(plan: &Plan) -> BTreeSet<i64> {
    let mut revoke = BTreeSet::new();
    // Migration 025 also revokes links to another project on UPDATE or DELETE.
    for (role, new) in plan.before.roles.iter().zip(&plan.after) {
        if role.grant.builder_only.is_some() && role.grant.builder_only != new.builder_only {
            revoke.insert(role.id);
        }
    }
    revoke
}

pub(super) async fn capture(
    conn: &mut SqliteConnection,
    plan: &Plan,
) -> Result<Policies, AppError> {
    let before = &plan.before;
    let tree = folders::tree(&mut *conn).await?;
    let mut expected = BTreeMap::new();
    let mut revoke = cross_source_revocations(plan);
    let mut target = BTreeSet::new();
    let mut paths = BTreeMap::new();
    // Up to 500 ordinary roles and the administrator, 64 KiB per policy.
    let mut rows = sqlx::query_as::<_, (i64, bool, String)>(
        "SELECT id,is_admin,assistant_policy FROM roles
         WHERE assistant_policy IS NOT NULL ORDER BY id LIMIT 502",
    )
    .fetch(&mut *conn);
    while let Some((id, admin, raw)) = rows.try_next().await.map_err(StoreError::from)? {
        check(expected.len() < 501 && raw.len() <= 65536)?;
        let p: Policy = serde_json::from_str(&raw).map_err(|_| AppError::Conflict)?;
        check(valid(&p))?;
        if p.project_id != before.project.id {
            expected.insert(id, Some(raw));
            continue;
        }
        target.insert(id);
        let path = crate::rbac::grants_that_show(&tree, p.folder_id);
        let pair = before
            .roles
            .iter()
            .zip(&plan.after)
            .find(|(r, _)| r.id == id);
        let eligible = admin || pair.is_some_and(|(r, new)| sql(&r.grant) && sql(new));
        let keep = eligible
            && before.project.is_active
            && before.state != State::Suspended
            && !path.is_empty();
        if keep && !admin {
            paths.insert(id, path);
        }
        if !keep || before.state != State::Protected || pair.is_some_and(|(r, new)| &r.grant != new)
        {
            revoke.insert(id);
        }
        expected.insert(id, keep.then_some(raw));
    }
    drop(rows);
    let missing = missing_builds(conn, paths).await?;
    for id in missing.into_keys() {
        expected.insert(id, None);
        revoke.insert(id);
    }
    let revoke = serde_json::to_string(&revoke).map_err(|_| AppError::Internal("role ids"))?;
    let retained = verify::retained(conn, &revoke).await?;
    Ok(Policies {
        expected,
        target,
        revoke,
        retained,
    })
}

async fn missing_builds(
    conn: &mut SqliteConnection,
    mut paths: BTreeMap<i64, Vec<i64>>,
) -> Result<BTreeMap<i64, Vec<i64>>, AppError> {
    let mut builds = sqlx::query_as::<_, (i64, i64)>(
        "SELECT role_id,folder_id FROM role_folders WHERE can_build=1",
    )
    .fetch(conn);
    while let Some((id, folder)) = builds.try_next().await.map_err(StoreError::from)? {
        if paths.get(&id).is_some_and(|path| path.contains(&folder)) {
            paths.remove(&id);
        }
    }
    Ok(paths)
}

pub(super) async fn finish(
    conn: &mut SqliteConnection,
    plan: &Plan,
    policies: &Policies,
) -> Result<(), AppError> {
    // Activation precedes scope creation, so 027 temporarily removes eligible policies.
    // Only restore the exact policy, never the old scope, hash or review.
    let mut rows = sqlx::query_as::<_, (i64, Option<String>)>(
        "SELECT id,assistant_policy FROM roles ORDER BY id",
    )
    .fetch(&mut *conn);
    let mut edits = Vec::new();
    while let Some((id, actual)) = rows.try_next().await.map_err(StoreError::from)? {
        let expected = policies.expected.get(&id).and_then(Option::as_deref);
        if actual.as_deref() == expected {
            continue;
        }
        check(
            policies.target.contains(&id)
                && (expected.is_none() || (plan.before.state == State::Legacy && actual.is_none())),
        )?;
        edits.push((id, expected));
    }
    drop(rows);
    for (id, policy) in edits {
        let result = sqlx::query("UPDATE roles SET assistant_policy=? WHERE id=?")
            .bind(policy)
            .bind(id)
            .execute(&mut *conn)
            .await
            .map_err(StoreError::from)?;
        check(result.rows_affected() == 1)?;
    }
    revoke(conn, &policies.revoke).await?;
    check(verify::retained(conn, &policies.revoke).await? == policies.retained)?;
    let mut rows = sqlx::query_as::<_, (i64, String)>(
        "SELECT id,assistant_policy FROM roles WHERE assistant_policy IS NOT NULL ORDER BY id",
    )
    .fetch(conn);
    let mut expected = policies
        .expected
        .iter()
        .filter_map(|(&id, p)| p.as_deref().map(|s| (id, s)));
    while let Some((id, raw)) = rows.try_next().await.map_err(StoreError::from)? {
        check(expected.next() == Some((id, raw.as_str())))?;
    }
    check(expected.next().is_none())
}

async fn revoke(conn: &mut SqliteConnection, ids: &str) -> Result<(), AppError> {
    // Share the exact predicates with the postcondition while keeping SQL static.
    macro_rules! affected {
        () => {
            "(assistant_hash IS NOT NULL OR assistant_scope IS NOT NULL) AND
         (user_id IN (SELECT user_id FROM user_roles WHERE role_id IN (SELECT value FROM json_each(?1)))
         OR json_extract(assistant_scope,'$.role_id') IN (SELECT value FROM json_each(?1)))"
        };
    }
    // Both review fingerprints include the global write revision. Keep applied receipts.
    macro_rules! pending {
        () => {
            "assistant_review IS NOT NULL OR (edit_reviews_json<>'[]' AND EXISTS(
         SELECT 1 FROM json_each(edit_reviews_json) WHERE json_extract(value,'$.applied') IS NOT 1))"
        };
    }

    sqlx::query(concat!(
        "UPDATE sessions SET assistant_hash=NULL,assistant_scope=NULL WHERE ",
        affected!()
    ))
    .bind(ids)
    .execute(&mut *conn)
    .await
    .map_err(StoreError::from)?;
    sqlx::query(concat!(
        "UPDATE sessions SET assistant_review=NULL,
         edit_reviews_json=(SELECT json_group_array(json(value)) FROM json_each(edit_reviews_json)
         WHERE json_extract(value,'$.applied') IS 1) WHERE ",
        pending!()
    ))
    .execute(&mut *conn)
    .await
    .map_err(StoreError::from)?;
    let remains: bool = sqlx::query_scalar(concat!(
        "SELECT EXISTS(SELECT 1 FROM sessions WHERE (",
        affected!(),
        ") OR (",
        pending!(),
        "))"
    ))
    .bind(ids)
    .fetch_one(conn)
    .await
    .map_err(StoreError::from)?;
    check(!remains)
}
