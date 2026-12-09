//! A report put together for the message: the dates its filters come to, the
//! cards read with them, and the sentences around them. The send, the
//! preview, the test and "how it arrived" all go through here.

use bi_store::json_fields::{FilterKind, PublicFilters};
use sqlx::types::chrono::NaiveDateTime;

use super::email::{self, ReportMail};
use super::gather::Gathered;
use super::load::Loaded;
use crate::dates::ReportTime;
use crate::error::AppError;
use crate::mail::format::date_label;
use crate::mail::frame::Rendered;
use crate::mail::links;
use crate::query::filters::{self, FilterValues};
use crate::state::AppState;

/// What a message says about the report itself.
pub(crate) struct About<'a> {
    pub name: &'a str,
    pub time: ReportTime,
    /// A draft has no page where its recipients could stop it, so its link
    /// goes to the list of reports.
    pub leave_url: String,
    pub added_by: &'a str,
}

/// The filter values with every relative date worked out as of `now`.
pub(crate) fn resolve(
    state: &AppState,
    loaded: &Loaded,
    stored: &PublicFilters,
    now: NaiveDateTime,
) -> Result<FilterValues, AppError> {
    filters::resolve_relative(
        &loaded.dashboard.filters,
        &stored.0,
        now,
        state.config.utc_offset,
    )
}

pub(crate) fn page_url(state: &AppState, path: &str) -> String {
    format!("{}{path}", state.config.public_url)
}

pub(crate) fn compose(
    state: &AppState,
    loaded: &Loaded,
    gathered: Gathered,
    about: &About<'_>,
    values: &FilterValues,
    sent_at: NaiveDateTime,
) -> Rendered {
    let dashboard = &loaded.dashboard;
    let dates = dashboard
        .filters
        .iter()
        .filter(|filter| filter.kind == FilterKind::Date)
        .flat_map(|filter| values.get(&filter.name).into_iter().flatten())
        .filter(|value| !value.is_empty())
        .map(|value| date_label(value))
        .collect();
    let project_name = loaded
        .cards
        .first()
        .map(|card| card.home().name.clone())
        .unwrap_or_default();
    email::render(&ReportMail {
        report_name: about.name.to_owned(),
        project_name,
        dashboard_title: dashboard.title.clone(),
        sections: gathered.sections,
        filters: links::filter_lines(dashboard, values),
        dates,
        when: about.time,
        open_url: links::dashboard_url(state, dashboard, values),
        leave_url: about.leave_url.clone(),
        added_by: about.added_by.to_owned(),
        sent_at,
        offset: state.config.utc_offset,
    })
}
