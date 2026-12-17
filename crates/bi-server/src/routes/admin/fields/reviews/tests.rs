use super::super::{
    commit, impact,
    model::{Catalog, Decision, Draft, Impact, ImpactItem, Mode, Snapshot},
    plan, requests,
};
use super::*;
use crate::state::AppState;
use tokio::sync::{Barrier, Mutex};

fn page(count: usize, total: usize) -> Assessment {
    let items = (0..count)
        .map(|id| ImpactItem {
            kind: "role".into(),
            id: id as i64,
            title: String::new(),
            role_id: Some(7),
            effect: "hide".into(),
            count: 1,
        })
        .collect();
    Assessment {
        impact: Impact { items, total },
        stamp: [3; 32],
    }
}

fn conflict<T>(result: Result<T, AppError>) {
    assert!(matches!(result, Err(AppError::Conflict)));
}

#[test]
fn only_the_last_page_authorizes_confirmation() {
    let mut store = Reviews::default();
    assert_eq!(store.cursor("a", 1, None).unwrap(), 0);
    let first = store.issue("a", 1, None, &page(100, 201)).unwrap();
    assert!(first.review.is_none());
    let next = first.next.unwrap();
    conflict(store.consume("a", 1, &next));
    conflict(store.cursor("a", 1, Some("200")));
    assert_eq!(store.cursor("a", 1, Some(&next)).unwrap(), 100);
    let second = store.issue("a", 1, Some(&next), &page(100, 201)).unwrap();
    assert!(second.review.is_none());
    let last = second.next.unwrap();
    assert_ne!(next, last);
    conflict(store.cursor("a", 1, Some(&next)));
    assert_eq!(store.cursor("a", 1, Some(&last)).unwrap(), 200);
    let ticket = store.issue("a", 1, Some(&last), &page(1, 201)).unwrap();
    assert!(ticket.next.is_none());
    let review = ticket.review.unwrap();
    assert_ne!(last, review);
    conflict(store.cursor("a", 1, Some(&review)));
    conflict(store.consume("a", 1, &last));
    assert_eq!(store.consume("a", 1, &review).unwrap().stamp, [3; 32]);
    conflict(store.consume("a", 1, &review));
}

#[test]
fn wrong_owner_project_or_replaced_ticket_cannot_advance_or_confirm() {
    let mut store = Reviews::default();
    let next = store
        .issue("a", 1, None, &page(100, 101))
        .unwrap()
        .next
        .unwrap();
    for (owner, project) in [("b", 1), ("a", 2)] {
        conflict(store.cursor(owner, project, Some(&next)));
        conflict(store.issue(owner, project, Some(&next), &page(1, 101)));
    }
    let review = store
        .issue("a", 1, Some(&next), &page(1, 101))
        .unwrap()
        .review
        .unwrap();
    conflict(store.consume("b", 1, &review));
    conflict(store.consume("a", 2, &review));
    let new = store
        .issue("a", 2, None, &page(0, 0))
        .unwrap()
        .review
        .unwrap();
    conflict(store.consume("a", 1, &review));
    assert_eq!(store.consume("a", 2, &new).unwrap().stamp, [3; 32]);
}

#[test]
fn changed_stamp_even_at_same_total_or_missing_page_invalidates_chain() {
    let mut store = Reviews::default();
    let mut changed = page(1, 101);
    changed.stamp[31] ^= 1;
    for invalid in [changed, page(1, 102), page(0, 101), page(2, 101)] {
        let next = store
            .issue("a", 1, None, &page(100, 101))
            .unwrap()
            .next
            .unwrap();
        conflict(store.issue("a", 1, Some(&next), &invalid));
        conflict(store.cursor("a", 1, Some(&next)));
    }
    conflict(store.issue("a", 1, None, &page(101, 101)));
    conflict(store.issue("a", 1, None, &page(0, 1)));
}

#[test]
fn fixed_deadline_applies_during_assessment_and_after_rotation() {
    let start = Instant::now();
    let mut store = Reviews {
        now: Some(start),
        ..Default::default()
    };
    let first = page(100, 101);
    let a = store.issue("a", 1, None, &first).unwrap().next.unwrap();
    let b = store.issue("b", 1, None, &first).unwrap().next.unwrap();
    store.now = Some(start + Duration::from_secs(599));
    let last = page(1, 101);
    let review = store
        .issue("a", 1, Some(&a), &last)
        .unwrap()
        .review
        .unwrap();
    assert_eq!(store.cursor("b", 1, Some(&b)).unwrap(), 100);
    store.now = Some(start + Duration::from_secs(600));
    conflict(store.consume("a", 1, &review));
    conflict(store.issue("b", 1, Some(&b), &last));
}

