//! Metabase alerts and dashboard subscriptions as mijhar alerts and
//! scheduled reports. Every one is created paused, so a first import mails
//! nobody. `plan` is pure; `store` reads what it needs and writes it.

mod alerts;
mod board;
mod export;
mod protected;
mod recipients;
mod reports;
mod store;
mod timing;
mod values;

use std::collections::{HashMap, HashSet};

use bi_engine::EngineError;
use bi_engine::template::{self, VarKind, Variable};
use bi_store::json_fields::{DashboardFilter, FilterKind, PublicFilters};
use bi_store::models::{Role, User};
use bi_store::repos::alerts::Alert as StoredAlert;
use bi_store::repos::reports::Report as StoredReport;

use crate::export::{Card, Dashboard, Export};
use crate::plan::Plan;

pub(crate) use alerts::PlannedAlert;
pub(crate) use board::{Board, ExportBoard, Key};
pub(crate) use export::{Mailings, read};
pub(crate) use protected::Protection;
pub(crate) use reports::PlannedReport;
pub(crate) use store::{apply, state};
pub(crate) use timing::Changed;

/// The longest name the schema takes, in characters.
const NAME_CHARS: usize = 120;

/// What mijhar holds that planning needs.
#[derive(Debug, Default)]
pub(crate) struct State {
    /// The dashboards of the export that mijhar already has.
    pub(crate) boards: HashMap<Key, Board>,
    /// Those it has in the trash only. No alert or report goes to them.
    pub(crate) trashed: HashSet<Key>,
    /// At most one id per matched board. Keep the match to avoid rerouting.
    unshareable: HashSet<i64>,
    protection: Protection,
    pub(crate) users: Vec<User>,
    pub(crate) alerts: Vec<StoredAlert>,
    pub(crate) reports: Vec<StoredReport>,
    /// How many alerts and reports count against the limits: also those of a
    /// dashboard in the trash, which `alerts` and `reports` leave out.
    pub(crate) alerts_held: usize,
    pub(crate) reports_held: usize,
}

impl State {
    fn pin_refusal(&self, key: &Key) -> Option<SkipReason> {
        if self.trashed.contains(key) {
            return Some(SkipReason::Trashed);
        }
        let id = self.boards.get(key)?.id?;
        self.unshareable
            .contains(&id)
            .then(|| SkipReason::Unshareable(key.1.clone()))
    }

    /// Who the imported alerts and reports are recorded as made by: the
    /// first admin who can sign in.
    pub(crate) fn creator(&self) -> Option<&User> {
        self.users
            .iter()
            .filter(|user| user.role == Role::Admin && user.is_active)
            .min_by_key(|user| user.id)
    }
}

/// Something an alert or report had in Metabase and does not have here.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Lost {
    NotAUser(String),
    Deactivated(String),
    /// Past the 50 recipients one alert or report may have.
    OverLimit(String),
    /// Recipients Metabase listed with no address.
    NoAddress(usize),
    Channel(String),
    Schedule(Changed),
    /// A filter value the report is sent without, by the filter's name.
    Filter(String),
    /// A card that needs a filter value it is not given, by its title.
    NeedsValue(String),
}

/// Something a subscription asks of the mail that no report here does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum MailOption {
    SkipIfEmpty,
    Csv,
    Xlsx,
}

/// A subscription with such options, named whether or not it is created now.
#[derive(Debug)]
pub(crate) struct Unmoved {
    pub(crate) metabase_id: i64,
    pub(crate) name: String,
    pub(crate) options: Vec<MailOption>,
}

/// Why an alert or subscription is not created.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum SkipReason {
    /// Its channels, none of them email.
    NoEmailChannel(Vec<String>),
    NoRecipients,
    CardMissing,
    NoDashboard,
    CardNotMoved,
    NotDashboard,
    DashboardNotMoved,
    RowsNeedTable,
    NoGoal,
    NoColumn,
    UnknownCondition,
    NoAdmin,
    /// mijhar holds as many as it may.
    Full,
    /// Its dashboard is in mijhar's trash.
    Trashed,
    /// The local dashboard needs an interactive session, by title.
    Unshareable(String),
    /// It depends on a source under field protection, by title.
    Protected(String),
}

#[derive(Debug)]
pub(crate) struct Skipped {
    /// A dashboard subscription, or else an alert.
    pub(crate) report: bool,
    pub(crate) metabase_id: i64,
    pub(crate) name: String,
    pub(crate) reason: SkipReason,
    pub(crate) lost: Vec<Lost>,
}

