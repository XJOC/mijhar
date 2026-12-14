//! Widget results and filter value lists kept for a short while, so a
//! dashboard opened by many people at once runs each query once. A widget's
//! result is kept only when it is whole; a value list is kept whether it was
//! cut at its row or byte limit or not, since a cut list is what the
//! engine answers every time anyway. Any entry is up to 1 MB, and the whole
//! cache is bounded at 8 MB counted in bytes, lists included.
//!
//! Reading the cache comes after the folder check, so a user only ever gets
//! a result they could have run.

use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use axum::body::Bytes;
use bi_engine::limits::Output;
use moka::sync::Cache;

use crate::query::filters::FilterValues;

const TTL: Duration = Duration::from_secs(60);
const MAX_BYTES: u64 = 8 * 1024 * 1024;
const MAX_ENTRY_BYTES: usize = 1024 * 1024;

/// What an entry answers. A list's key holds the dashboard, which no widget
/// key does, so the two kinds never meet.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
enum Key {
    /// A widget and the filter values it ran with.
    Widget {
        widget_id: i64,
        filters: FilterValues,
    },
    /// The list of values of one filter of a dashboard.
    Values { dashboard_id: i64, filter: String },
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
                .time_to_live(ttl)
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

    pub fn get(&self, widget_id: i64, filters: &FilterValues) -> Option<Vec<Bytes>> {
        let key = Key::Widget {
            widget_id,
            filters: filters.clone(),
        };
        self.chunks(&key)
    }

    pub fn get_values(&self, dashboard_id: i64, filter: &str) -> Option<Vec<Bytes>> {
        let key = Key::Values {
            dashboard_id,
            filter: filter.to_owned(),
        };
        self.chunks(&key)
    }

    fn chunks(&self, key: &Key) -> Option<Vec<Bytes>> {
        self.entries.get(key).map(|entry| entry.chunks.to_vec())
    }

    /// Turns a run's output into body chunks, keeping a copy when it is a
    /// full result small enough to cache.
    pub fn keep(&self, owner: Owner, filters: FilterValues, output: Output) -> Vec<Bytes> {
        let key = Key::Widget {
            widget_id: owner.widget_id,
            filters,
        };
        let scope = Scope {
            widget_id: Some(owner.widget_id),
            dashboard_id: owner.dashboard_id,
            project_id: owner.project_id,
        };
        self.keep_as(key, scope, output, false)
    }

    /// `keep` for the value list of `filter`. A list cut at its limit is kept
    /// as well: the same query cut the same way gives the same list.
    pub fn keep_values(&self, owner: ValuesOwner, filter: &str, output: Output) -> Vec<Bytes> {
        let key = Key::Values {
            dashboard_id: owner.dashboard_id,
            filter: filter.to_owned(),
        };
        let scope = Scope {
            widget_id: None,
            dashboard_id: owner.dashboard_id,
            project_id: owner.project_id,
        };
        self.keep_as(key, scope, output, true)
    }

