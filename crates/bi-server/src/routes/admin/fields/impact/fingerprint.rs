use super::*;
use futures_util::TryStreamExt;
use serde::Serialize;

pub(super) fn record(hash: &mut Sha256, value: &impl Serialize) -> Result<(), AppError> {
    let bytes = serde_json::to_vec(value).map_err(|_| AppError::Internal("impact encoding"))?;
    hash.update((bytes.len() as u64).to_be_bytes());
    hash.update(bytes);
    Ok(())
}

// Include identities, not just totals. Reassignment and inherited rights can
// change who sees a board while leaving the displayed counts untouched.
pub(super) async fn snapshot(
    conn: &mut SqliteConnection,
    hash: &mut Sha256,
) -> Result<(), AppError> {
    for sql in [
        "SELECT json_array(revision,write_revision) FROM field_state ORDER BY id",
        "SELECT json_array(id,is_admin) FROM roles ORDER BY id",
        "SELECT json_array(u.id,u.is_active,r.role_id) FROM users u LEFT JOIN user_roles r ON r.user_id=u.id ORDER BY u.id",
        "SELECT json_array(id,parent_id,sort_order) FROM folders ORDER BY id",
        "SELECT json_array(role_id,folder_id,can_build) FROM role_folders ORDER BY role_id,folder_id",
        "SELECT json_array(p.id,p.kind,p.is_active,f.source_revision,f.suspended,hex(o.tag))
         FROM projects p LEFT JOIN field_sources f ON f.project_id=p.id
         LEFT JOIN field_origins o ON o.project_id=p.id ORDER BY p.id",
        "SELECT json_array(r.role_id,r.project_id,r.builder_only,s.mode,s.selection_json)
         FROM role_projects r LEFT JOIN role_field_scopes s USING(role_id,project_id)
         ORDER BY r.role_id,r.project_id",
    ] {
        record(hash, &sql)?;
        let mut rows = sqlx::query_scalar::<_, String>(sql).fetch(&mut *conn);
        while let Some(row) = rows.try_next().await.map_err(StoreError::from)? {
            record(hash, &row)?;
        }
    }
    Ok(())
}
