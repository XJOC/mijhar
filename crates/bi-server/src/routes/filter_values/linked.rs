//! Linked selections are proved by complete, authorized value lists. Data
//! requests can only read existing evidence. A board link can prepare lists
//! for its destination before that board has been opened in the browser.

mod lists;
mod membership;

use axum::response::Response;
use bi_engine::guard::{self, LinkedFilters};
use bi_engine::source::ProjectSource;
use bi_store::filter_defaults::MAX_DEFAULT_VALUES;
use bi_store::json_fields::{DashboardFilter, ValuesQuery};
use bi_store::models::User;
use bi_store::repos::dashboards;

use super::{Board, Target, check_reader, pair, read_list};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::routes::input::{not_blank, require};
use crate::state::AppState;
use lists::{Lists, Read};

// A mark plus up to 24 mappings. Effective defaults count against the
// same budget. A multiple choice still reads its list at most once.
const MAX_LISTS: usize = 1 + 24;

fn edge(filters: &[DashboardFilter]) -> Option<(&str, &str)> {
    filters
        .iter()
        .find_map(|f| Some((f.depends_on.as_deref()?, f.name.as_str())))
}

pub(super) struct Relation {
    parent: String,
    child: String,
    guarded: LinkedFilters,
}

pub(super) fn for_list<'a>(
    filters: &'a [DashboardFilter],
    name: &str,
    source: &ProjectSource,
    query: &'a ValuesQuery,
) -> Result<(&'a str, Option<Relation>), AppError> {
    let Some((first, second)) = pair::queries(filters)? else {
        return Ok((&query.sql, None));
    };
    let (parent, child) = edge(filters).ok_or(AppError::InvalidInput)?;
    if name != parent && name != child {
        return Ok((&query.sql, None));
    }
    require(source.id == first.project_id)?;
    let guarded = guard::linked_filters(&first.sql, &second.sql, &source.db_name, source.kind)
        .map_err(|_| AppError::InvalidInput)?;
    let pair = Relation {
        parent: parent.to_owned(),
        child: child.to_owned(),
        guarded,
    };
    Ok((&first.sql, Some(pair)))
}

impl Relation {
    pub(super) async fn list(
        &self,
        state: &AppState,
        target: &Target,
        access: BrowserAccess,
        name: &str,
        parent: Option<&String>,
    ) -> Result<Response, AppError> {
        let lists = Lists::new(state, target, self, &access.user);
        let verified = match parent {
            None if name == self.parent => None,
            Some(key) if name == self.child && not_blank(key) => {
                let expiry = lists
                    .prove(None, std::slice::from_ref(key), Read::Cached)
                    .await?;
                Some((key, expiry))
            }
            _ => return Err(AppError::InvalidInput),
        };
        let page = lists.load(verified, &[], Read::Options(&access)).await?;
        target.recheck(state, &access.user, name).await?;
        lists.ensure_current(verified, page.expires_at)?;
        access.deliver(&state.pool, page.response()?).await
    }
}

fn selection<'a>(values: &'a FilterValues, name: &str) -> Result<Option<&'a String>, AppError> {
    match values.get(name).map(Vec::as_slice).unwrap_or_default() {
        [] => Ok(None),
        [key] if not_blank(key) => Ok(Some(key)),
        _ => Err(AppError::InvalidInput),
    }
}

impl Board {
    async fn prove_pair(
        &self,
        state: &AppState,
        user: &User,
        values: &FilterValues,
        requested: &[String],
    ) -> Result<(), AppError> {
        let Some((parent, child)) = edge(&self.dashboard.filters) else {
            return Ok(());
        };
        let parent_value = selection(values, parent)?;
        let child_value = selection(values, child)?;
        require(parent_value.is_some() || child_value.is_none())?;
        let target = self.target(state, user, parent).await?;
        let pair = target.relation.as_ref().ok_or(AppError::InvalidInput)?;
        let Some(parent_key) = parent_value else {
            return Ok(());
        };
        let lists = Lists::new(state, &target, pair, user);
        let needs_child = requested.contains(&pair.child);
        let needs_parent = needs_child || requested.contains(&pair.parent);
        let expiry = lists
            .prove(
                None,
                std::slice::from_ref(parent_key),
                Read::for_link(needs_parent),
            )
            .await?;
        if let Some(key) = child_value {
            lists
                .prove(
                    Some((parent_key, expiry)),
                    std::slice::from_ref(key),
                    Read::for_link(needs_child),
                )
                .await?;
        }
        Ok(())
    }
}

