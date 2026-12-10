//! One builder question on several dashboard cards: its SQL follows the
//! filters mapped to it, so one translation takes the mappings of all of
//! them, in export order, and a card whose mapping would not read the same
//! there keeps a question of its own (plan 2.33).

use std::collections::{HashMap, HashSet};
use std::slice;

use super::boards::ReadBoard;
use super::questions::Apart;
use crate::builder;
use crate::classify::{CardVariable, NativeCard, Skip, Targets};
use crate::export::Card;
use crate::mbql::{self, Context, Param};

/// A dashboard card by its dashboard's place and its own among the cards
/// that move.
pub(super) type Spot = (usize, usize);

/// The saved question of one card, with the dashboard cards that place it
/// and those that cannot.
pub(super) struct Shared<'a> {
    pub(super) native: NativeCard<'a>,
    pub(super) members: Vec<Spot>,
    pub(super) apart: Vec<(Spot, Apart)>,
}

/// What every dashboard card is judged by.
pub(super) struct Ground<'a, 'b> {
    pub(super) boards: &'b [ReadBoard<'a>],
    /// The names of the filters each dashboard gets, one per variable of
    /// its cards.
    pub(super) filters: &'b [HashSet<String>],
    pub(super) ctx: &'b Context<'b>,
    pub(super) targets: &'a Targets,
}

pub(super) fn builder<'a>(
    card: &'a Card,
    spots: &[Spot],
    ground: &Ground<'a, '_>,
) -> Result<Shared<'a>, Skip> {
    let mut union = Union::default();
    let mut apart = Vec::new();
    for &spot in spots {
        if let Err(why) = union.join(card, spot, ground) {
            apart.push((spot, why));
        }
    }
    let Ground { ctx, targets, .. } = *ground;
    match builder::translate(card, &union.params, ctx, targets) {
        Ok(native) => Ok(Shared {
            native,
            members: union.members,
            apart,
        }),
        // Refused together: each card keeps its own, and the question is
        // saved with no filters.
        Err(refused) => {
            let native = builder::translate(card, &[], ctx, targets)?;
            let refused = union
                .members
                .into_iter()
                .map(|spot| (spot, Apart::Union(refused.clone())));
            apart.extend(refused);
            Ok(Shared {
                native,
                members: Vec::new(),
                apart,
            })
        }
    }
}

/// Whether a card with the variables `own` may place a question that reads
/// `question` on a dashboard with the filters `filters`: the question holds
/// all it maps, and no filter there feeds one it does not map, which would
/// narrow numbers Metabase did not narrow.
pub(super) fn takes(
    question: &HashSet<&str>,
    own: &[CardVariable],
    filters: &HashSet<String>,
) -> bool {
    let own: HashSet<&str> = own.iter().map(|v| v.name.as_str()).collect();
    own.is_subset(question)
        && question
            .difference(&own)
            .all(|name| !filters.contains(*name))
}

#[derive(Default)]
struct Union {
    params: Vec<Param>,
    /// Which of `params` fills each variable.
    fills: HashMap<String, usize>,
    members: Vec<Spot>,
}

impl Union {
    fn join(&mut self, card: &Card, spot: Spot, ground: &Ground<'_, '_>) -> Result<(), Apart> {
        let Some((board, (dashcard, native))) = at(ground.boards, spot) else {
            return Ok(());
        };
        let own = builder::params(dashcard, board.dashboard)
            .map_err(|why| Apart::NotSaved(Skip::Builder(why)))?;
        let of = |variable: &CardVariable| {
            own.iter()
                .find(|p| Some(&p.id) == variable.parameter.as_ref())
        };
        for variable in &native.variables {
            let held = self.fills.get(&variable.name);
            let Some(held) = held.and_then(|at| self.params.get(*at)) else {
                continue;
            };
            if !of(variable).is_some_and(|mine| same_binding(card, ground.ctx, held, mine)) {
                return Err(Apart::Mapping);
            }
        }
        if !self.fits_every_member(spot, &native.variables, ground) {
            return Err(Apart::BoardFilter);
        }
        let added: Vec<(String, Param)> = native
            .variables
            .iter()
            .filter(|v| !self.fills.contains_key(&v.name))
            .filter_map(|v| Some((v.name.clone(), of(v)?.clone())))
            .collect();
        for (variable, param) in added {
            let at = self.params.iter().position(|held| *held == param);
            let at = at.unwrap_or_else(|| {
                self.params.push(param);
                self.params.len() - 1
            });
            self.fills.insert(variable, at);
        }
        self.members.push(spot);
        Ok(())
    }

    /// With this card in, no member's dashboard may feed a variable that
    /// member does not map.
    fn fits_every_member(&self, spot: Spot, own: &[CardVariable], ground: &Ground<'_, '_>) -> bool {
        let mut all: HashSet<&str> = self.fills.keys().map(String::as_str).collect();
        all.extend(own.iter().map(|v| v.name.as_str()));
        self.members.iter().chain([&spot]).all(|&member| {
            let card = at(ground.boards, member);
            let filters = ground.filters.get(member.0);
            card.zip(filters)
                .is_none_or(|((_, (_, native)), filters)| takes(&all, &native.variables, filters))
        })
    }
}

fn at<'a, 'b>(
    boards: &'b [ReadBoard<'a>],
    (board, card): Spot,
) -> Option<(
    &'b ReadBoard<'a>,
    &'b (&'a crate::export::DashCard, NativeCard<'a>),
)> {
    let board = boards.get(board)?;
    Some((board, board.moved.get(card)?))
}

/// The same column and the same kind of filter: the translator writes the
/// same SQL for either.
fn same_binding(card: &Card, ctx: &Context<'_>, held: &Param, mine: &Param) -> bool {
    let sql = |param: &Param| {
        mbql::translate(ctx, card, slice::from_ref(param))
            .ok()
            .map(|translated| translated.sql)
    };
    held.name == mine.name && sql(held).is_some_and(|held| Some(held) == sql(mine))
}
