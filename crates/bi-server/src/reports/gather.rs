//! Reading the cards of a report: each through the same template, guard,
//! executor, project limits and shared result slots as any run, one after
//! another, and each into the small shape its type keeps. A card that fails
//! is a section that says so, and the others still go.

use bi_store::json_fields::FailedWidget;
use bi_store::models::QuerySource;

use super::blocks::{Body, Section};
use super::load::{Item, Loaded};
use super::rows::{self, Read};
use crate::alerts::Failure;
use crate::query::filters::FilterValues;
use crate::query::unattended;
use crate::routes::card::Card;
use crate::routes::widgets::Target;
use crate::state::AppState;

#[derive(Debug)]
pub(crate) struct Gathered {
    pub sections: Vec<Section>,
    pub failed: Vec<FailedWidget>,
    /// Cards that run a query, failed or not.
    pub queried: usize,
    /// Whether every failure is one a later try can fix.
    pub retryable: bool,
}

impl Gathered {
    /// Every card failed, so there is nothing to send.
    pub fn all_failed(&self) -> bool {
        self.failed.len() == self.queried
    }
}

/// Reads every card with `values`, relative dates already resolved. Results
/// come from the cache when it holds them, as the dashboard's do.
pub(crate) async fn gather(state: &AppState, loaded: &Loaded, values: &FilterValues) -> Gathered {
    let mut gathered = Gathered {
        sections: Vec::with_capacity(loaded.items.len()),
        failed: Vec::new(),
        queried: loaded.cards.len(),
        retryable: true,
    };
    for item in &loaded.items {
        let section = match item {
            Item::Heading(text) => Section::Heading(text.clone()),
            Item::Card(at) => match loaded.cards.get(*at) {
                Some(card) => section_of(state, loaded, card, values, &mut gathered).await,
                None => continue,
            },
        };
        gathered.sections.push(section);
    }
    gathered
}

async fn section_of(
    state: &AppState,
    loaded: &Loaded,
    card: &Card,
    values: &FilterValues,
    gathered: &mut Gathered,
) -> Section {
    let widget = &card.found.widget;
    let (money, body) = match read(state, loaded, card, values).await {
        Ok(Read { body, money }) => (money, body),
        Err(failure) => {
            tracing::info!(
                widget_id = widget.id,
                code = failure.code,
                "report card failed"
            );
            gathered.failed.push(FailedWidget {
                widget_id: widget.id,
                code: failure.code.to_owned(),
            });
            gathered.retryable &= failure.retryable;
            (false, Body::Failed(failure.code.to_owned()))
        }
    };
    Section::Card {
        widget_id: widget.id,
        title: widget.title.clone(),
        money,
        body,
    }
}

async fn read(
    state: &AppState,
    loaded: &Loaded,
    card: &Card,
    values: &FilterValues,
) -> Result<Read, Failure> {
    loaded.unchanged(&state.pool).await?;
    let target = Target::of(state, card).await?;
    let widget = &target.widget;
    let (kind, config) = (widget.chart_type, &widget.visual_config);
    let unreadable = Failure {
        code: "internal",
        retryable: false,
    };
    let key = target.cache_values(values)?;
    loaded.recheck(&state.pool).await?;
    if let Some(chunks) = state.cache.get_at(loaded.revision, widget.id, &key) {
        return rows::body_of(&chunks, kind, config).ok_or(unreadable);
    }
    // The result is held in memory until it is read, like any run.
    let slot = state.slots.take().await?;
    loaded.recheck(&state.pool).await?;
    let wanted = rows::rows_wanted(kind, config);
    let output = unattended::run(state, &target, QuerySource::Schedule, values, wanted).await?;
    loaded.recheck(&state.pool).await?;
    let chunks = state
        .cache
        .keep_at(loaded.revision, target.owner(), key, output);
    let read = rows::body_of(&chunks, kind, config).ok_or(unreadable);
    drop(slot);
    read
}
