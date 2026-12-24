//! POST /widgets/{id}/board-link. Only the saved card can name a destination.

mod membership;
#[cfg(test)]
mod route_tests;
#[cfg(test)]
mod tests;
mod values;

use axum::Json;
use axum::extract::State;
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::models::{Dashboard, User};
use serde::{Deserialize, Serialize};

use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::rbac::FolderAccess;
use crate::rbac::content::ContentAccess;
use crate::routes::access::{grants_and_folders, open_dashboard};
use crate::routes::input::{JsonBody, PathParams};
use crate::routes::widgets::Target;
use crate::state::AppState;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(in crate::routes) struct OpenBody {
    column: String,
    value: String,
    filters: FilterValues,
}

#[derive(Serialize)]
struct Opened {
    dashboard_id: i64,
    filters: FilterValues,
}

pub(in crate::routes) async fn open(
    browser: BrowserAccess,
    State(state): State<AppState>,
    PathParams(id): PathParams<i64>,
    JsonBody(body): JsonBody<OpenBody>,
) -> Result<Response, AppError> {
    let (route, _, _) = Route::load(&state, &browser.user, id).await?;
    browser.recheck(&state.pool).await?;
    let link = route
        .target
        .widget
        .visual_config
        .board_link
        .as_ref()
        .ok_or(StoreError::NotFound)?;
    let values = values::prepare(
        link,
        &body,
        &route.source.filters,
        &route.destination.filters,
        state.config.utc_offset,
    )?;
    membership::source(&state, &browser, &route, link, &values.source, &body).await?;
    membership::destination(&state, &browser, &route.destination, &values.destination).await?;
    if route.target.linked.is_some() {
        // Destination lookups may have outlived the source pair's evidence.
        route
            .target
            .check_filters(&state, &browser, &values.source)
            .await?;
    }
    let (folders, content) = route.recheck(&state, &browser.user).await?;
    let mut links = super::Links::new(&state.pool, &folders, &content);
    links.watch(&route.source);
    links.watch(&route.destination);

    let reply = Opened {
        dashboard_id: route.destination.id,
        filters: values.mapped,
    };
    browser
        .deliver(&state.pool, links.protect(Json(reply).into_response()))
        .await
}

struct Route {
    target: Target,
    source: Dashboard,
    protected: bool,
    destination: Dashboard,
}

impl Route {
    async fn load(
        state: &AppState,
        user: &User,
        id: i64,
    ) -> Result<(Self, FolderAccess, ContentAccess), AppError> {
        let pool = &state.pool;
        let (perms, access) = grants_and_folders(pool, user.role, user.id).await?;
        let content = ContentAccess::load(pool, user.role, &perms).await?;
        let target = Target::open_with(state, user.role, &access, &content, None, id).await?;
        let source = open_dashboard(pool, &access, target.widget.dashboard_id).await?;
        if source.filters != target.filters {
            return Err(AppError::Conflict);
        }
        let destination =
            super::destination(pool, &access, &content, &source, &target.widget).await?;
        let route = Self {
            protected: content.protected_dashboard(source.id),
            target,
            source,
            destination,
        };
        Ok((route, access, content))
    }

    async fn recheck(
        &self,
        state: &AppState,
        user: &User,
    ) -> Result<(FolderAccess, ContentAccess), AppError> {
        // Unprotected content edits need not advance the session revision.
        let (current, access, content) = Self::load(state, user, self.target.widget.id).await?;
        // Compare the widget and list source identities without copying the user's values.
        let empty = FilterValues::new();
        if current.target.widget != self.target.widget
            || current.source != self.source
            || current.target.signed_key(user, &empty)? != self.target.signed_key(user, &empty)?
            || current.destination != self.destination
            || current.protected != self.protected
        {
            return Err(AppError::Conflict);
        }
        Ok((access, content))
    }
}