/// The data routes already authorize the board. Independent selections keep
/// their existing semantics, including old links absent from today's lists.
pub(crate) async fn check_board(
    state: &AppState,
    user: &User,
    id: i64,
    values: &FilterValues,
) -> Result<(), AppError> {
    let dashboard = dashboards::get(&state.pool, id).await?;
    if edge(&dashboard.filters).is_none() {
        return Ok(());
    }
    let board = Board::open(state, user, id).await?;
    if board.dashboard != dashboard {
        return Err(AppError::Conflict);
    }
    board.prove_pair(state, user, values, &[]).await
}

/// Only names selected by the saved link (including effective defaults) can
/// trigger a read. The source omits both linked names, so a click never
/// refreshes expired evidence for its own card.
pub(crate) async fn check_values(
    state: &AppState,
    user: &User,
    id: i64,
    values: &FilterValues,
    names: &[String],
) -> Result<(), AppError> {
    require(names.len() <= MAX_LISTS)?;
    check_reader(state, user).await?;
    let board = Board::open(state, user, id).await?;
    let filters = &board.dashboard.filters;
    let pair = edge(filters);
    if let Some((parent, child)) = pair
        && names.iter().any(|name| name == child)
        && !names.iter().any(|name| name == parent)
    {
        require(names.len() < MAX_LISTS)?;
    }
    let mut independent = Vec::new();
    for (index, name) in names.iter().enumerate() {
        require(!names[..index].contains(name))?;
        let filter = filters
            .iter()
            .find(|f| f.name == *name)
            .ok_or(AppError::InvalidInput)?;
        let keys = values.get(name).ok_or(AppError::InvalidInput)?;
        require(
            !keys.is_empty()
                && (filter.multiple || keys.len() == 1)
                && keys.len() <= MAX_DEFAULT_VALUES
                && keys.iter().all(|key| not_blank(key)),
        )?;
        if filter.values_query.is_some()
            && pair.is_none_or(|(parent, child)| name != parent && name != child)
        {
            independent.push((name, keys, board.target(state, user, name).await?));
        }
    }
    board.prove_pair(state, user, values, names).await?;
    for (name, keys, target) in &independent {
        target.prove_independent(state, user, name, keys).await?;
    }
    check_reader(state, user).await?;
    let current = Board::open(state, user, id).await?;
    if current.dashboard != board.dashboard || current.revision != board.revision {
        return Err(AppError::Conflict);
    }
    for (name, _, target) in independent {
        if current.target(state, user, name).await?.definition != target.definition {
            return Err(AppError::Conflict);
        }
    }
    current.prove_pair(state, user, values, &[]).await
}

impl Target {
    async fn prove_independent(
        &self,
        state: &AppState,
        user: &User,
        name: &str,
        keys: &[String],
    ) -> Result<(), AppError> {
        require(self.relation.is_none())?;
        self.recheck(state, user, name).await?;
        if let Some(chunks) = self.cached(state, name) {
            return membership::inspect(&chunks, self.source.limits, None, keys, false);
        }
        let _slot = state.slots.take().await?;
        self.recheck(state, user, name).await?;
        let run = self.context(user);
        let output = read_list(state, &self.source, &self.sql, run).await?;
        self.recheck(state, user, name).await?;
        require(!output.truncated)?;
        membership::inspect(&output.chunks, self.source.limits, None, keys, false)?;
        self.chunks(state, name, output);
        Ok(())
    }
}
