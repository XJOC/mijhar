//! The saved questions (plan 2.33): every card of `cards.json` outside a
//! personal or archived collection, in its collection's folder, and which
//! dashboard cards place it instead of holding a copy.

use std::borrow::Cow;
use std::collections::{HashMap, HashSet};

use bi_engine::template;
use bi_store::json_fields::{DashboardFilter, pairing_is_valid, with_filters};
use bi_store::repos::questions::MAX_SAVED;
use bi_store::repos::widgets::WidgetInput;
use bi_store::widget_rules::{content_fits, not_blank, visual_config_fits};

use super::boards::{self, ReadBoard};
use super::sharing::{self, Ground, Shared, Spot};
use super::{Existing, Plan, QuestionMatch, folder, matching, skipped_card};
use crate::charts::{self, Change, Ignored};
use crate::classify::{self, NativeCard, Skip, Targets};
use crate::collections::FolderPath;
use crate::export::{Card, DashCard, Dashboard, Export};
use crate::{convert, dashboard_filters, mbql};

/// A card that becomes a saved question.
#[derive(Debug)]
pub(crate) struct PlannedQuestion {
    /// The Metabase card it comes from.
    pub(crate) card_id: i64,
    pub(crate) folder: FolderPath,
    /// Its content in a card's shape, so a card's checks hold it.
    pub(crate) content: WidgetInput,
    pub(crate) filters: Vec<DashboardFilter>,
    /// mijhar's id when it has the question, else a negative placeholder
    /// until it is written.
    pub(crate) id: i64,
    /// mijhar has it in the trash.
    pub(crate) trashed: bool,
    /// Why an existing question was chosen, before its local SQL is copied.
    pub(crate) matched: Option<QuestionMatch>,
}

/// Why a dashboard card keeps a question of its own.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Apart {
    /// A filter mapped to another column or kind than on an earlier card.
    Mapping,
    /// A filter of its dashboard would feed a variable it does not map.
    BoardFilter,
    /// The translator refuses the mappings of all its cards together.
    Union(Skip),
    /// The question mijhar holds does not take its filters.
    Held,
    /// The question mijhar holds is in the trash.
    Trashed,
    /// Its question is not saved.
    NotSaved(Skip),
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct PrivateCard {
    pub(crate) card_id: i64,
    pub(crate) dashboard_id: i64,
    pub(crate) card: String,
    pub(crate) dashboard: String,
    pub(crate) reason: Apart,
}

impl PrivateCard {
    fn new(card: &Card, dashboard: &Dashboard, reason: Apart) -> Self {
        Self {
            card_id: card.id,
            dashboard_id: dashboard.id,
            card: card.name.clone(),
            dashboard: dashboard.name.clone(),
            reason,
        }
    }
}

/// What the chart of a question on no dashboard lost, which no dashboard's
/// lines say.
#[derive(Debug)]
pub(crate) struct Loose {
    pub(crate) title: String,
    pub(crate) display: String,
    pub(crate) change: Option<Change>,
    pub(crate) ignored: Vec<Ignored>,
}

#[derive(Debug, Default)]
pub(crate) struct Questions {
    /// In the order of `cards.json`, written and held alike.
    pub(crate) planned: Vec<PlannedQuestion>,
    pub(crate) apart: Vec<PrivateCard>,
    pub(crate) loose: Vec<Loose>,
}

/// Mijhar checks the saved question limit before saving any imported content.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
#[error(
    "{total} saved questions would be more than the {max} mijhar takes \
     ({new} new, {held} there already). No imported content was saved",
    max = MAX_SAVED
)]
pub struct QuestionLimit {
    total: usize,
    new: usize,
    held: usize,
}

impl Questions {
    pub(crate) fn new_ones(&self) -> impl Iterator<Item = &PlannedQuestion> {
        self.planned.iter().filter(|question| question.id < 0)
    }

    /// Whether the new questions fit beside the `held` ones.
    pub(crate) fn check(&self, held: usize) -> Result<(), QuestionLimit> {
        let new = self.new_ones().count();
        let total = held + new;
        if new > 0 && total > usize::try_from(MAX_SAVED).unwrap_or(usize::MAX) {
            return Err(QuestionLimit { total, new, held });
        }
        Ok(())
    }
}

struct Candidate<'a> {
    card: &'a Card,
    question: PlannedQuestion,
    native: NativeCard<'a>,
    members: Vec<Spot>,
}