#[test]
fn full_store_allows_replacement_without_evicting_live_reviews() {
    let start = Instant::now();
    let mut store = Reviews {
        now: Some(start),
        ..Default::default()
    };
    let empty = page(0, 0);
    for id in 0..1024 {
        store.issue(&id.to_string(), 1, None, &empty).unwrap();
    }
    assert!(matches!(
        store.issue("extra", 1, None, &empty),
        Err(AppError::ServerBusy)
    ));
    store.now = Some(start + Duration::from_secs(1));
    let review = store.issue("0", 2, None, &empty).unwrap().review.unwrap();
    store.now = Some(start + Duration::from_secs(600));
    store.issue("extra", 1, None, &empty).unwrap();
    assert_eq!(store.consume("0", 2, &review).unwrap().stamp, [3; 32]);
}

#[tokio::test]
async fn concurrent_replays_have_one_winner_at_each_transition() {
    let mut reviews = Reviews::default();
    let next = reviews
        .issue("a", 1, None, &page(100, 101))
        .unwrap()
        .next
        .unwrap();
    let store = Mutex::new(reviews);
    let barrier = Barrier::new(2);
    let advance = || async {
        assert_eq!(store.lock().await.cursor("a", 1, Some(&next)).unwrap(), 100);
        barrier.wait().await;
        store.lock().await.issue("a", 1, Some(&next), &page(1, 101))
    };
    let (one, two) = tokio::join!(advance(), advance());
    assert_ne!(one.is_ok(), two.is_ok());
    let review = one.or(two).unwrap().review.unwrap();
    let confirm = || async {
        barrier.wait().await;
        store.lock().await.consume("a", 1, &review)
    };
    let (one, two) = tokio::join!(confirm(), confirm());
    assert_ne!(one.is_ok(), two.is_ok());
    assert_eq!(one.or(two).unwrap().stamp, [3; 32]);
}

#[test]
fn losing_a_role_page_or_link_in_the_assessment_requires_a_restart() {
    use sha2::{Digest, Sha256};

    // The assessment owns the actual dependency hash. Model independent inputs here.
    let stamp = |components: [u8; 3]| -> [u8; 32] { Sha256::digest(components).into() };
    let mut first = page(100, 101);
    first.stamp = stamp([1, 1, 1]);
    for missing in [[0, 1, 1], [1, 0, 1], [1, 1, 0]] {
        let mut store = Reviews::default();
        let next = store.issue("a", 1, None, &first).unwrap().next.unwrap();
        let mut last = page(1, 101);
        last.stamp = stamp(missing);
        conflict(store.issue("a", 1, Some(&next), &last));
        last.stamp = first.stamp;
        conflict(store.issue("a", 1, Some(&next), &last));
    }
}

#[test]
fn losing_the_store_invalidates_both_kinds_of_ticket() {
    let mut store = Reviews::default();
    let next = store
        .issue("a", 1, None, &page(100, 101))
        .unwrap()
        .next
        .unwrap();
    let review = store
        .issue("b", 1, None, &page(100, 100))
        .unwrap()
        .review
        .unwrap();
    let mut restarted = Reviews::default();
    conflict(restarted.cursor("a", 1, Some(&next)));
    conflict(restarted.consume("b", 1, &review));
}

#[test]
fn consumption_does_not_extend_the_first_page_deadline() {
    let start = Instant::now();
    let mut store = Reviews {
        now: Some(start),
        ..Default::default()
    };
    let next = store
        .issue("a", 1, None, &page(100, 101))
        .unwrap()
        .next
        .unwrap();
    store.now = Some(start + Duration::from_secs(599));
    let review = store
        .issue("a", 1, Some(&next), &page(1, 101))
        .unwrap()
        .review
        .unwrap();
    let approval = store.consume("a", 1, &review).unwrap();
    let deadline = start + Duration::from_secs(600);
    approval.check(deadline - Duration::from_nanos(1)).unwrap();
    conflict(approval.check(deadline));
    conflict(approval.check(deadline + Duration::from_secs(1)));
    conflict(store.consume("a", 1, &review));
}

