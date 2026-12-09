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

use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::query::json_response;
use crate::query::slot::{Slot, hold};
use crate::routes::input::PathParams;
use crate::routes::public::open_link;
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
    if let Some(chunks) = state.cache.get(widget_id, &values) {
        return Ok(json_response(chunks));
    }
    // Only a run that misses the cache reaches the database, and only one
    // such run of all the links goes at a time, so visitors cannot hold more
    // than one of the shared slots.
    let _turn = take_turn(&state, TURN_WAIT).await?;
    // The visitors ahead in the line may have run this very card: the filters
    // are fixed, so the next one is served from what they left.
    if let Some(chunks) = state.cache.get(widget_id, &values) {
        return Ok(json_response(chunks));
    }
    let slot = state.slots.take().await?;
    let output = target
        .execute_as(&state, None, QuerySource::Public, &values, Format::Json)
        .await?;
    let chunks = state.cache.keep(target.owner(), values, output);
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
