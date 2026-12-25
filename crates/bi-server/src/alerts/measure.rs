//! Reading the number now: the card's query with the alert's filter values,
//! through the same template, guard, executor, project limits and shared
//! slots as any run, but never through the cache (a cached number is up to
//! a minute old, and an alert is about the number now).

use crate::mail::{self, config::MailConfig};
use crate::query::slot::Slot;
use crate::rbac::content::unprotected_dashboard;
use bi_engine::EngineError;
use bi_store::json_fields::{AlertValue, KpiMode, PublicFilters};
use bi_store::models::{ChartType, QuerySource};
use bi_store::repos::alerts::{self, Alert, Op};
use sqlx::types::chrono::NaiveDateTime;

use super::value::{self, Reading, SAMPLE_ROWS, Shape};
use super::{Failure, Rule};
use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::query::unattended;
use crate::routes::widgets::Target;
use crate::state::AppState;

pub(super) async fn revision(state: &AppState) -> Result<i64, AppError> {
    Ok(
        sqlx::query_scalar("SELECT revision FROM field_state WHERE id = 1")
            .fetch_one(&state.pool)
            .await
            .map_err(bi_store::StoreError::from)?,
    )
}

/// Keep the original revision even if access is revoked and restored during a wait.
pub(super) struct Channel<'a> {
    dashboard: i64,
    revision: i64,
    saved: Option<&'a Alert>,
}

impl<'a> Channel<'a> {
    pub(super) async fn open(
        state: &AppState,
        dashboard: i64,
        saved: Option<&'a Alert>,
        revision: i64,
    ) -> Result<Self, AppError> {
        let channel = Self {
            dashboard,
            revision,
            saved,
        };
        channel.recheck(state).await?;
        Ok(channel)
    }

    pub(super) async fn recheck(&self, state: &AppState) -> Result<(), AppError> {
        if let Some(alert) = self.saved
            && alerts::get(&state.pool, alert.id).await? != *alert
        {
            return Err(AppError::Forbidden);
        }
        if !unprotected_dashboard(&state.pool, self.dashboard).await?
            || revision(state).await? != self.revision
        {
            return Err(AppError::Forbidden);
        }
        Ok(())
    }

    /// `recheck`, and the board may still leave the server: a linked filter
    /// or a period makes it private without advancing the revision, and a
    /// draft holds no row that forbids it. Apart from `recheck` because this
    /// refusal is the alert's own failure, written on it as the reason.
    pub(super) async fn recheck_board(&self, state: &AppState) -> Result<(), AppError> {
        self.recheck(state).await?;
        unattended::require_shareable(&state.pool, self.dashboard).await
    }

    pub(super) async fn slot(&self, state: &AppState) -> Result<Slot, AppError> {
        let slot = state.slots.take().await?;
        self.recheck_board(state).await?;
        Ok(slot)
    }

    pub(super) async fn deliver(
        &self,
        state: &AppState,
        config: &MailConfig,
        target: &mail::Target,
        content: &mail::Content,
    ) -> Result<mail::Delivery, AppError> {
        let check = || async {
            self.recheck_board(state).await?;
            if let Some(alert) = self.saved {
                mail::Subscription::Alert(alert.id)
                    .verify(&state.pool, target, self.revision)
                    .await?;
            }
            Ok(())
        };
        #[cfg(test)]
        if super::tests::fields::SENT.try_with(|_| ()).is_ok() {
            check().await?;
            super::tests::fields::SENT.with(|count| count.set(count.get() + 1));
            return Ok(mail::Delivery {
                sent: 1,
                rejected: Vec::new(),
            });
        }
        mail::deliver_checked(config, target, content, check).await
    }
}

/// What a read of the card found.
#[derive(Debug)]
pub struct Measured {
    pub reading: Reading,
    /// The filter values the query ran with, relative dates resolved.
    pub values: FilterValues,
}

/// Reads the number of `rule` from the card at `now`. Any failure is
/// returned as its code, ready to be written on the alert.
pub(super) async fn measure(
    channel: &Channel<'_>,
    state: &AppState,
    rule: &Rule<'_>,
    target: &Target,
    now: NaiveDateTime,
) -> Result<Measured, AppError> {
    #[cfg(test)]
    let _ = super::tests::fields::READS.try_with(|count| count.set(count.get() + 1));
    let values = filters::resolve_saved(
        &target.filters,
        &as_values(rule.filters),
        now,
        state.config.utc_offset,
    )?;
    let output = run(channel, state, target, rule, &values).await?;
    channel.recheck(state).await?;
    let shape = shape(rule, target);
    let reading = value::read(&output, shape).map_err(AppError::AlertValue)?;
    Ok(Measured { reading, values })
}

fn as_values(filters: &PublicFilters) -> FilterValues {
    filters.0.clone()
}

async fn run(
    channel: &Channel<'_>,
    state: &AppState,
    target: &Target,
    rule: &Rule<'_>,
    values: &FilterValues,
) -> Result<bi_engine::limits::Output, AppError> {
    // The result is held in memory until it is read, like any run. One
    // number needs one row, and a table needs its first few: the read stops
    // there instead of at the project's limit.
    let _slot = channel.slot(state).await?;
    let rows = rows_wanted(rule, target);
    unattended::run(state, target, QuerySource::Alert, values, rows).await
}

/// A card that is a number, or an alert on whether rows appear, reads the
/// top of the result; a column picked over all rows reads them all.
fn rows_wanted(rule: &Rule<'_>, target: &Target) -> u64 {
    match shape(rule, target) {
        Shape::Card { .. } => 1,
        Shape::Rows { .. } => u64::try_from(SAMPLE_ROWS).unwrap_or(1),
        Shape::Column { .. } => u64::MAX,
    }
}

/// Which number of the card the alert watches. A `kpi` that compares its last
/// row with the one before reads that last row.
pub fn shape<'a>(rule: &'a Rule<'_>, target: &'a Target) -> Shape<'a> {
    let config = &target.widget.visual_config;
    match (rule.op, rule.value) {
        (Op::Rows, _) => Shape::Rows {
            settings: config.column_settings(target.widget.chart_type),
        },
        (_, AlertValue::Column(pick)) => Shape::Column {
            name: &pick.column,
            pick: pick.pick,
        },
        (_, AlertValue::Card(_))
            if target.widget.chart_type == ChartType::Kpi
                && config.kpi_mode == Some(KpiMode::Series) =>
        {
            match config.y.first() {
                Some(name) => Shape::Column {
                    name,
                    pick: bi_store::json_fields::Pick::Last,
                },
                None => Shape::Card { preferred: None },
            }
        }
        (_, AlertValue::Card(_)) => Shape::Card {
            preferred: config.y.first().map(String::as_str),
        },
    }
}

impl From<AppError> for Failure {
    fn from(err: AppError) -> Self {
        let retryable = matches!(
            err,
            AppError::SmtpUnavailable
                | AppError::Engine(
                    EngineError::QueryTimeout
                        | EngineError::SourceUnavailable
                        | EngineError::Unavailable
                )
        );
        Self {
            code: err.code(),
            retryable,
        }
    }
}
