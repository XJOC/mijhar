//! Widget results and filter value lists kept for a short while, so a
//! dashboard opened by many people at once runs each query once. A widget's
//! result and a linked list must be whole. Only independent filters may
//! reuse a cut list. All share the 8 MiB cache and 1 MiB entry limit.
//!
//! Reading the cache comes after the folder check, so a user only ever gets
//! a result they could have run.

use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use axum::body::Bytes;
use bi_engine::limits::Output;
use bi_store::models::Project;
use moka::sync::Cache;
use sha2::{Digest, Sha256};
use sqlx::SqlitePool;

use crate::error::AppError;
use crate::query::filters::FilterValues;

mod linked;
pub(crate) use linked::{LinkedHit, LinkedValues};

pub(crate) async fn generation(pool: &SqlitePool) -> Result<i64, AppError> {
    // Delivery follows access changes only. An unrelated edit lock must not invalidate a link.
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
            .fetch_one(pool)
            .await
            .map_err(bi_store::StoreError::from)?,
    )
}

// Connection edits on an unprotected project need not advance field_state.
// Keep only a digest, never connection fields or SQL, in the shared cache.
pub(crate) fn definition(
    project: &Project,
    query: impl serde::Serialize,
) -> Result<[u8; 32], AppError> {
    let identity = (
        project.id,
        &project.kind,
        &project.env_url_key,
        &project.db_host,
        project.db_port,
        &project.db_user,
        &project.db_name,
        project.max_rows,
        project.max_bytes,
        project
            .db_password_enc
            .as_ref()
            .map(|sealed| sealed.as_bytes()),
        query,
    );
    digest(&identity)
}

fn digest(value: &impl serde::Serialize) -> Result<[u8; 32], AppError> {
    let bytes = serde_json::to_vec(value).map_err(|_| AppError::Internal("cache definition"))?;
    Ok(Sha256::digest(bytes).into())
}

const DEFINITION: &str = "\0definition";

pub(crate) fn widget_key(
    values: &FilterValues,
    digest: &[u8; 32],
) -> Result<FilterValues, AppError> {
    if values.contains_key(DEFINITION) {
        return Err(AppError::InvalidInput);
    }
    let mut key = values.clone();
    key.insert(DEFINITION.into(), vec![crate::auth::hex::encode(digest)]);
    Ok(key)
}

pub(crate) fn execution_values(
    key: &FilterValues,
    digest: &[u8; 32],
) -> Result<FilterValues, AppError> {
    let mut values = key.clone();
    if values.remove(DEFINITION) != Some(vec![crate::auth::hex::encode(digest)]) {
        return Err(AppError::PublicLinkNotFound);
    }
    Ok(values)
}

const TTL: Duration = Duration::from_secs(60);
const MAX_BYTES: u64 = 8 * 1024 * 1024;
const MAX_ENTRY_BYTES: usize = 1024 * 1024;
const LINKED_KEY_BYTES: usize = size_of::<Key>();

/// A linked list cannot be answered by an independent list or a widget.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
enum Key {
    /// A widget and the filter values it ran with.
    Widget {
        revision: i64,
        widget_id: i64,
        filters: FilterValues,
    },
    /// The list of values of one filter of a dashboard.
    Values {
        revision: i64,
        definition: [u8; 32],
        dashboard_id: i64,
        filter: String,
    },
    Linked {
        digest: [u8; 32],
        parent_expiry: Option<Instant>,
    },
}

/// Where a widget lives, so a change to its dashboard or project drops it.
#[derive(Debug, Clone, Copy)]
pub struct Owner {
    pub widget_id: i64,
    pub dashboard_id: i64,
    pub project_id: i64,
}

/// Where a filter's value list lives: its dashboard, and the project its
/// query reads from.
#[derive(Debug, Clone, Copy)]
pub struct ValuesOwner {
    pub dashboard_id: i64,
    pub project_id: i64,
}

impl ValuesOwner {
    fn scope(self) -> Scope {
        Scope {
            widget_id: None,
            dashboard_id: self.dashboard_id,
            project_id: self.project_id,
        }
    }
}

/// What a change is matched against: a widget's id is there for a widget
/// result only, so dropping a widget leaves the lists alone.
#[derive(Debug, Clone, Copy)]
struct Scope {
    widget_id: Option<i64>,
    dashboard_id: i64,
    project_id: i64,
}

#[derive(Debug, Clone)]
struct Entry {
    scope: Scope,
    chunks: Arc<[Bytes]>,
    expires_at: Instant,
}

#[derive(Clone)]
pub struct ResultCache {
    entries: Cache<Key, Entry>,
    // One deadline for the tail of a burst, shared by all request handlers.
    last_expiry: Arc<Mutex<Option<Instant>>>,
}

impl ResultCache {
    pub fn new() -> Self {
        Self::with_ttl(TTL)
    }

    fn with_ttl(ttl: Duration) -> Self {
        Self {
            entries: Cache::builder()
                .max_capacity(MAX_BYTES)
                .weigher(|key: &Key, entry: &Entry| weight(key, entry))
                .time_to_live(ttl.min(TTL))
                .support_invalidation_closures()
                .build(),
            last_expiry: Arc::default(),
        }
    }

    /// Keep sweeping during traffic, then wake at the last entry's expiry
    /// even if it falls between ticks. Moka alone decides what has expired.
    pub(crate) fn sweep(&self, interval: Duration) -> Duration {
        let delay = self
            .last_expiry
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .and_then(|deadline| deadline.checked_duration_since(Instant::now()))
            .map_or(interval, |left| left.min(interval));
        self.entries.run_pending_tasks();
        // Eviction can drop the logical weight to zero while a deferred
        // reference still holds all the chunks until another maintenance pass.
        self.entries.run_pending_tasks();
        delay
    }

