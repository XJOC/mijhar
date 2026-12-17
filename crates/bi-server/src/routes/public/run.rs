//! `POST /public/:token/widgets/:id/run`: one card of the link's dashboard,
//! run with the link's saved filters. It takes no body: whatever is sent is
//! never read, so a visitor cannot choose filters.

use std::time::Duration;

use axum::extract::State;
use axum::response::Response;
use bi_engine::executor::Format;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::QuerySource;
use bi_store::repos::public_links::PublicLink;

use super::{checked_link, open_link};
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::query::json_response;
use crate::query::slot::{Slot, hold};
use crate::routes::input::PathParams;
use crate::routes::widgets::Target;
use crate::state::AppState;

/// How long a visitor's query waits for the public turn.
const TURN_WAIT: Duration = Duration::from_secs(10);

pub async fn run(
    State(state): State<AppState>,
    PathParams((token, widget_id)): PathParams<(String, i64)>,
) -> Result<Response, AppError> {
    let link = open_link(&state, &token).await?;
    let target = Target::open_public(&state, link.dashboard_id, widget_id).await?;
    let values = target.resolve(&state, &saved_filters(&link, &target.filters))?;
    checked_link(&state, &link.token_hash).await?;
    if let Some(chunks) = state.cache.get(widget_id, &values) {
        checked_link(&state, &link.token_hash).await?;
        return Ok(json_response(chunks));
    }
    // Only a run that misses the cache reaches the database, and only one
    // such run of all the links goes at a time, so visitors cannot hold more
    // than one of the shared slots.
    let turn = take_turn(&state, TURN_WAIT).await;
    checked_link(&state, &link.token_hash).await?;
    let _turn = turn?;
    // The visitors ahead in the line may have run this very card: the filters
    // are fixed, so the next one is served from what they left.
    if let Some(chunks) = state.cache.get(widget_id, &values) {
        checked_link(&state, &link.token_hash).await?;
        return Ok(json_response(chunks));
    }
    let slot = state.slots.take().await?;
    checked_link(&state, &link.token_hash).await?;
    let output = target
        .execute_as(&state, None, QuerySource::Public, &values, Format::Json)
        .await;
    checked_link(&state, &link.token_hash).await?;
    let chunks = state.cache.keep(target.owner(), values, output?);
    checked_link(&state, &link.token_hash).await?;
    Ok(hold(json_response(chunks), slot))
}

/// The one place for a visitor's query to wait in, for `wait` at most.
pub(super) async fn take_turn(state: &AppState, wait: Duration) -> Result<Slot, AppError> {
    tokio::time::timeout(wait, state.public_turn.take())
        .await
        .map_err(|_| AppError::ServerBusy)?
}

/// The link's values for the filters the dashboard still has. A filter
/// deleted since is dropped, and the link is not saved again.
pub(super) fn saved_filters(link: &PublicLink, defined: &[DashboardFilter]) -> FilterValues {
    defined
        .iter()
        .filter_map(|filter| {
            let values = link.filters.0.get(&filter.name)?;
            Some((filter.name.clone(), values.clone()))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::query::cache::Owner;
    use crate::routes::public::tests::{cached, make_link, open, run};
    use crate::test_support::{self, fixtures};
    use axum::http::StatusCode;
    use serde_json::json;

    #[tokio::test]
    async fn protecting_another_card_blocks_waiting_and_cached_runs_and_the_page() {
        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let source = fixtures::project(pool, "alpha", true).await;
        let other = fixtures::project(pool, "beta", true).await;
        let folder = fixtures::folder(pool, "A", 0).await;
        let dashboard = fixtures::dashboard(pool, folder.id, "D").await;
        let card = fixtures::sql_widget(pool, dashboard.id, source.id, "SELECT 1").await;
        fixtures::widget(pool, dashboard.id, other.id, "Other", 1).await;
        let (_, token) = make_link(&state, dashboard.id, json!({})).await;
        let turn = state.public_turn.take().await.unwrap();
        let waiting = run(&state, &token, card.id);
        tokio::pin!(waiting);
        assert!(
            tokio::time::timeout(Duration::from_millis(100), &mut waiting)
                .await
                .is_err()
        );
        let owner = Owner {
            widget_id: card.id,
            dashboard_id: dashboard.id,
            project_id: source.id,
        };
        cached(owner, FilterValues::default(), &state);
        sqlx::query("INSERT INTO field_sources (project_id, source_revision) VALUES (?, 1)")
            .bind(other.id)
            .execute(pool)
            .await
            .unwrap();
        drop(turn);

        for sent in [
            waiting.await,
            run(&state, &token, card.id).await,
            open(&state, &token).await,
        ] {
            assert_eq!(sent.status, StatusCode::NOT_FOUND);
            assert_eq!(sent.body, json!({"code":"public_link_not_found"}));
        }
        assert!(fixtures::query_logs(pool).await.is_empty());
    }
}