    /// `keep_cut` says whether a cut output may be kept. A cut card result
    /// is not: a card's rows are a partial answer, not the answer.
    fn keep_as(&self, key: Key, scope: Scope, output: Output, keep_cut: bool) -> Vec<Bytes> {
        let size: usize = output.chunks.iter().map(Vec::len).sum();
        if (output.truncated && !keep_cut) || size > MAX_ENTRY_BYTES {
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
        let body = chunks.to_vec();
        self.entries.insert(key, Entry { scope, chunks });
        let mut expiry = self
            .last_expiry
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        *expiry = self
            .entries
            .policy()
            .time_to_live()
            .map(|ttl| Instant::now() + ttl);
        body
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

/// The bytes an entry holds: the body and the names in its key.
fn weight(key: &Key, entry: &Entry) -> u32 {
    let body: usize = entry.chunks.iter().map(Bytes::len).sum();
    let named: usize = match key {
        Key::Widget { filters, .. } => filters
            .iter()
            .map(|(name, values)| name.len() + values.iter().map(String::len).sum::<usize>())
            .sum(),
        Key::Values { filter, .. } => filter.len(),
    };
    u32::try_from(body + named).unwrap_or(u32::MAX)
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
    fn today_and_tomorrow_are_two_keys_for_the_same_relative_value() {
        use crate::dates::{self, UtcOffset};
        use crate::query::filters::resolve_relative;

        let defined = [crate::test_support::fixtures::date_filter("day")];
        let sent = FilterValues::from([("day".to_owned(), vec!["@day:0".to_owned()])]);
        let time = |text: &str| {
            sqlx::types::chrono::NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
        };
        let today = time("2026-12-09 10:00:00");
        let key = |now| resolve_relative(&defined, &sent, now, UtcOffset::UTC).unwrap();

        let cache = ResultCache::new();
        cache.keep(OWNER, key(today), output(10, false));
        assert!(cache.get(1, &key(today)).is_some());
        assert!(
            cache
                .get(1, &key(dates::plus_seconds(today, 86_400)))
                .is_none()
        );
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

    const LIST_OWNER: ValuesOwner = ValuesOwner {
        dashboard_id: 10,
        project_id: 100,
    };

    #[test]
    fn a_value_list_and_a_widget_result_never_share_an_entry() {
        let cache = ResultCache::new();
        // A widget whose id is the dashboard's, with no filter values: the
        // nearest thing to the key of the list.
        let widget = Owner {
            widget_id: 10,
            dashboard_id: 10,
            project_id: 100,
        };
        cache.keep(widget, FilterValues::new(), output(1, false));
        assert!(cache.get_values(10, "city").is_none());

        let body = cache.keep_values(LIST_OWNER, "city", output(7, false));
        assert_eq!(body.concat().len(), 7);
        assert_eq!(cache.get_values(10, "city").unwrap().concat().len(), 7);
        assert_eq!(
            cache.get(10, &FilterValues::new()).unwrap().concat().len(),
            1
        );
        assert!(cache.get_values(10, "day").is_none());
        assert!(cache.get_values(11, "city").is_none());
    }

    #[test]
    fn a_change_drops_the_value_lists_below_it() {
        let cache = ResultCache::new();
        let other = ValuesOwner {
            dashboard_id: 20,
            project_id: 200,
        };
        let keep_both = |cache: &ResultCache| {
            cache.keep_values(LIST_OWNER, "city", output(1, false));
            cache.keep_values(other, "city", output(1, false));
        };
        keep_both(&cache);
        // A widget's own id is not a list's.
        cache.forget_widget(10);
        assert!(cache.get_values(10, "city").is_some());

        cache.forget_dashboard(10);
        assert!(cache.get_values(10, "city").is_none());
        assert!(cache.get_values(20, "city").is_some());

        keep_both(&cache);
        cache.forget_project(200);
        assert!(cache.get_values(10, "city").is_some());
        assert!(cache.get_values(20, "city").is_none());
    }

    #[test]
    fn a_cut_value_list_is_kept_like_a_whole_one() {
        let cache = ResultCache::new();
        let body = cache.keep_values(LIST_OWNER, "a", output(10, true));
        assert_eq!(body.concat().len(), 10);
        assert_eq!(cache.get_values(10, "a").unwrap().concat().len(), 10);
    }

    #[test]
    fn a_large_value_list_is_sent_but_not_kept() {
        let cache = ResultCache::new();
        let body = cache.keep_values(LIST_OWNER, "b", output(MAX_ENTRY_BYTES + 1, false));
        assert_eq!(body.concat().len(), MAX_ENTRY_BYTES + 1);
        assert!(cache.get_values(10, "b").is_none());
        let cut = cache.keep_values(LIST_OWNER, "c", output(MAX_ENTRY_BYTES + 1, true));
        assert_eq!(cut.concat().len(), MAX_ENTRY_BYTES + 1);
        assert!(cache.get_values(10, "c").is_none());
    }

    #[test]
    fn a_sweep_tracks_the_last_cacheable_write_across_handles() {
        let cache = ResultCache::with_ttl(Duration::from_secs(2));
        let interval = Duration::from_secs(10);
        assert_eq!(cache.sweep(interval), interval);
        cache.keep(OWNER, filters("a"), output(1024, true));
        assert_eq!(cache.sweep(interval), interval);

        let other = cache.clone();
        let body = other.keep(OWNER, filters("a"), output(1024, false));
        assert!(cache.sweep(interval) <= Duration::from_secs(2));
        assert_eq!(cache.get(1, &filters("a")), Some(body));
        assert_eq!(cache.sweep(Duration::ZERO), Duration::ZERO);
    }

    #[test]
    fn an_expired_entry_is_freed_by_a_sweep_without_any_request() {
        let cache = ResultCache::with_ttl(Duration::from_millis(50));
        cache.keep(OWNER, filters("a"), output(1000, false));
        cache.entries.run_pending_tasks();
        assert!(cache.entries.weighted_size() >= 1000);

        std::thread::sleep(Duration::from_millis(150));
        cache.sweep(Duration::from_secs(10));
        assert_eq!(cache.entries.weighted_size(), 0);
        assert_eq!(cache.entries.entry_count(), 0);
    }

    #[test]
    fn the_byte_limit_holds() {
        let cache = ResultCache::new();
        let entry = 600 * 1024;
        for i in 0..40 {
            cache.keep(OWNER, filters(&i.to_string()), output(entry, false));
        }
        cache.entries.run_pending_tasks();
        assert!(cache.entries.weighted_size() <= MAX_BYTES);
        // Thirteen entries of 600 KB fit in 8 MB; fourteen do not.
        assert!(cache.entries.entry_count() <= 13);
        assert!(cache.entries.entry_count() > 0);
    }
}
