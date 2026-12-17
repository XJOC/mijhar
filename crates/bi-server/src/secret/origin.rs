use super::{NONCE_LEN, SecretError, SecretKey, TAG_LEN};

const DOMAIN: &[u8] = b"mijhar/field-origin/v1";
const MAX_FIELD_BYTES: usize = 64 * 1024;
const PROOF_LEN: usize = NONCE_LEN + TAG_LEN;

pub(crate) struct OriginInput<'a> {
    pub(crate) project_id: i64,
    pub(crate) source_revision: i64,
    pub(crate) kind: &'a str,
    pub(crate) db_name: &'a str,
    pub(crate) env_url_key: &'a str,
    pub(crate) value: &'a str,
}

impl OriginInput<'_> {
    fn aad(&self) -> Result<Vec<u8>, SecretError> {
        let fields = [self.kind, self.db_name, self.env_url_key, self.value];
        if fields
            .iter()
            .any(|s| s.is_empty() || s.len() > MAX_FIELD_BYTES)
        {
            return Err(SecretError::Seal);
        }

        // Allocate once so growing the buffer cannot leave copies of the URL.
        let size = DOMAIN.len()
            + 2 * size_of::<i64>()
            + fields
                .iter()
                .map(|s| size_of::<u32>() + s.len())
                .sum::<usize>();
        let mut aad = Vec::with_capacity(size);
        aad.extend_from_slice(DOMAIN);
        aad.extend_from_slice(&self.project_id.to_be_bytes());
        aad.extend_from_slice(&self.source_revision.to_be_bytes());
        for field in fields {
            let len = u32::try_from(field.len()).map_err(|_| SecretError::Seal)?;
            aad.extend_from_slice(&len.to_be_bytes());
            aad.extend_from_slice(field.as_bytes());
        }
        Ok(aad)
    }
}

impl SecretKey {
    // Only explicit activation may issue a proof. Startup must never enroll a source.
    #[cfg_attr(not(test), allow(dead_code))]
    pub(crate) fn origin_tag(
        &self,
        input: &OriginInput<'_>,
    ) -> Result<[u8; PROOF_LEN], SecretError> {
        let sealed = self.seal_for("", &input.aad()?)?;
        sealed.as_bytes().try_into().map_err(|_| SecretError::Seal)
    }

    pub(crate) fn verify_origin(&self, input: &OriginInput<'_>, tag: &[u8]) -> bool {
        tag.len() == PROOF_LEN
            && input
                .aad()
                .is_ok_and(|aad| self.open_for(tag, &aad).is_ok())
    }
}
