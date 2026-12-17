use super::*;

#[tokio::test]
async fn a_late_write_after_revoke_and_restore_cannot_replace_the_current_result() {
    use crate::test_support::{self, fixtures, signed_in};
    use bi_store::models::Role;

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let (viewer, _) = signed_in(pool, "v@example.test", Role::Viewer, 3600)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "A", 0).await;
    fixtures::grant_folder(pool, viewer.id, folder.id).await;
    let project = fixtures::project(pool, "alpha", true).await;
    let board = fixtures::dashboard(pool, folder.id, "D").await;
    let card = fixtures::sql_widget(pool, board.id, project.id, "SELECT 1").await;
    let owner = Owner {
        widget_id: card.id,
        dashboard_id: board.id,
        project_id: project.id,
    };
    let output = |byte| Output {
        chunks: vec![vec![byte]],
        rows: 1,
        truncated: false,
    };
    let cache = &state.cache;
    let (before, key) =
        test_support::warm_widget(&state, owner, FilterValues::new(), output(1)).await;
    assert!(cache.get_at(before, card.id, &key).is_some());
    sqlx::query("UPDATE field_state SET lock_revision = lock_revision + 1 WHERE id = 1")
        .execute(pool)
        .await
        .unwrap();
    assert_eq!(generation(pool).await.unwrap(), before);
    fixtures::revoke_folder(pool, viewer.id, folder.id).await;
    fixtures::grant_folder(pool, viewer.id, folder.id).await;
    let after = generation(pool).await.unwrap();
    assert!(after > before);
    assert!(cache.get_at(after, card.id, &key).is_none());
    let current = cache.keep_at(after, owner, key.clone(), output(2));
    cache.keep_at(before, owner, key.clone(), output(3));
    assert_eq!(cache.get_at(after, card.id, &key), Some(current));
}

const REVISION: i64 = 7;
const LIST_DEFINITION: [u8; 32] = [3; 32];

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
    let body = cache.keep_at(REVISION, OWNER, filters("Riyadh"), output(10, false));
    assert_eq!(body.concat(), vec![b'x'; 10]);
    assert_eq!(
        cache
            .get_at(REVISION, 1, &filters("Riyadh"))
            .unwrap()
            .concat(),
        body.concat()
    );
    assert!(cache.get_at(REVISION, 1, &filters("Jeddah")).is_none());
    assert!(cache.get_at(REVISION, 2, &filters("Riyadh")).is_none());
    assert!(cache.get_at(REVISION, 1, &FilterValues::new()).is_none());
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
    cache.keep_at(REVISION, OWNER, key(today), output(10, false));
    assert!(cache.get_at(REVISION, 1, &key(today)).is_some());
    assert!(
        cache
            .get_at(REVISION, 1, &key(dates::plus_seconds(today, 86_400)))
            .is_none()
    );
}

#[test]
fn cut_and_large_results_are_sent_but_not_kept() {
    let cache = ResultCache::new();
    let body = cache.keep_at(REVISION, OWNER, filters("a"), output(10, true));
    assert_eq!(body.concat().len(), 10);
    cache.keep_at(
        REVISION,
        OWNER,
        filters("b"),
        output(MAX_ENTRY_BYTES + 1, false),
    );
    assert!(cache.get_at(REVISION, 1, &filters("a")).is_none());
    assert!(cache.get_at(REVISION, 1, &filters("b")).is_none());
    assert!(
        cache
            .keep_at(
                REVISION,
                OWNER,
                filters("c"),
                output(MAX_ENTRY_BYTES, false)
            )
            .len()
            == 1
    );
    assert!(cache.get_at(REVISION, 1, &filters("c")).is_some());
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
        cache.keep_at(REVISION, OWNER, filters("a"), output(1, false));
        cache.keep_at(REVISION, other, filters("a"), output(1, false));
    };
    keep_both(&cache);
    cache.forget_widget(1);
    assert!(cache.get_at(REVISION, 1, &filters("a")).is_none());
    assert!(cache.get_at(REVISION, 2, &filters("a")).is_some());

    keep_both(&cache);
    cache.forget_dashboard(20);
    assert!(cache.get_at(REVISION, 1, &filters("a")).is_some());
    assert!(cache.get_at(REVISION, 2, &filters("a")).is_none());

    keep_both(&cache);
    cache.forget_project(100);
    assert!(cache.get_at(REVISION, 1, &filters("a")).is_none());
    assert!(cache.get_at(REVISION, 2, &filters("a")).is_none());
}

const LIST_OWNER: ValuesOwner = ValuesOwner {
    dashboard_id: 10,
    project_id: 100,
};

#[test]
fn a_value_list_and_a_widget_result_never_share_an_entry() {
    let cache = ResultCache::new();
    let list =
        |dashboard, name: &str| cache.get_values_at(REVISION, LIST_DEFINITION, dashboard, name);
    // A widget whose id is the dashboard's, with no filter values: the
    // nearest thing to the key of the list.
    let widget = Owner {
        widget_id: 10,
        dashboard_id: 10,
        project_id: 100,
    };
    cache.keep_at(REVISION, widget, FilterValues::new(), output(1, false));
    assert!(list(10, "city").is_none());

    let body = cache.keep_values_at(
        REVISION,
        LIST_DEFINITION,
        LIST_OWNER,
        "city",
        output(7, false),
    );
    assert_eq!(body.concat().len(), 7);
    assert_eq!(list(10, "city").unwrap().concat().len(), 7);
    assert_eq!(
        cache
            .get_at(REVISION, 10, &FilterValues::new())
            .unwrap()
            .concat()
            .len(),
        1
    );
    assert!(list(10, "day").is_none());
    assert!(list(11, "city").is_none());
}

