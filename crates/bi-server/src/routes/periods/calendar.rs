//! The client needs the selected range to explain a wait or a leap-day gap.
//! Only the closed, matched subset of that range may reach the query.

mod segments;

use std::ops::Range;

use bi_store::json_fields::{PeriodComparison, PeriodConfig};
use serde::Serialize;
use sqlx::types::chrono::{NaiveDate, NaiveDateTime};

use crate::dates::{Relative, UtcOffset};
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::routes::input::{not_blank, require};

const MAX_DAYS: i64 = 800;

/// What a reader puts right by choosing other dates. Anything else wrong with
/// a period is in its saved settings and stays `InvalidInput`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum PeriodError {
    #[error("not one ordered pair of dates within the limit")]
    Dates,
    #[error("the data does not cover both periods")]
    Coverage,
    #[error("the chosen period overlaps its baseline")]
    Overlap,
}

impl PeriodError {
    pub fn code(self) -> &'static str {
        match self {
            Self::Dates => "period_dates",
            Self::Coverage => "period_coverage",
            Self::Overlap => "period_overlap",
        }
    }
}

pub(crate) struct Plan {
    pub(crate) options: KpiPeriodOptions,
    /// Empty for a wait or an unmatched leap day. Never run an unbounded query.
    pub(crate) segments: Vec<Segment>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct KpiPeriodOptions {
    start: String,
    end_exclusive: String,
    time_zone: String,
    executed_at: String,
    coverage: Segment,
    comparison: PeriodComparison,
    #[serde(skip_serializing_if = "Option::is_none")]
    custom_start: Option<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Segment {
    pub(crate) start: String,
    pub(crate) end_exclusive: String,
}

impl Segment {
    fn new(start: NaiveDate, end: NaiveDate) -> Self {
        Self {
            start: start.to_string(),
            end_exclusive: end.to_string(),
        }
    }
}

pub(crate) fn offset(time_zone: &str) -> Result<UtcOffset, AppError> {
    match time_zone {
        "UTC" => Ok(UtcOffset::UTC),
        "Asia/Riyadh" => UtcOffset::parse("+03:00").ok_or(AppError::InvalidInput),
        _ => Err(AppError::InvalidInput),
    }
}

/// Use the same UTC instant and offset as the caller used to resolve relative filters.
pub(crate) fn plan(
    config: &PeriodConfig,
    values: &FilterValues,
    now: NaiveDateTime,
) -> Result<Plan, AppError> {
    let zone = offset(&config.time_zone)?;
    let today = day(&Relative::Day(0).resolve(now, zone))?;
    require(not_blank(&config.from) && not_blank(&config.to) && config.from != config.to)?;
    let selected = selection(config, values).ok_or(PeriodError::Dates)?;
    let coverage = inclusive(&config.coverage_start, &config.coverage_end)?;
    let closed = selected.start..selected.end.min(today);
    let segments = segments::union(closed, &coverage, config)?;
    let options = KpiPeriodOptions {
        start: selected.start.to_string(),
        end_exclusive: selected.end.to_string(),
        time_zone: config.time_zone.to_owned(),
        executed_at: now.format("%Y-%m-%dT%H:%M:%S%.fZ").to_string(),
        coverage: Segment::new(coverage.start, coverage.end),
        comparison: config.comparison,
        custom_start: config.custom_start.to_owned(),
    };
    Ok(Plan { options, segments })
}

fn selection(config: &PeriodConfig, values: &FilterValues) -> Option<Range<NaiveDate>> {
    let one = |name: &str| match values.get(name).map(Vec::as_slice) {
        Some([value]) => Some(value.as_str()),
        _ => None,
    };
    let selected = inclusive(one(&config.from)?, one(&config.to)?).ok()?;
    ((selected.end - selected.start).num_days() <= MAX_DAYS).then_some(selected)
}

fn day(value: &str) -> Result<NaiveDate, AppError> {
    require(value.len() == 10 && !value.starts_with("0000"))?;
    let date = NaiveDate::parse_from_str(value, "%Y-%m-%d").map_err(|_| AppError::InvalidInput)?;
    require(date.to_string() == value)?;
    Ok(date)
}

fn inclusive(start: &str, last: &str) -> Result<Range<NaiveDate>, AppError> {
    let start = day(start)?;
    // The exclusive bound must itself fit the wire format and a DATE bind.
    require(last != "9999-12-31")?;
    let end = day(last)?.succ_opt().ok_or(AppError::InvalidInput)?;
    require(start < end)?;
    Ok(start..end)
}

#[cfg(test)]
mod tests;
