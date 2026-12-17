use super::*;

pub(super) async fn saved(
    conn: &mut SqliteConnection,
    plan: &Plan,
    generation: i64,
    tag: Option<[u8; 28]>,
    changes: i64,
) -> Result<i64, AppError> {
    let before = &plan.before;
    let project = before.project.id;
    if before.state != State::Protected {
        let actual: Option<Vec<u8>> =
            sqlx::query_scalar("SELECT tag FROM field_origins WHERE project_id=?")
                .bind(project)
                .fetch_optional(&mut *conn)
                .await
                .map_err(StoreError::from)?;
        check(actual.as_deref() == tag.as_ref().map(|t| t.as_slice()))?;
    }
    // Scope triggers skip empty provisioning. Level-only edits have no scope trigger.
    let minimum = before
        .revision
        .checked_add(changes)
        .ok_or(AppError::Conflict)?;
    sqlx::query("UPDATE field_state SET revision=?1 WHERE id=1 AND revision<?1")
        .bind(minimum)
        .execute(&mut *conn)
        .await
        .map_err(StoreError::from)?;
    let saved = snapshot::load(conn, project).await?;
    check(
        saved.state == State::Protected
            && saved.source_revision == generation
            && saved.revision >= minimum
            && saved.roles.iter().map(|r| &r.grant).eq(&plan.after),
    )?;
    Ok(saved.revision)
}

// Detect collateral revocation, lost browser sessions and lost applied receipts.
// Project the expected surviving fields identically before and after the triggers.
pub(super) async fn retained(conn: &mut SqliteConnection, ids: &str) -> Result<[u8; 32], AppError> {
    use futures_util::TryStreamExt;
    use sha2::{Digest, Sha256};
    let mut hash = Sha256::new();
    let mut rows = sqlx::query_scalar::<_, String>(
        "WITH affected AS (SELECT value FROM json_each(?1)),
         links AS (SELECT s.*, (u.role_id IN affected OR
         json_extract(s.assistant_scope,'$.role_id') IN affected) AS revoked
         FROM sessions s LEFT JOIN user_roles u ON s.user_id=u.user_id)
         SELECT json_array(id,user_id,CASE WHEN revoked THEN NULL ELSE assistant_hash END,
         CASE WHEN revoked THEN NULL ELSE assistant_scope END,
         (SELECT json_group_array(json(value)) FROM json_each(edit_reviews_json)
         WHERE json_extract(value,'$.applied') IS 1))
         FROM links ORDER BY id",
    )
    .bind(ids)
    .fetch(conn);
    while let Some(row) = rows.try_next().await.map_err(StoreError::from)? {
        hash.update(row.len().to_le_bytes());
        hash.update(row.as_bytes());
    }
    Ok(hash.finalize().into())
}
