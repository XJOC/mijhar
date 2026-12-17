//! Pair only within the original tab and category. A revised pairing goes
//! through the same placement rules and confirmation as an automatic one.

#[cfg(test)]
mod tests;

use axum::{Json, extract::State};
use bi_store::repos::arrangement::snapshot::Snapshot;
use metabase_import::fetch::layouts::{Board, Card as Remote, Kind};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

use super::{
    AppError, AppState, JsonBody, PreviewAccess, Response, fingerprint, matching,
    partial::{self, Coverage, Matched},
    require,
};

const LIMIT: usize = 500;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Source {
    tab_id: Option<i64>,
    kind: Kind,
    name: String,
    row: i64,
    col: i64,
    size_x: i64,
    size_y: i64,
}

#[derive(Serialize)]
struct Target {
    id: i64,
    tab_id: Option<i64>,
    kind: Kind,
    name: String,
}

#[derive(Serialize)]
pub(super) struct Choices {
    fingerprint: String,
    sources: Vec<Source>,
    targets: Vec<Target>,
    matches: Vec<Option<i64>>,
}

impl Choices {
    pub(super) fn size(&self) -> usize {
        self.sources.len() + self.targets.len()
    }

    fn new(
        board: &Snapshot,
        sources: Vec<Source>,
        matches: Vec<Option<i64>>,
    ) -> Result<Self, AppError> {
        let targets = board
            .cards
            .iter()
            .map(|card| {
                let (kind, name) = matching::label(card);
                Target {
                    id: card.id,
                    tab_id: card.tab_id,
                    kind,
                    name: name.chars().take(120).collect(),
                }
            })
            .collect();
        Ok(Self {
            fingerprint: fingerprint(board, &sources)?,
            sources,
            targets,
            matches,
        })
    }
}

pub(super) fn choices(
    board: &Snapshot,
    remote: &Board,
    ids: &HashMap<Option<i64>, Option<i64>>,
    matched: &Matched,
) -> Result<Option<Choices>, AppError> {
    if board.cards.len() > LIMIT || !(1..=LIMIT).contains(&remote.dashcards.len()) {
        return Ok(None);
    }
    let by_index: HashMap<_, _> = matched
        .iter()
        .map(|(&id, &(index, _))| (index, id))
        .collect();
    let mut sources = Vec::new();
    let mut matches = Vec::new();
    for (index, card) in remote.dashcards.iter().enumerate() {
        let (Some(&tab_id), Some((kind, name))) = (ids.get(&card.dashboard_tab_id), card.label())
        else {
            return Ok(None);
        };
        sources.push(Source {
            tab_id,
            kind,
            name: name.chars().take(120).collect(),
            row: card.row,
            col: card.col,
            size_x: card.size_x,
            size_y: card.size_y,
        });
        matches.push(by_index.get(&index).copied());
    }
    Choices::new(board, sources, matches).map(Some)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Input {
    id: i64,
    fingerprint: String,
    sources: Vec<Source>,
    matches: Vec<Option<i64>>,
}

pub(super) async fn preview(
    access: PreviewAccess,
    State(state): State<AppState>,
    JsonBody(input): JsonBody<Input>,
) -> Result<Response, AppError> {
    require(
        (1..=LIMIT).contains(&input.sources.len())
            && input.matches.len() == input.sources.len()
            && input.matches.iter().any(Option::is_some),
    )?;
    let board = access.read(&state.pool, input.id).await?;
    require(board.cards.len() <= LIMIT)?;
    let choices = Choices::new(&board, input.sources, input.matches)?;
    if choices.fingerprint != input.fingerprint {
        return Err(AppError::Conflict);
    }
    let mut targets: HashMap<_, _> = choices.targets.iter().map(|card| (card.id, card)).collect();
    let mut coverage = Coverage::default();
    let mut matched = Matched::new();
    let mut remote = Vec::new();
    for (source, id) in choices.sources.iter().zip(&choices.matches) {
        let Some(id) = id else {
            coverage.skip_source(source.tab_id, &source.name);
            continue;
        };
        let target = targets.remove(id).ok_or(AppError::InvalidInput)?;
        require(target.kind == source.kind && target.tab_id == source.tab_id)?;
        matched.insert(*id, (remote.len(), source.kind));
        remote.push(Remote::from_grid(
            source.row,
            source.col,
            source.size_x,
            source.size_y,
        ));
    }
    let plan = partial::arrange(&board, &remote, &matched, &mut coverage);
    let review = matching::finish(board, coverage, plan, Some(choices))?;
    access.deliver(&state.pool, Json(review)).await
}
