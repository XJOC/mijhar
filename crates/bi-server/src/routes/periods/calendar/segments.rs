use std::ops::Range;

use bi_store::json_fields::{PeriodComparison, PeriodConfig};
use sqlx::types::chrono::{NaiveDate, NaiveTime};

use super::{PeriodError, Segment, day};
use crate::dates::{self, UtcOffset};
use crate::error::AppError;
use crate::routes::input::require;

pub(super) fn union(
    mut current: Range<NaiveDate>,
    coverage: &Range<NaiveDate>,
    config: &PeriodConfig,
) -> Result<Vec<Segment>, AppError> {
    let custom = config.custom_start.as_deref().map(day).transpose()?;
    require(custom.is_some() == (config.comparison == PeriodComparison::Custom))?;
    if current.is_empty() {
        return Ok(Vec::new());
    }

    let duration = current.end - current.start;
    let base = match config.comparison {
        PeriodComparison::Previous => {
            let start = current
                .start
                .checked_sub_signed(duration)
                .ok_or(AppError::InvalidInput)?;
            start..current.start
        }
        PeriodComparison::Custom => {
            let start = custom.ok_or(AppError::InvalidInput)?;
            let end = start
                .checked_add_signed(duration)
                .ok_or(AppError::InvalidInput)?;
            if current.start < end {
                return Err(PeriodError::Overlap.into());
            }
            start..end
        }
        PeriodComparison::Year => {
            let Some(base) = annual_base(&mut current)? else {
                return Ok(Vec::new());
            };
            base
        }
    };
    if base.start < coverage.start || coverage.end < current.end {
        return Err(PeriodError::Coverage.into());
    }

    // Annual windows may overlap. Merge first so a skipped day stays a gap
    // even when it is inside both windows.
    let annual = config.comparison == PeriodComparison::Year;
    let mut segments = Vec::new();
    if base.end >= current.start {
        append(&mut segments, base.start..current.end, annual)?;
    } else {
        append(&mut segments, base, annual)?;
        append(&mut segments, current, annual)?;
    }
    Ok(segments)
}

fn annual_base(current: &mut Range<NaiveDate>) -> Result<Option<Range<NaiveDate>>, AppError> {
    let last = current.end.pred_opt().ok_or(AppError::InvalidInput)?;
    if matches!(parts(current.start), (_, 2, 29)) {
        current.start = current.start.succ_opt().ok_or(AppError::InvalidInput)?;
    }
    if matches!(parts(last), (_, 2, 29)) {
        current.end = last;
    }
    if current.is_empty() {
        return Ok(None);
    }

    // Mapping March 1 directly could pull an extra February 29 into the base.
    // Project the last included day before taking its successor.
    let last = current.end.pred_opt().ok_or(AppError::InvalidInput)?;
    let end = previous_year(last)?
        .succ_opt()
        .ok_or(AppError::InvalidInput)?;
    Ok(Some(previous_year(current.start)?..end))
}

fn previous_year(date: NaiveDate) -> Result<NaiveDate, AppError> {
    let (year, month, day) = parts(date);
    NaiveDate::from_ymd_opt(year - 1, month, day).ok_or(AppError::InvalidInput)
}

// sqlx exposes NaiveDate without chrono's Datelike trait. UTC midnight here
// indexes the civil calendar only, independent of the database session.
fn parts(date: NaiveDate) -> (i32, u32, u32) {
    let (year, month, day) = dates::local_date(date.and_time(NaiveTime::MIN), UtcOffset::UTC);
    (year as i32, month as u32, day as u32)
}

// Each side spans at most 800 selected dates and one leap gap, hence at
// most four segments in the union. No intermediate list of days is needed.
fn append(
    segments: &mut Vec<Segment>,
    mut span: Range<NaiveDate>,
    annual: bool,
) -> Result<(), AppError> {
    if annual {
        for year in parts(span.start).0..=parts(span.end).0 {
            if let Some(leap) = NaiveDate::from_ymd_opt(year, 2, 29)
                && span.contains(&leap)
            {
                if span.start < leap {
                    segments.push(Segment::new(span.start, leap));
                }
                span.start = leap.succ_opt().ok_or(AppError::InvalidInput)?;
            }
        }
    }
    if !span.is_empty() {
        segments.push(Segment::new(span.start, span.end));
    }
    Ok(())
}
