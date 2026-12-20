use std::time::Duration;

use super::*;
use crate::query::cache::{LINKED_KEY_BYTES, MAX_BYTES, MAX_ENTRY_BYTES, TTL};

const REGION: LinkedValues<'static> = LinkedValues {
    owner: ValuesOwner {
        project_id: 10,
        dashboard_id: 20,
    },
    user_id: 30,
    revision: 40,
    definition: [5; 32],
    filter: "region",
    parent: None,
};

fn city(expires_at: Instant) -> LinkedValues<'static> {
    LinkedValues {
        filter: "city",
        parent: Some(("region", "east", expires_at)),
        ..REGION
    }
}

fn output(value: &[u8]) -> Output {
    Output {
        chunks: vec![value.to_vec()],
        rows: 1,
        truncated: false,
    }
}

#[test]
fn linked_lists_are_private_to_the_reader_source_and_relation() {
    let cache = ResultCache::new();
    let original = cache.keep_linked_at(REGION, output(b"east")).unwrap();
    let mut project = REGION;
    project.owner.project_id += 1;
    let mut board = REGION;
    board.owner.dashboard_id += 1;
    let mut reader = REGION;
    reader.user_id += 1;
    let mut revision = REGION;
    revision.revision += 1;
    let mut relation = REGION;
    relation.definition = [6; 32];
    let mut filter = REGION;
    filter.filter = "district";
    for other in [project, board, reader, revision, relation, filter] {
        assert!(cache.get_linked_at(other).is_none());
        cache.keep_linked_at(other, output(b"west")).unwrap();
    }
    let hit = cache.get_linked_at(REGION).unwrap();
    assert_eq!(hit.chunks.concat(), b"east");
    assert_eq!(hit.expires_at, original.expires_at);
}

#[test]
fn a_cut_independent_list_cannot_prove_membership() {
    let cache = ResultCache::new();
    let cut = || Output {
        truncated: true,
        ..output(b"partial")
    };
    let independent = cache.keep_values_at(
        REGION.revision,
        REGION.definition,
        REGION.owner,
        REGION.filter,
        cut(),
    );
    assert!(cache.get_linked_at(REGION).is_none());
    assert!(cache.keep_linked_at(REGION, cut()).is_none());
    assert!(cache.get_linked_at(REGION).is_none());

    let parent = cache.keep_linked_at(REGION, output(b"east")).unwrap();
    let key = city(parent.expires_at);
    assert!(cache.keep_linked_at(key, cut()).is_none());
    assert!(cache.get_linked_at(key).is_none());
    let old = cache.get_values_at(
        REGION.revision,
        REGION.definition,
        REGION.owner.dashboard_id,
        REGION.filter,
    );
    assert_eq!(old, Some(independent));
}

#[test]
fn the_child_requires_the_same_live_parent_and_exact_value() {
    let cache = ResultCache::with_ttl(Duration::from_secs(120));
    let before = Instant::now();
    let parent = cache.keep_linked_at(REGION, output(b"east,west")).unwrap();
    assert!(parent.expires_at <= Instant::now() + Duration::from_secs(60));
    assert!(parent.expires_at >= before + TTL);
    let key = city(parent.expires_at);
    let hit = cache.keep_linked_at(key, output(b"harbor")).unwrap();
    assert_eq!(hit.expires_at, parent.expires_at);
    assert_eq!(cache.get_linked_at(key).unwrap().chunks.concat(), b"harbor");
    for parent in [
        None,
        Some(("region", "west", parent.expires_at)),
        Some(("region", "east ", parent.expires_at)),
        Some(("district", "east", parent.expires_at)),
        Some(("region", "east", before)),
    ] {
        assert!(
            cache
                .get_linked_at(LinkedValues { parent, ..key })
                .is_none()
        );
    }

    // A late child must not attach itself to a refreshed list of regions.
    let refreshed = cache.keep_linked_at(REGION, output(b"east")).unwrap();
    assert!(cache.get_linked_at(key).is_none());
    assert!(cache.keep_linked_at(key, output(b"late")).is_none());
    assert!(cache.get_linked_at(city(refreshed.expires_at)).is_none());
}

#[test]
fn losing_only_the_parent_invalidates_an_otherwise_live_child() {
    let cache = ResultCache::new();
    let parent = cache.keep_linked_at(REGION, output(b"east")).unwrap();
    let key = city(parent.expires_at);
    cache.keep_linked_at(key, output(b"harbor")).unwrap();
    cache.entries.invalidate(&REGION.key().unwrap());
    assert!(cache.entries.contains_key(&key.key().unwrap()));
    assert!(cache.get_linked_at(key).is_none());
    assert!(cache.keep_linked_at(key, output(b"late")).is_none());
}

#[test]
fn an_expired_list_cannot_be_reused_or_authorize_a_late_write() {
    let cache = ResultCache::with_ttl(Duration::from_millis(50));
    let parent = cache.keep_linked_at(REGION, output(b"east")).unwrap();
    let key = city(parent.expires_at);
    cache.keep_linked_at(key, output(b"harbor")).unwrap();
    std::thread::sleep(Duration::from_millis(100));
    assert!(cache.get_linked_at(REGION).is_none());
    assert!(cache.get_linked_at(key).is_none());
    assert!(cache.keep_linked_at(key, output(b"late")).is_none());
}

#[test]
fn shared_invalidation_drops_both_lists_but_a_widget_edit_does_not() {
    let cache = ResultCache::new();
    let other = cache.clone();
    for by_dashboard in [true, false] {
        let parent = cache.keep_linked_at(REGION, output(b"east")).unwrap();
        let key = city(parent.expires_at);
        cache.keep_linked_at(key, output(b"harbor")).unwrap();
        other.forget_widget(REGION.owner.dashboard_id);
        assert!(cache.get_linked_at(key).is_some());
        if by_dashboard {
            other.forget_dashboard(REGION.owner.dashboard_id);
        } else {
            other.forget_project(REGION.owner.project_id);
        }
        assert!(cache.get_linked_at(REGION).is_none());
        assert!(cache.get_linked_at(key).is_none());
        assert!(cache.keep_linked_at(key, output(b"late")).is_none());
    }
}

#[test]
fn linked_keys_and_bodies_share_the_existing_byte_budget() {
    let cache = ResultCache::new();
    let large = vec![b'x'; MAX_ENTRY_BYTES];
    assert!(cache.keep_linked_at(REGION, output(&large)).is_none());
    assert!(cache.get_linked_at(REGION).is_none());
    let exact = &large[..MAX_ENTRY_BYTES - LINKED_KEY_BYTES];
    cache.keep_linked_at(REGION, output(exact)).unwrap();
    cache.entries.run_pending_tasks();
    assert_eq!(cache.entries.weighted_size(), MAX_ENTRY_BYTES as u64);
    let body = &large[..MAX_ENTRY_BYTES / 2];
    cache.keep_values_at(
        REGION.revision,
        REGION.definition,
        REGION.owner,
        REGION.filter,
        output(body),
    );
    for user_id in 1..=20 {
        let key = LinkedValues { user_id, ..REGION };
        cache.keep_linked_at(key, output(body)).unwrap();
    }
    cache.entries.run_pending_tasks();
    assert!(cache.entries.weighted_size() <= MAX_BYTES);
    assert!(cache.entries.entry_count() < 16);
}
