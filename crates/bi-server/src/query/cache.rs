//! Widget results kept for a short while, so a dashboard opened by many
//! people at once runs each query once. Only a full (`ok`) result of up to
//! 1 MB is kept; the whole cache is bounded at 8 MB counted in bytes.
//!
//! Reading the cache comes after the folder check, so a user only ever gets
//! a result they could have run.

use std::sync::Arc;
use std::time::Duration;

use axum::body::Bytes;
use bi_engine::limits::Output;
use moka::sync::Cache;

use crate::query::filters::FilterValues;

const TTL: Duration = Duration::from_secs(60);
const MAX_BYTES: u64 = 8 * 1024 * 1024;
const MAX_ENTRY_BYTES: usize = 1024 * 1024;

/// The widget and the filter values it ran with.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct Key {
    widget_id: i64,
    filters: FilterValues,
}

/// Where a widget lives, so a change to its dashboard or project drops it.
#[derive(Debug, Clone, Copy)]
pub struct Owner {
    pub widget_id: i64,
    pub dashboard_id: i64,
    pub project_id: i64,
}

#[derive(Debug, Clone)]
struct Entry {
    owner: Owner,
    chunks: Arc<[Bytes]>,
}

#[derive(Clone)]
pub struct ResultCache(Cache<Key, Entry>);

impl ResultCache {
    pub fn new() -> Self {
        Self::with_ttl(TTL)
    }

    fn with_ttl(ttl: Duration) -> Self {
        Self(
            Cache::builder()
                .max_capacity(MAX_BYTES)
                .weigher(|key: &Key, entry: &Entry| weight(key, entry))
                .time_to_live(ttl)
                .support_invalidation_closures()
                .build(),
        )
    }

    /// Frees expired and forgotten entries now. `moka` does this only while
    /// the cache is in use, so without a sweep the last results of a busy
    /// minute stay in memory through a quiet hour.
    pub fn sweep(&self) {
        self.0.run_pending_tasks();
    }

    pub fn get(&self, widget_id: i64, filters: &FilterValues) -> Option<Vec<Bytes>> {
        let key = Key {
            widget_id,
            filters: filters.clone(),
        };
        self.0.get(&key).map(|entry| entry.chunks.to_vec())
    }

