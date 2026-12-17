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

use super::{delivery::Delivery, open_link};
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
    let access = open_link(&state, &token).await?;
    let revision = access.revision;
    let link = &access.link;
    let target = Target::open_public(&state, link.dashboard_id, widget_id).await?;
    // Public targets include the same definition as signed-in runs in resolve.
    let key = target.resolve(&state, &saved_filters(link, &target.filters))?;
    access.recheck(&state.pool).await?;
    if let Some(chunks) = state.cache.get_at(revision, widget_id, &key) {
        return access.deliver(&state.pool, json_response(chunks)).await;
    }

    let turn = take_turn(&state, TURN_WAIT).await;
    access.recheck(&state.pool).await?;
    let _turn = turn?;
    // The preceding visitor may have warmed the cache while we waited.
    let target = refresh(&state, &access, &target, &key).await?;
    if let Some(chunks) = state.cache.get_at(revision, widget_id, &key) {
        return access.deliver(&state.pool, json_response(chunks)).await;
    }
    let slot = state.slots.take().await?;
    let target = refresh(&state, &access, &target, &key).await?;
    let output = target
        .execute_as(&state, None, QuerySource::Public, &key, Format::Json)
        .await;
    refresh(&state, &access, &target, &key).await?;
    let chunks = state.cache.keep_at(revision, target.owner(), key, output?);
    access
        .deliver(&state.pool, hold(json_response(chunks), slot))
        .await
}

// Before the first protected source exists, edits need not bump the revision.
// Reopen the source and reject an old definition even in that case.
async fn refresh(
    state: &AppState,
    access: &Delivery,
    old: &Target,
    key: &FilterValues,
) -> Result<Target, AppError> {
    let current = Target::open_public(state, access.link.dashboard_id, old.widget.id).await;
    access.recheck(&state.pool).await?;
    let current = current.map_err(|_| AppError::PublicLinkNotFound)?;
    if current.widget != old.widget
        || current.source != old.source
        || current.filters != old.filters
        || current.resolve(state, &saved_filters(&access.link, &current.filters))? != *key
    {
        return Err(AppError::PublicLinkNotFound);
    }
    Ok(current)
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
