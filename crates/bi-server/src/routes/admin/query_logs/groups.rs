//! `GET /admin/query-logs/groups`: one entry for each card and for each kind
//! of run without one, and the counts behind the filter menus.

use std::cmp::Reverse;
use std::collections::BTreeMap;

use axum::Json;
use axum::extract::State;
use bi_store::models::{QuerySource, QueryStatus};
use bi_store::repos::query_logs::{self, Facets, Group};
use serde::Serialize;
use sqlx::types::chrono::NaiveDateTime;

use super::attention::{self, Attention, Facts};
use super::body::{CardBody, DatabaseBody, TickBody, tick};
use super::params::LogParams;
use crate::auth::AdminUser;
use crate::dates::{self, timestamp};
use crate::error::AppError;
use crate::routes::input::{QueryParams, require};
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct GroupsBody {
    groups: Vec<GroupBody>,
    facets: FacetsBody,
}

#[derive(Debug, Serialize)]
struct GroupBody {
    key: String,
    /// What a group without a card is named after; `null` for a card.
    source: Option<QuerySource>,
    card: Option<CardBody>,
    project: DatabaseBody,
    runs: i64,
    failed: i64,
    /// Failed runs that did not time out.
    errors: i64,
    timeouts: i64,
    truncated: i64,
    avg_ok_ms: Option<i64>,
    max_ms: i64,
    users: i64,
    sources: BTreeMap<QuerySource, i64>,
    error_codes: BTreeMap<String, i64>,
    last_run_at: String,
    last_ok_at: Option<String>,
    last_failure_at: Option<String>,
    last_timeout_at: Option<String>,
    streak: i64,
    streak_started_at: Option<String>,
    state: Option<Attention>,
    strip: Vec<TickBody>,
    matches_status: bool,
}

impl GroupBody {
    fn new(group: Group, now: NaiveDateTime) -> Self {
        let facts = Facts::from(&group);
        let timeout_ms = group.figures.database.query_timeout_ms;
        let state = attention::state(&facts, timeout_ms, now);
        let figures = group.figures;
        let ok_runs = facts.ok_runs;
        Self {
            key: figures.key.to_string(),
            source: figures.key.source(),
            card: figures.card.card().map(Into::into),
            project: figures.database.into(),
            runs: figures.runs,
            failed: figures.failed,
            errors: facts.errors,
            timeouts: figures.timeouts,
            truncated: figures.truncated,
            // Rounded to the nearest millisecond.
            avg_ok_ms: (ok_runs > 0).then(|| (figures.ok_ms + ok_runs / 2) / ok_runs),
            max_ms: figures.max_ms,
            users: figures.users,
            sources: group.sources,
            error_codes: group.error_codes,
            last_run_at: timestamp(figures.last_run_at),
            last_ok_at: figures.last_ok_at.map(timestamp),
            last_failure_at: figures.last_failure_at.map(timestamp),
            last_timeout_at: figures.last_timeout_at.map(timestamp),
            streak: group.streak,
            streak_started_at: group.streak_started_at.map(timestamp),
            state,
            strip: group.strip.into_iter().map(tick).collect(),
            matches_status: figures.matches_status,
        }
    }
}

/// The order of the list: what the status filter keeps, then what needs
/// attention, worst first and the latest first; then the busiest.
fn order(groups: &mut [GroupBody]) {
    groups.sort_by_cached_key(|group| {
        let attention = group.state.map(|_| group.last_run_at.clone());
        (
            !group.matches_status,
            group.state.is_none(),
            group.state,
            Reverse(attention),
            Reverse(group.runs),
            group.key.clone(),
        )
    });
}

/// Runs of each value of each filter, under the other filters.
#[derive(Debug, Serialize)]
struct FacetsBody {
    status: BTreeMap<QueryStatus, i64>,
    source: BTreeMap<QuerySource, i64>,
    user: Vec<UserCount>,
    project: Vec<DatabaseCount>,
}

#[derive(Debug, Serialize)]
struct UserCount {
    /// `0` for the users since deleted, who have no name.
    id: i64,
    name: Option<String>,
    email: Option<String>,
    runs: i64,
}

#[derive(Debug, Serialize)]
struct DatabaseCount {
    id: i64,
    name: String,
    runs: i64,
}

impl From<Facets> for FacetsBody {
    fn from(facets: Facets) -> Self {
        // Every status and source is listed, with 0 where no run has it.
        let mut status: BTreeMap<_, _> = QueryStatus::ALL.map(|value| (value, 0)).into();
        status.extend(facets.statuses);
        let mut source: BTreeMap<_, _> = QuerySource::ALL.map(|value| (value, 0)).into();
        source.extend(facets.sources);
        let user = |row: query_logs::UserRuns| UserCount {
            id: row.id,
            name: row.name,
            email: row.email,
            runs: row.runs,
        };
        let database = |row: query_logs::DatabaseRuns| DatabaseCount {
            id: row.id,
            name: row.name,
            runs: row.runs,
        };
        Self {
            status,
            source,
            user: facets.users.into_iter().map(user).collect(),
            project: facets.databases.into_iter().map(database).collect(),
        }
    }
}

pub async fn groups(
    _admin: AdminUser,
    State(state): State<AppState>,
    QueryParams(params): QueryParams<LogParams>,
) -> Result<Json<GroupsBody>, AppError> {
    require(params.has_no_page())?;
    let now = dates::now();
    let filter = params.filter(now)?;
    let overview = query_logs::overview(&state.pool, &filter).await?;
    let mut groups: Vec<GroupBody> = overview
        .groups
        .into_iter()
        .map(|group| GroupBody::new(group, now))
        .collect();
    order(&mut groups);
    Ok(Json(GroupsBody {
        groups,
        facets: overview.facets.into(),
    }))
}