#[derive(Debug, Default)]
pub(crate) struct Mailed {
    /// The export has no alerts or subscriptions: an older script made it.
    pub(crate) absent: bool,
    pub(crate) alerts: Vec<PlannedAlert>,
    pub(crate) reports: Vec<PlannedReport>,
    pub(crate) skipped: Vec<Skipped>,
    pub(crate) unmoved: Vec<Unmoved>,
    pub(crate) existing_alerts: usize,
    pub(crate) existing_reports: usize,
    /// The admin they are recorded as made by.
    pub(crate) creator: Option<(i64, String)>,
}

/// What the planning of one alert or subscription reads.
struct Sources<'a> {
    export: &'a Export,
    boards: &'a [ExportBoard],
    planned: HashMap<Key, Board>,
    /// The planned dashboards that will depend on a protected source.
    protected: HashSet<Key>,
    state: &'a State,
}

impl<'a> Sources<'a> {
    fn card(&self, id: i64) -> Option<&'a Card> {
        self.export.cards.iter().find(|card| card.id == id)
    }

    fn dashboard(&self, id: i64) -> Option<&'a Dashboard> {
        self.export.dashboards.iter().find(|d| d.id == id)
    }

    fn on_a_dashboard(&self, card_id: i64) -> bool {
        let mut dashcards = self.export.dashboards.iter().flat_map(|d| &d.dashcards);
        dashcards.any(|c| c.card_id == Some(card_id))
    }

    /// The dashboard as mijhar holds it, or else as this run writes it.
    fn board(&self, key: &Key) -> Option<Board> {
        let held = self.state.boards.get(key);
        held.or_else(|| self.planned.get(key)).cloned()
    }

    /// Why no new alert or report can be saved on the dashboard for its
    /// sources. Asked after the look for one mijhar already holds, which
    /// stays there paused when a source is protected later.
    fn source_refusal(&self, key: &Key) -> Option<SkipReason> {
        let held = self.state.boards.get(key).and_then(|board| board.id);
        let protected = match held {
            Some(id) => self.state.protection.boards.contains(&id),
            None => self.protected.contains(key),
        };
        protected.then(|| SkipReason::Protected(key.1.clone()))
    }
}

pub(crate) fn plan(export: &Export, plan: &Plan, state: &State) -> Mailed {
    let Some(mailings) = &export.mailings else {
        return Mailed {
            absent: true,
            ..Mailed::default()
        };
    };
    let planned = plan
        .dashboards
        .iter()
        .map(|d| {
            let key = (d.folder.clone(), d.input.title.clone());
            (key, Board::planned(d))
        })
        .collect();
    let sources = Sources {
        export,
        boards: &plan.boards,
        planned,
        protected: plan
            .dashboards
            .iter()
            .filter(|d| state.protection.covers(d, &plan.questions.planned))
            .map(|d| (d.folder.clone(), d.input.title.clone()))
            .collect(),
        state,
    };
    let mut out = Mailed {
        creator: state.creator().map(|user| (user.id, user.email.clone())),
        ..Mailed::default()
    };
    alerts::plan(&sources, &mailings.alerts, &mut out);
    reports::plan(&sources, &mailings.subscriptions, &mut out);
    out
}

/// `text` trimmed and cut to the schema's length, or `fallback` when blank.
fn name(text: &str, fallback: &str) -> String {
    let chosen = [text, fallback]
        .into_iter()
        .map(str::trim)
        .find(|text| !text.is_empty())
        .unwrap_or("Metabase");
    let cut: String = chosen.chars().take(NAME_CHARS).collect();
    cut.trim_end().to_owned()
}

/// Whether the card cannot run with `values`: a variable outside an optional
/// block has none.
fn needs_value(sql: &str, filters: &[DashboardFilter], values: &PublicFilters) -> bool {
    // A relative date is a date by the time a run reads it.
    let dated: Vec<Vec<String>> = filters
        .iter()
        .map(|filter| {
            let held = values.0.get(&filter.name).cloned().unwrap_or_default();
            let date = |value: String| match value.starts_with('@') {
                true => "2024-01-01".to_owned(),
                false => value,
            };
            held.into_iter().map(date).collect()
        })
        .collect();
    let variables: Vec<Variable<'_>> = filters
        .iter()
        .zip(&dated)
        .map(|(filter, values)| Variable {
            name: &filter.name,
            kind: match filter.kind {
                FilterKind::Text => VarKind::Text,
                FilterKind::Number => VarKind::Number,
                FilterKind::Date => VarKind::Date,
            },
            multiple: filter.multiple,
            values,
        })
        .collect();
    matches!(
        template::render(sql, &variables),
        Err(EngineError::TemplateMissingValue)
    )
}