    pub(crate) fn get_at(
        &self,
        revision: i64,
        widget_id: i64,
        filters: &FilterValues,
    ) -> Option<Vec<Bytes>> {
        let key = Key::Widget {
            revision,
            widget_id,
            filters: filters.clone(),
        };
        self.chunks(&key)
    }

    pub(crate) fn get_values_at(
        &self,
        revision: i64,
        definition: [u8; 32],
        dashboard_id: i64,
        filter: &str,
    ) -> Option<Vec<Bytes>> {
        self.chunks(&Key::Values {
            revision,
            definition,
            dashboard_id,
            filter: filter.to_owned(),
        })
    }

    fn chunks(&self, key: &Key) -> Option<Vec<Bytes>> {
        self.entries.get(key).map(|entry| entry.chunks.to_vec())
    }

    /// Turns a run's output into body chunks, keeping a copy when it is a
    /// full result small enough to cache.
    pub(crate) fn keep_at(
        &self,
        revision: i64,
        owner: Owner,
        filters: FilterValues,
        output: Output,
    ) -> Vec<Bytes> {
        let key = Key::Widget {
            revision,
            widget_id: owner.widget_id,
            filters,
        };
        let scope = Scope {
            widget_id: Some(owner.widget_id),
            dashboard_id: owner.dashboard_id,
            project_id: owner.project_id,
        };
        self.keep_as(key, scope, output)
    }

    /// `keep_at` for the value list of `filter`. A list cut at its limit is kept
    /// as well: the same query cut the same way gives the same list.
    pub(crate) fn keep_values_at(
        &self,
        revision: i64,
        definition: [u8; 32],
        owner: ValuesOwner,
        filter: &str,
        output: Output,
    ) -> Vec<Bytes> {
        let key = Key::Values {
            revision,
            definition,
            dashboard_id: owner.dashboard_id,
            filter: filter.to_owned(),
        };
        self.keep_as(key, owner.scope(), output)
    }

    fn keep_as(&self, key: Key, scope: Scope, output: Output) -> Vec<Bytes> {
        match self.try_insert(key, scope, output) {
            Ok(entry) => entry.chunks.to_vec(),
            Err(output) => output.chunks.into_iter().map(Bytes::from).collect(),
        }
    }

    // Return the original output for callers that may still deliver a cache miss.
    fn try_insert(&self, key: Key, scope: Scope, output: Output) -> Result<Entry, Output> {
        let limit = match key {
            Key::Linked { .. } => MAX_ENTRY_BYTES - LINKED_KEY_BYTES,
            _ => MAX_ENTRY_BYTES,
        };
        if (output.truncated && !matches!(key, Key::Values { .. }))
            || output.chunks.iter().map(Vec::len).sum::<usize>() > limit
        {
            return Err(output);
        }
        // A chunk is allocated larger than what it ends up holding; a kept
        // copy is trimmed so its weight is the memory it really takes.
        let chunks: Arc<[Bytes]> = output
            .chunks
            .into_iter()
            .map(|mut chunk| {
                chunk.shrink_to_fit();
                Bytes::from(chunk)
            })
            .collect();
        let ttl = self.entries.policy().time_to_live().unwrap_or(TTL);
        let entry = Entry {
            scope,
            chunks,
            expires_at: Instant::now() + ttl,
        };
        self.entries.insert(key, entry.clone());
        let mut expiry = self
            .last_expiry
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        *expiry = Some(Instant::now() + ttl);
        Ok(entry)
    }

    pub fn forget_widget(&self, widget_id: i64) {
        self.forget(move |scope| scope.widget_id == Some(widget_id));
    }

    /// `forget_widget` for every card that shows one question.
    pub fn forget_widgets(&self, widget_ids: Vec<i64>) {
        if widget_ids.is_empty() {
            return;
        }
        self.forget(move |scope| {
            scope
                .widget_id
                .is_some_and(|widget_id| widget_ids.contains(&widget_id))
        });
    }

    pub fn forget_dashboard(&self, dashboard_id: i64) {
        self.forget(move |scope| scope.dashboard_id == dashboard_id);
    }

    pub fn forget_project(&self, project_id: i64) {
        self.forget(move |scope| scope.project_id == project_id);
    }

    /// Entries already kept stop being returned at once; their memory is
    /// freed by the cache's next maintenance pass.
    fn forget(&self, matches: impl Fn(&Scope) -> bool + Send + Sync + 'static) {
        if let Err(error) = self
            .entries
            .invalidate_entries_if(move |_, entry| matches(&entry.scope))
        {
            // Only possible if the builder above lost
            // `support_invalidation_closures`; clear rather than serve stale.
            tracing::error!(%error, "cache invalidation failed; clearing the cache");
            self.entries.invalidate_all();
        }
    }
}

/// Count the body and the names or fixed-size identity retained in its key.
fn weight(key: &Key, entry: &Entry) -> u32 {
    let body: usize = entry.chunks.iter().map(Bytes::len).sum();
    let named: usize = match key {
        Key::Widget { filters, .. } => filters
            .iter()
            .map(|(name, values)| name.len() + values.iter().map(String::len).sum::<usize>())
            .sum(),
        Key::Values { filter, .. } => filter.len(),
        Key::Linked { .. } => LINKED_KEY_BYTES,
    };
    u32::try_from(body + named).unwrap_or(u32::MAX)
}

#[cfg(test)]
mod revision_tests;