const DATA: &str = "
INSERT INTO projects(id,name,slug,db_name,db_host,db_port,db_user)
VALUES(71,'A','a','a','a.invalid',3306,'reader');
INSERT INTO roles(id,name) VALUES(71,'Reader');
INSERT INTO role_projects(role_id,project_id) VALUES(71,71);
INSERT INTO users(id,email) VALUES(71,'a@example.test');
INSERT INTO folders(id,name) VALUES(71,'Reports');
INSERT INTO dashboards_all(id,folder_id,title) VALUES(71,71,'A');
INSERT INTO questions_all(id,folder_id,project_id,title,chart_type,sql_query)
VALUES(71,71,71,'Shared','table','SELECT 1');
INSERT INTO widgets(id,dashboard_id,question_id) VALUES(71,71,71);
INSERT INTO public_links(dashboard_id,token_hash,created_by) VALUES(71,printf('%064d',71),71);
INSERT INTO report_schedules(dashboard_id,name,cadence,hour,next_run_at,created_by)
VALUES(71,'A','daily',1,'later',71);
";

async fn effects(pool: &sqlx::SqlitePool) -> (bool, bool, bool, bool) {
    sqlx::query_as("SELECT EXISTS(SELECT 1 FROM field_sources WHERE project_id=71),
        EXISTS(SELECT 1 FROM role_projects WHERE project_id=71 AND role_id=71),
        EXISTS(SELECT 1 FROM public_links WHERE dashboard_id=71),
        EXISTS(SELECT 1 FROM report_schedules WHERE dashboard_id=71 AND paused_at IS NULL AND next_run_at='later')")
        .fetch_one(pool).await.unwrap()
}

async fn preview(state: &AppState) -> (Snapshot, Draft, Catalog, Assessment) {
    use sqlx::Executor;

    state.pool.execute(DATA).await.unwrap();
    let before = requests::source(state, 71).await.unwrap();
    let draft = Draft {
        revision: before.revision,
        roles: before
            .roles
            .iter()
            .map(|r| Decision {
                role_id: r.id,
                mode: Mode::None,
                builder_only: None,
                tables: None,
            })
            .collect(),
    };
    let catalog = Catalog {
        tables: vec![],
        fingerprint: [1; 32],
    };
    let plan = plan::build(before.clone(), &draft, &catalog).unwrap();
    let mut conn = state.pool.acquire().await.unwrap();
    let assessment = impact::assess(&mut conn, &plan, 0).await.unwrap();
    (before, draft, catalog, assessment)
}

#[tokio::test]
async fn expiry_at_writer_after_assessment_or_before_commit_leaves_no_changes() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let (before, draft, catalog, assessment) = preview(&state).await;
    let start = Instant::now();
    let early = start + Duration::from_secs(599);
    let late = start + Duration::from_secs(600);
    for expire_at in 1..=4 {
        let mut store = Reviews {
            now: Some(start),
            ..Default::default()
        };
        let review = store
            .issue("a", 71, None, &assessment)
            .unwrap()
            .review
            .unwrap();
        store.now = Some(early);
        let approval = store.consume("a", 71, &review).unwrap();
        let tx = state.pool.begin_with("BEGIN IMMEDIATE").await.unwrap();
        let mut checks = 0;
        let result = commit::apply_reviewed(
            tx,
            &state,
            before.clone(),
            &draft,
            &catalog,
            approval,
            || {
                checks += 1;
                if checks >= expire_at { late } else { early }
            },
        )
        .await;
        conflict(store.consume("a", 71, &review));
        assert_eq!(checks, expire_at.min(3));
        let current = requests::source(&state, 71).await.unwrap();
        if expire_at <= 3 {
            conflict(result);
            assert_eq!(current.revision, before.revision);
            assert_eq!(current.write_revision, before.write_revision);
            assert_eq!(effects(&state.pool).await, (false, true, true, true));
        } else {
            assert_eq!(result.unwrap(), current.revision);
            assert!(current.revision > before.revision);
            assert_eq!(effects(&state.pool).await, (true, false, false, false));
        }
    }
}
