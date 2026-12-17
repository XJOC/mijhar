//! Full-router checks for the review chain across multiple impact pages.

mod conditions;
mod setup;

use axum::http::StatusCode;
use serde_json::{Value, json};
use setup::Case;
use std::collections::BTreeSet;

const OK: StatusCode = StatusCode::OK;
const CONFLICT: StatusCode = StatusCode::CONFLICT;
const QUESTIONS: i64 = 205;

#[tokio::test]
async fn complete_chain_covers_every_loss_once_and_commits_once() {
    let case = Case::new().await;
    let draft = case.draft("selected").await;
    let mut page = case.preview(&case.owner, &draft, None, OK).await;
    let total = page["impact"]["total"].as_u64().unwrap() as usize;
    assert!((QUESTIONS as usize..=10_000).contains(&total));
    let mut hidden = BTreeSet::new();
    let mut tokens = BTreeSet::new();
    for offset in (0..total).step_by(100) {
        assert_eq!(page["impact"]["total"], total);
        let items = page["impact"]["items"].as_array().unwrap();
        assert_eq!(items.len(), (total - offset).min(100));
        for item in items
            .iter()
            .filter(|i| i["kind"] == "question" && i["role_id"] == case.role)
        {
            assert_eq!(item["effect"], "hide");
            assert_eq!(item["count"], 1);
            assert!(hidden.insert(item["id"].as_i64().unwrap()));
        }
        if offset + 100 < total {
            assert!(page["review"].is_null());
            let next = page["next"].as_str().unwrap();
            assert!(!next.is_empty() && tokens.insert(next.to_owned()));
            page = case.preview(&case.owner, &draft, Some(next), OK).await;
        }
    }
    assert_eq!(hidden, (1..=QUESTIONS).collect());
    assert!(page["next"].is_null());
    let review = page["review"].as_str().unwrap();
    assert!(!review.is_empty() && !tokens.contains(review));
    let saved = case.put(&case.owner, &draft, review, OK).await;
    let settings = case.settings().await;
    assert_eq!(settings["state"], "protected");
    assert_eq!(case.reader(&settings)["mode"], "selected");
    assert_eq!(settings["revision"], saved["revision"]);
    case.put(&case.owner, &draft, review, CONFLICT).await;
    assert_eq!(case.settings().await, settings);
}

#[tokio::test]
async fn a_cursor_cannot_confirm_skip_or_repeat_a_page() {
    let case = Case::new().await;
    let before = case.settings().await;
    let draft = case.draft("selected").await;
    let first = case.preview(&case.owner, &draft, None, OK).await;
    let next = first["next"].as_str().unwrap();
    case.put(&case.owner, &draft, next, CONFLICT).await;
    let mut forged = next.as_bytes().to_vec();
    forged[0] = if forged[0] == b'a' { b'b' } else { b'a' };
    let forged = String::from_utf8(forged).unwrap();
    case.preview(&case.owner, &draft, Some(&forged), CONFLICT)
        .await;
    let middle = case.preview(&case.owner, &draft, Some(next), OK).await;
    assert!(middle["review"].is_null());
    case.preview(&case.owner, &draft, Some(next), CONFLICT)
        .await;
    case.put(
        &case.owner,
        &draft,
        middle["next"].as_str().unwrap(),
        CONFLICT,
    )
    .await;
    assert_eq!(case.settings().await, before);
}

#[tokio::test]
async fn another_session_of_the_same_admin_cannot_continue_or_confirm() {
    let case = Case::new().await;
    let draft = case.draft("selected").await;
    let first = case.preview(&case.owner, &draft, None, OK).await;
    case.preview(
        &case.other,
        &draft,
        Some(first["next"].as_str().unwrap()),
        CONFLICT,
    )
    .await;
    let review = case.finish(&case.owner, &draft, first).await;
    case.put(&case.other, &draft, &review, CONFLICT).await;
    assert_eq!(case.settings().await["state"], "legacy");
    case.put(&case.owner, &draft, &review, OK).await;
}

#[tokio::test]
async fn restarting_preview_invalidates_the_previous_review_even_for_the_same_draft() {
    let case = Case::new().await;
    let draft = case.draft("selected").await;
    let review = case.review(&case.owner, &draft).await;
    let first = case.preview(&case.owner, &draft, None, OK).await;
    assert!(first["next"].is_string());
    case.put(&case.owner, &draft, &review, CONFLICT).await;
    assert_eq!(case.settings().await["state"], "legacy");
}
