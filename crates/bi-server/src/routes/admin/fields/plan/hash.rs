use super::{AppError, Catalog, Draft, Grant, Snapshot};
use serde::Serialize;
use sha2::{Digest, Sha256};

fn record(hash: &mut Sha256, value: impl Serialize) -> Result<(), AppError> {
    let bytes = serde_json::to_vec(&value).map_err(|_| AppError::InvalidInput)?;
    hash.update((bytes.len() as u64).to_be_bytes());
    hash.update(bytes);
    Ok(())
}

pub(super) fn fingerprint(
    before: &Snapshot,
    draft: &Draft,
    catalog: &Catalog,
    after: &[Grant],
) -> Result<[u8; 32], AppError> {
    let mut hash = Sha256::new();
    hash.update(b"field-plan-v1");
    // The catalog stamp includes the verified origin, without connection secrets.
    hash.update(catalog.fingerprint);
    record(
        &mut hash,
        (
            before.project.id,
            before.state,
            before.revision,
            before.write_revision,
            before.source_revision,
            draft.revision,
        ),
    )?;
    let mut decisions: Vec<_> = draft.roles.iter().collect();
    decisions.sort_unstable_by_key(|d| d.role_id);
    record(&mut hash, decisions)?;
    for (role, grant) in before.roles.iter().zip(after) {
        record(
            &mut hash,
            (role.id, &role.name, role.users, &role.grant, grant),
        )?;
    }
    Ok(hash.finalize().into())
}