/// Plans the questions, and points each dashboard card that shares one at it:
/// `boards` is changed before the dashboards are planned from it.
pub(super) fn plan<'a>(
    export: &'a Export,
    (cards, ctx): (&HashMap<i64, &'a Card>, &mbql::Context<'_>),
    (targets, existing): (&'a Targets, &Existing),
    boards: &mut [ReadBoard<'a>],
    out: &mut Plan,
) {
    let filters: Vec<HashSet<String>> = boards.iter().map(filter_names).collect();
    let old: Vec<bool> = boards.iter().map(|b| written_before(b, existing)).collect();
    let ground = Ground {
        boards,
        filters: &filters,
        ctx,
        targets,
    };
    let mut candidates: Vec<Candidate<'a>> = Vec::new();
    for card in &export.cards {
        let spots = spots_of(card.id, ground.boards);
        match candidate(export, card, cards, &spots, &ground) {
            Ok((mut candidate, apart)) => {
                let placeholder = i64::try_from(candidates.len() + 1).unwrap_or(i64::MAX);
                candidate.question.id = -placeholder;
                out.questions
                    .apart
                    .extend(private(card, &apart, ground.boards));
                candidates.push(candidate);
            }
            Err(reason) => not_saved(card, reason, &spots, ground.boards, out),
        }
    }
    let planned = candidates.iter_mut().map(|c| &mut c.question).collect();
    matching::assign(planned, &existing.questions);
    for candidate in candidates {
        place(candidate, boards, (&filters, &old), out);
    }
}

/// The question of one card with the cards that cannot share it, or why the
/// card gets no question. Its id is not set yet.
fn candidate<'a>(
    export: &'a Export,
    card: &'a Card,
    cards: &HashMap<i64, &'a Card>,
    spots: &[Spot],
    ground: &Ground<'a, '_>,
) -> Result<(Candidate<'a>, Vec<(Spot, Apart)>), Skip> {
    let folder = folder::place_card(card, &export.collections, cards).map_err(Skip::LeftOut)?;
    let shared = match classify::classify(card, ground.targets) {
        Err(Skip::GuiQuestion) => sharing::builder(card, spots, ground)?,
        // A SQL question's text follows no dashboard, so all of them share it.
        other => Shared {
            native: other?,
            members: spots.to_vec(),
            apart: Vec::new(),
        },
    };
    let chart = charts::chart(card, shared.native.builder.as_ref());
    let content = convert::widget(&DashCard::default(), &shared.native, chart);
    let filters = question_filters(&shared, ground.boards);
    if !(content_fits(&content)
        && visual_config_fits(content.chart_type, &content.visual_config)
        && filters_fit(&filters))
    {
        return Err(Skip::Content);
    }
    let candidate = Candidate {
        card,
        question: PlannedQuestion {
            card_id: card.id,
            folder,
            content,
            filters,
            id: 0,
            trashed: false,
            matched: None,
        },
        native: shared.native,
        members: shared.members,
    };
    Ok((candidate, shared.apart))
}

/// One filter per variable, as the first dashboard that places the question
/// and fills it names it. A variable no dashboard fills keeps its own label.
fn question_filters(shared: &Shared<'_>, boards: &[ReadBoard<'_>]) -> Vec<DashboardFilter> {
    let mut filters = Vec::new();
    for &(board, card) in &shared.members {
        let Some(board) = boards.get(board) else {
            continue;
        };
        if let Some((dashcard, native)) = board.moved.get(card) {
            let built = dashboard_filters::filters(board.dashboard, &[(*dashcard, native)]);
            filters = with_filters(&filters, &built.filters);
        }
    }
    let alone = [(&DashCard::default(), &shared.native)];
    let alone = dashboard_filters::filters(&Dashboard::default(), &alone);
    with_filters(&filters, &alone.filters)
}

/// The rules the server holds a question's filters to.
fn filters_fit(filters: &[DashboardFilter]) -> bool {
    let mut names = HashSet::new();
    let each = filters.iter().all(|filter| {
        not_blank(&filter.name)
            && !classify::is_link_param(&filter.name)
            && names.insert(filter.name.as_str())
            && filter
                .values_query
                .as_ref()
                .is_none_or(|query| not_blank(&query.sql) && filter.allowed_values.is_empty())
    });
    each && pairing_is_valid(filters)
}