    /// Turns a run's output into body chunks, keeping a copy when it is a
    /// full result small enough to cache.
    pub fn keep(&self, owner: Owner, filters: FilterValues, output: Output) -> Vec<Bytes> {
        let size: usize = output.chunks.iter().map(Vec::len).sum();
        if output.truncated || size > MAX_ENTRY_BYTES {
            return output.chunks.into_iter().map(Bytes::from).collect();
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
        let key = Key {
            widget_id: owner.widget_id,
            filters,
        };
        let body = chunks.to_vec();
        self.0.insert(key, Entry { owner, chunks });
        body
    }

    pub fn forget_widget(&self, widget_id: i64) {
        self.forget(move |owner| owner.widget_id == widget_id);
    }

    pub fn forget_dashboard(&self, dashboard_id: i64) {
        self.forget(move |owner| owner.dashboard_id == dashboard_id);
    }

    pub fn forget_project(&self, project_id: i64) {
        self.forget(move |owner| owner.project_id == project_id);
    }

    /// Entries already kept stop being returned at once; their memory is
    /// freed by the cache's next maintenance pass.
    fn forget(&self, matches: impl Fn(&Owner) -> bool + Send + Sync + 'static) {
        if let Err(error) = self
            .0
            .invalidate_entries_if(move |_, entry| matches(&entry.owner))
        {
            // Only possible if the builder above lost
            // `support_invalidation_closures`; clear rather than serve stale.
            tracing::error!(%error, "cache invalidation failed; clearing the cache");
            self.0.invalidate_all();
        }
    }
}

/// The bytes an entry holds: the body and the filter values in its key.
fn weight(key: &Key, entry: &Entry) -> u32 {
    let body: usize = entry.chunks.iter().map(Bytes::len).sum();
    let filters: usize = key
        .filters
        .iter()
        .map(|(name, values)| name.len() + values.iter().map(String::len).sum::<usize>())
        .sum();
    u32::try_from(body + filters).unwrap_or(u32::MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    const OWNER: Owner = Owner {
        widget_id: 1,
        dashboard_id: 10,
        project_id: 100,
    };

    fn output(bytes: usize, truncated: bool) -> Output {
        Output {
            chunks: vec![vec![b'x'; bytes]],
            rows: 1,
            truncated,
        }
    }

    fn filters(city: &str) -> FilterValues {
        FilterValues::from([("city".to_owned(), vec![city.to_owned()])])
    }

    #[test]
    fn a_kept_result_comes_back_for_the_same_values_only() {
        let cache = ResultCache::new();
        let body = cache.keep(OWNER, filters("Riyadh"), output(10, false));
        assert_eq!(body.concat(), vec![b'x'; 10]);
        assert_eq!(
            cache.get(1, &filters("Riyadh")).unwrap().concat(),
            body.concat()
        );
        assert!(cache.get(1, &filters("Jeddah")).is_none());
        assert!(cache.get(2, &filters("Riyadh")).is_none());
        assert!(cache.get(1, &FilterValues::new()).is_none());
    }

    #[test]
    fn cut_and_large_results_are_sent_but_not_kept() {
        let cache = ResultCache::new();
        let body = cache.keep(OWNER, filters("a"), output(10, true));
        assert_eq!(body.concat().len(), 10);
        cache.keep(OWNER, filters("b"), output(MAX_ENTRY_BYTES + 1, false));
        assert!(cache.get(1, &filters("a")).is_none());
        assert!(cache.get(1, &filters("b")).is_none());
        assert!(
            cache
                .keep(OWNER, filters("c"), output(MAX_ENTRY_BYTES, false))
                .len()
                == 1
        );
        assert!(cache.get(1, &filters("c")).is_some());
    }

    #[test]
    fn a_change_drops_the_entries_below_it() {
        let cache = ResultCache::new();
        let other = Owner {
            widget_id: 2,
            dashboard_id: 20,
            project_id: 100,
        };
        let keep_both = |cache: &ResultCache| {
            cache.keep(OWNER, filters("a"), output(1, false));
            cache.keep(other, filters("a"), output(1, false));
        };
        keep_both(&cache);
        cache.forget_widget(1);
        assert!(cache.get(1, &filters("a")).is_none());
        assert!(cache.get(2, &filters("a")).is_some());

        keep_both(&cache);
        cache.forget_dashboard(20);
        assert!(cache.get(1, &filters("a")).is_some());
        assert!(cache.get(2, &filters("a")).is_none());

        keep_both(&cache);
        cache.forget_project(100);
        assert!(cache.get(1, &filters("a")).is_none());
        assert!(cache.get(2, &filters("a")).is_none());
    }

    #[test]
    fn an_expired_entry_is_freed_by_a_sweep_without_any_request() {
        let cache = ResultCache::with_ttl(Duration::from_millis(50));
        cache.keep(OWNER, filters("a"), output(1000, false));
        cache.0.run_pending_tasks();
        assert!(cache.0.weighted_size() >= 1000);

        std::thread::sleep(Duration::from_millis(150));
        cache.sweep();
        assert_eq!(cache.0.weighted_size(), 0);
        assert_eq!(cache.0.entry_count(), 0);
    }

    #[test]
    fn the_byte_limit_holds() {
        let cache = ResultCache::new();
        let entry = 600 * 1024;
        for i in 0..40 {
            cache.keep(OWNER, filters(&i.to_string()), output(entry, false));
        }
        cache.0.run_pending_tasks();
        assert!(cache.0.weighted_size() <= MAX_BYTES);
        // Thirteen entries of 600 KB fit in 8 MB; fourteen do not.
        assert!(cache.0.entry_count() <= 13);
        assert!(cache.0.entry_count() > 0);
    }
}
