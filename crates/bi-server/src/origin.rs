use bi_store::{StoreError, repos::projects::origin::suspend_in};
use sqlx::SqlitePool;

use crate::secret::{OriginInput, SecretKey};

#[cfg(test)]
mod tests;

#[derive(sqlx::FromRow)]
struct Source {
    project_id: i64,
    source_revision: i64,
    kind: String,
    db_name: String,
    env_url_key: Option<String>,
    valid_mode: bool,
    tag: Option<Vec<u8>>,
}

impl Source {
    fn verified(
        &self,
        key: &SecretKey,
        resolve: &impl Fn(&str) -> Option<String>,
    ) -> Result<bool, StoreError> {
        if !self.valid_mode {
            return Err(StoreError::InvalidInput);
        }
        let Some(name) = &self.env_url_key else {
            return Ok(true);
        };
        let Some(tag) = &self.tag else {
            return Ok(false);
        };
        if name.is_empty()
            || name.len() > 64 * 1024
            || !name
                .bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_')
        {
            return Ok(false);
        }
        let Some(value) = resolve(name) else {
            return Ok(false);
        };
        if value.len() > 64 * 1024 || value.trim().is_empty() {
            return Ok(false);
        }
        let input = OriginInput {
            project_id: self.project_id,
            source_revision: self.source_revision,
            kind: &self.kind,
            db_name: &self.db_name,
            env_url_key: name,
            value: &value,
        };
        Ok(key.verify_origin(&input, tag))
    }
}

pub(crate) async fn reconcile(
    pool: &SqlitePool,
    key: &SecretKey,
    resolve: impl Fn(&str) -> Option<String>,
) -> Result<(), StoreError> {
    let mut tx = pool.begin_with("BEGIN IMMEDIATE").await?;
    let mut next = Some(i64::MIN);
    while let Some(first) = next {
        // Start from protection markers, including inactive projects with no grants.
        let batch = sqlx::query_as::<_, Source>(
            "SELECT f.project_id,f.source_revision,p.kind,p.db_name,p.env_url_key,
                    CASE WHEN p.env_url_key IS NULL THEN
                        p.db_host IS NOT NULL AND p.db_user IS NOT NULL AND p.db_port IS NOT NULL
                    ELSE p.db_host IS NULL AND p.db_user IS NULL AND p.db_port IS NULL
                        AND p.db_password_enc IS NULL END AS valid_mode, o.tag
             FROM field_sources f
             LEFT JOIN projects p ON p.id=f.project_id
             LEFT JOIN field_origins o ON o.project_id=f.project_id
             WHERE f.suspended=0 AND f.project_id >= ?
             ORDER BY f.project_id LIMIT 100",
        )
        .bind(first)
        .fetch_all(&mut *tx)
        .await?;
        if batch.is_empty() {
            break;
        }
        for source in batch {
            next = source.project_id.checked_add(1);
            if !source.verified(key, &resolve)? {
                suspend_in(&mut tx, source.project_id, source.source_revision).await?;
            }
        }
    }
    tx.commit().await?;
    Ok(())
}