#[test]
fn a_change_drops_the_value_lists_below_it() {
    let cache = ResultCache::new();
    let list =
        |dashboard, name: &str| cache.get_values_at(REVISION, LIST_DEFINITION, dashboard, name);
    let other = ValuesOwner {
        dashboard_id: 20,
        project_id: 200,
    };
    let keep_both = |cache: &ResultCache| {
        cache.keep_values_at(
            REVISION,
            LIST_DEFINITION,
            LIST_OWNER,
            "city",
            output(1, false),
        );
        cache.keep_values_at(REVISION, LIST_DEFINITION, other, "city", output(1, false));
    };
    keep_both(&cache);
    // A widget's own id is not a list's.
    cache.forget_widget(10);
    assert!(list(10, "city").is_some());

    cache.forget_dashboard(10);
    assert!(list(10, "city").is_none());
    assert!(list(20, "city").is_some());

    keep_both(&cache);
    cache.forget_project(200);
    assert!(list(10, "city").is_some());
    assert!(list(20, "city").is_none());
}

#[test]
fn a_cut_value_list_is_kept_like_a_whole_one() {
    let cache = ResultCache::new();
    let body = cache.keep_values_at(REVISION, LIST_DEFINITION, LIST_OWNER, "a", output(10, true));
    assert_eq!(body.concat().len(), 10);
    assert_eq!(
        cache
            .get_values_at(REVISION, LIST_DEFINITION, 10, "a")
            .unwrap()
            .concat()
            .len(),
        10
    );
}

#[test]
fn a_large_value_list_is_sent_but_not_kept() {
    let cache = ResultCache::new();
    let list =
        |dashboard, name: &str| cache.get_values_at(REVISION, LIST_DEFINITION, dashboard, name);
    let body = cache.keep_values_at(
        REVISION,
        LIST_DEFINITION,
        LIST_OWNER,
        "b",
        output(MAX_ENTRY_BYTES + 1, false),
    );
    assert_eq!(body.concat().len(), MAX_ENTRY_BYTES + 1);
    assert!(list(10, "b").is_none());
    let cut = cache.keep_values_at(
        REVISION,
        LIST_DEFINITION,
        LIST_OWNER,
        "c",
        output(MAX_ENTRY_BYTES + 1, true),
    );
    assert_eq!(cut.concat().len(), MAX_ENTRY_BYTES + 1);
    assert!(list(10, "c").is_none());
}

#[test]
fn a_sweep_tracks_the_last_cacheable_write_across_handles() {
    let cache = ResultCache::with_ttl(Duration::from_secs(2));
    let interval = Duration::from_secs(10);
    assert_eq!(cache.sweep(interval), interval);
    cache.keep_at(REVISION, OWNER, filters("a"), output(1024, true));
    assert_eq!(cache.sweep(interval), interval);

    let other = cache.clone();
    let body = other.keep_at(REVISION, OWNER, filters("a"), output(1024, false));
    assert!(cache.sweep(interval) <= Duration::from_secs(2));
    assert_eq!(cache.get_at(REVISION, 1, &filters("a")), Some(body));
    assert_eq!(cache.sweep(Duration::ZERO), Duration::ZERO);
}

#[test]
fn an_expired_entry_is_freed_by_a_sweep_without_any_request() {
    let cache = ResultCache::with_ttl(Duration::from_millis(50));
    cache.keep_at(REVISION, OWNER, filters("a"), output(1000, false));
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
        cache.keep_at(
            REVISION,
            OWNER,
            filters(&i.to_string()),
            output(entry, false),
        );
    }
    cache.entries.run_pending_tasks();
    assert!(cache.entries.weighted_size() <= MAX_BYTES);
    // Thirteen entries of 600 KB fit in 8 MB; fourteen do not.
    assert!(cache.entries.entry_count() <= 13);
    assert!(cache.entries.entry_count() > 0);
}

#[tokio::test]
async fn connection_rotation_on_the_same_project_changes_the_key() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let mut project = crate::test_support::fixtures::project(&state.pool, "alpha", true).await;
    let first = definition(&project, "SELECT 1").unwrap();
    project.db_name.push_str("_replacement");
    let second = definition(&project, "SELECT 1").unwrap();
    assert_ne!(first, second);
    let values = filters("Riyadh");
    let key = widget_key(&values, &first).unwrap();
    assert_eq!(execution_values(&key, &first).unwrap(), values);
    assert!(execution_values(&key, &second).is_err());
    assert!(widget_key(&key, &second).is_err());
}

#[test]
fn an_unsigned_entry_cannot_answer_a_signed_lookup() {
    let cache = ResultCache::new();
    let values = filters("Riyadh");
    let key = widget_key(&values, &[9; 32]).unwrap();
    let raw = cache.keep_at(REVISION, OWNER, values.clone(), output(5, false));
    assert_eq!(cache.get_at(REVISION, OWNER.widget_id, &values), Some(raw));
    assert!(cache.get_at(REVISION, OWNER.widget_id, &key).is_none());
    let signed = cache.keep_at(REVISION, OWNER, key.clone(), output(8, false));
    assert_eq!(cache.get_at(REVISION, OWNER.widget_id, &key), Some(signed));
}