/// Points the member cards at the question. Their content becomes the
/// question's, so the report and the alerts read what mijhar will show.
fn place(
    candidate: Candidate<'_>,
    boards: &mut [ReadBoard<'_>],
    (filters, old): (&[HashSet<String>], &[bool]),
    out: &mut Plan,
) {
    let Candidate {
        card,
        question,
        native,
        members,
    } = candidate;
    let sql = &question.content.sql_query;
    let variables: HashSet<&str> = template::names(sql).collect();
    for (board, at) in members {
        let Some(read) = boards.get_mut(board) else {
            continue;
        };
        let Some((_, own)) = read.moved.get_mut(at) else {
            continue;
        };
        // Only a question mijhar holds can fail this, as the planned ones were
        // built to fit, and only a dashboard written now takes the card.
        let fits = filters
            .get(board)
            .is_some_and(|filters| sharing::takes(&variables, &own.variables, filters));
        let apart = if question.trashed {
            Some(Apart::Trashed)
        } else {
            (native.builder.is_some() && !fits).then_some(Apart::Held)
        };
        let written = old.get(board) != Some(&true);
        if let Some(reason) = apart.as_ref().filter(|_| written) {
            out.questions
                .apart
                .push(PrivateCard::new(card, read.dashboard, reason.clone()));
        }
        // A card on a question in the trash keeps what Metabase has, and so
        // does one the question does not fit.
        if question.trashed || (apart.is_some() && written) {
            continue;
        }
        own.sql = Cow::Owned(sql.clone());
        own.builder.clone_from(&native.builder);
        own.question = Some(question.id);
    }
    out.moved_into.insert(native.target.slug.clone());
    // What a dashboard's lines say of its cards, said for a new question
    // that is on none.
    if question.id < 0 && spots_of(card.id, boards).is_empty() {
        // A card refused on its dashboard is counted there.
        if !out.skipped_cards.iter().any(|c| c.id == card.id) {
            boards::count(&native, out);
        }
        let chart = charts::chart(card, native.builder.as_ref());
        if chart.change.is_some() || !chart.ignored.is_empty() {
            out.questions.loose.push(Loose {
                title: card.name.clone(),
                display: card.display.clone(),
                change: chart.change,
                ignored: chart.ignored,
            });
        }
    }
    out.questions.planned.push(question);
}

/// A card without a saved question stays a card of its own on the
/// dashboards that hold it, and is listed as not moved when none does.
fn not_saved(card: &Card, reason: Skip, spots: &[Spot], boards: &[ReadBoard<'_>], out: &mut Plan) {
    if spots.is_empty() {
        // A card that failed on a dashboard is listed there already.
        if !out.skipped_cards.iter().any(|c| c.id == card.id) {
            let skipped = skipped_card(card.id, &card.name, None, reason);
            out.skipped_cards.push(skipped);
        }
        return;
    }
    // A personal or archived card stays on its dashboards as before.
    if !matches!(reason, Skip::LeftOut(_)) {
        let apart: Vec<_> = spots
            .iter()
            .map(|&spot| (spot, Apart::NotSaved(reason.clone())))
            .collect();
        out.questions.apart.extend(private(card, &apart, boards));
    }
}

fn private<'a>(
    card: &'a Card,
    apart: &'a [(Spot, Apart)],
    boards: &'a [ReadBoard<'_>],
) -> impl Iterator<Item = PrivateCard> + 'a {
    apart.iter().filter_map(|((board, _), reason)| {
        let dashboard = boards.get(*board)?.dashboard;
        Some(PrivateCard::new(card, dashboard, reason.clone()))
    })
}

/// Where the card is among the cards that move.
fn spots_of(card_id: i64, boards: &[ReadBoard<'_>]) -> Vec<Spot> {
    let boards = boards.iter().enumerate();
    boards
        .flat_map(|(board, read)| {
            let cards = read.moved.iter().enumerate();
            cards
                .filter(move |(_, (_, native))| native.card.id == card_id)
                .map(move |(card, _)| (board, card))
        })
        .collect()
}

/// Whether an earlier run wrote the dashboard, which is then left as it is.
fn written_before(board: &ReadBoard<'_>, existing: &Existing) -> bool {
    board.folder.as_ref().is_ok_and(|folder| {
        let key = (folder.clone(), board.dashboard.name.clone());
        existing.titles.contains(&key)
    })
}

/// A dashboard gets one filter per variable name of its cards.
fn filter_names(board: &ReadBoard<'_>) -> HashSet<String> {
    let cards = board.moved.iter();
    cards
        .flat_map(|(_, native)| &native.variables)
        .map(|variable| variable.name.clone())
        .collect()
}
