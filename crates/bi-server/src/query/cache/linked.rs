//! Linked filter lists are evidence for a selection. A child belongs to the exact
//! parent list checked before its query, even when a newer list has the same
//! filter names and values.

use super::{Bytes, Entry, Instant, Key, Output, ResultCache, ValuesOwner, digest};

#[derive(Clone, Copy)]
pub(crate) struct LinkedValues<'a> {
    pub(crate) owner: ValuesOwner,
    pub(crate) user_id: i64,
    pub(crate) revision: i64,
    /// Source, dashboard version, both filter definitions and the reader's role.
    pub(crate) definition: [u8; 32],
    pub(crate) filter: &'a str,
    /// Parent name, verified key (never its label), and the parent hit's deadline.
    pub(crate) parent: Option<(&'a str, &'a str, Instant)>,
}

pub(crate) struct LinkedHit {
    pub(crate) chunks: Vec<Bytes>,
    pub(crate) expires_at: Instant,
}

impl LinkedValues<'_> {
    fn key(self) -> Option<Key> {
        // Hash a structured identity so separators in values cannot alias
        // another pair, and the shared cache retains no raw parent value.
        let identity = (
            self.owner.project_id,
            self.owner.dashboard_id,
            self.user_id,
            self.revision,
            self.definition,
            self.filter,
            self.parent.map(|(name, value, _)| (name, value)),
        );
        Some(Key::Linked {
            digest: digest(&identity).ok()?,
            parent_expiry: self.parent.map(|(_, _, expiry)| expiry),
        })
    }

    fn parent_is_current(self, cache: &ResultCache) -> bool {
        let Some((filter, value, expiry)) = self.parent else {
            return true;
        };
        if value.is_empty() || expiry <= Instant::now() {
            return false;
        }
        let parent = Self {
            filter,
            parent: None,
            ..self
        };
        parent
            .key()
            .and_then(|key| cache.entries.get(&key))
            .is_some_and(|entry| entry.expires_at == expiry)
    }

    fn hit(self, cache: &ResultCache, entry: Entry) -> Option<LinkedHit> {
        // Inserting a child can itself evict the parent from the shared cache.
        if !self.parent_is_current(cache) {
            return None;
        }
        let expires_at = match self.parent {
            Some((_, _, expiry)) => expiry.min(entry.expires_at),
            None => entry.expires_at,
        };
        (expires_at > Instant::now()).then(|| LinkedHit {
            chunks: entry.chunks.to_vec(),
            expires_at,
        })
    }
}

impl ResultCache {
    pub(crate) fn get_linked_at(&self, key: LinkedValues<'_>) -> Option<LinkedHit> {
        let entry = self.entries.get(&key.key()?)?;
        key.hit(self, entry)
    }

    pub(crate) fn keep_linked_at(
        &self,
        key: LinkedValues<'_>,
        output: Output,
    ) -> Option<LinkedHit> {
        if !key.parent_is_current(self) {
            return None;
        }
        let entry = self
            .try_insert(key.key()?, key.owner.scope(), output)
            .ok()?;
        key.hit(self, entry)
    }
}

#[cfg(test)]
#[path = "linked_tests.rs"]
mod tests;
