use super::*;
use crate::test_support::{fixtures, roles};

#[tokio::test]
async fn adding_a_viewer_between_pages_invalidates_the_cursor() {
    let case = Case::new().await;
    let draft = case.draft("selected").await;
    let first = case.preview(&case.owner, &draft, None, OK).await;
    roles::holder(&case.state.pool, "added@example.test", case.role).await;
    let changed = case.settings().await;
    assert_eq!(case.reader(&changed)["users"], 2);
    case.preview(
        &case.owner,
        &draft,
        Some(first["next"].as_str().unwrap()),
        CONFLICT,
    )
    .await;
    assert_eq!(case.settings().await, changed);
}

#[tokio::test]
async fn swapping_viewers_with_the_same_count_invalidates_confirmation() {
    let case = Case::new().await;
    let draft = case.draft("selected").await;
    let review = case.review(&case.owner, &draft).await;
    fixtures::deactivate(&case.state.pool, case.viewer)
        .await
        .unwrap();
    roles::holder(&case.state.pool, "replacement@example.test", case.role).await;
    let changed = case.settings().await;
    assert_eq!(case.reader(&changed)["users"], 1);
    case.reject_stale(&draft, &review, &changed).await;
}

#[tokio::test]
async fn restoring_the_same_grant_does_not_revive_a_pending_review() {
    let case = Case::new().await;
    case.grant_all().await;
    let draft = case.draft("selected").await;
    let review = case.review(&case.owner, &draft).await;
    case.post(
        "/revoke",
        json!({"revision":draft["revision"],"role_id":case.role,"remove":"all"}),
    )
    .await;
    assert_eq!(case.reader(&case.settings().await)["mode"], "none");
    case.grant_all().await;
    let restored = case.settings().await;
    assert_ne!(restored["revision"], draft["revision"]);
    case.reject_stale(&draft, &review, &restored).await;
}

#[tokio::test]
async fn suspension_during_review_survives_a_late_confirmation() {
    let case = Case::new().await;
    case.grant_all().await;
    let draft = case.draft("selected").await;
    let review = case.review(&case.owner, &draft).await;
    case.post("/suspend", json!({"revision":draft["revision"]}))
        .await;
    let suspended = case.settings().await;
    assert_eq!(suspended["state"], "suspended");
    case.reject_stale(&draft, &review, &suspended).await;
}

impl Case {
    async fn grant_all(&self) {
        let draft = self.draft("all").await;
        let review = self.review(&self.other, &draft).await;
        self.put(&self.other, &draft, &review, OK).await;
        let settings = self.settings().await;
        assert_eq!(settings["state"], "protected");
        assert_eq!(self.reader(&settings)["mode"], "all");
    }

    async fn reject_stale(&self, draft: &Value, review: &str, current: &Value) {
        self.put(&self.owner, draft, review, CONFLICT).await;
        assert_eq!(&self.settings().await, current);
    }
}

#[tokio::test]
async fn losing_the_only_active_viewer_after_the_last_page_blocks_confirmation() {
    let case = Case::new().await;
    let draft = case.draft("selected").await;
    let review = case.review(&case.owner, &draft).await;
    fixtures::deactivate(&case.state.pool, case.viewer)
        .await
        .unwrap();
    let changed = case.settings().await;
    assert_eq!(case.reader(&changed)["users"], 0);
    case.reject_stale(&draft, &review, &changed).await;
}
