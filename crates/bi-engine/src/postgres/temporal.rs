//! PostgreSQL date, time and interval values, read from the binary format and
//! written as text.

use std::fmt::Write as _;

use sqlx::types::chrono::{NaiveDate, NaiveTime};

use crate::EngineError;
use crate::executor::Format;
use crate::limits::Cell;
use crate::postgres::types::{Scalar, fixed, unreadable};

/// The date and time types, which all end up as text.
pub(super) fn temporal<'c>(
    kind: Scalar,
    bytes: &[u8],
    format: Format,
    buf: &'c mut String,
) -> Result<Cell<'c>, EngineError> {
    match kind {
        Scalar::Date => {
            date(i32::from_be_bytes(fixed(bytes)?), buf)?;
        }
        Scalar::Time => {
            time_of_day(i64::from_be_bytes(fixed(bytes)?), buf)?;
        }
        Scalar::TimeTz => {
            let (micros, west) = bytes.split_at_checked(8).ok_or_else(unreadable)?;
            time_of_day(i64::from_be_bytes(fixed(micros)?), buf)?;
            // The stored zone counts seconds west of UTC.
            let east = -i32::from_be_bytes(fixed(west)?);
            let sign = if east < 0 { '-' } else { '+' };
            let east = east.unsigned_abs();
            write!(buf, "{sign}{:02}:{:02}", east / 3600, east % 3600 / 60)
                .map_err(|_| unreadable())?;
        }
        Scalar::Timestamp => {
            timestamp(i64::from_be_bytes(fixed(bytes)?), format, buf)?;
        }
        Scalar::TimestampTz => {
            // The wire value is UTC; the zone is spelled so a browser reads
            // the instant, not a local time.
            timestamp(i64::from_be_bytes(fixed(bytes)?), format, buf)?;
            buf.push_str(match format {
                Format::Json => "Z",
                Format::Csv => "+00",
            });
        }
        Scalar::Interval => {
            interval(bytes, buf)?;
        }
        _ => return Err(unreadable()),
    }
    // "infinity" is no date, and a zone does not fit a date cell.
    let finite = !buf.ends_with("infinity");
    Ok(match kind {
        Scalar::Date if finite => Cell::Date(buf),
        Scalar::Timestamp if finite => Cell::DateTime(buf),
        _ => Cell::Text(buf),
    })
}

/// Days from 0001-01-01 (day 1) to 2000-01-01, which PostgreSQL counts from.
const DAYS_TO_2000: i32 = 730_120;

const MICROS_PER_DAY: i64 = 86_400_000_000;

/// Days since 2000-01-01.
fn date(days: i32, buf: &mut String) -> Result<(), EngineError> {
    match days {
        i32::MAX => buf.push_str("infinity"),
        i32::MIN => buf.push_str("-infinity"),
        _ => {
            let day = days
                .checked_add(DAYS_TO_2000)
                .and_then(NaiveDate::from_num_days_from_ce_opt)
                .ok_or_else(unreadable)?;
            write!(buf, "{day}").map_err(|_| unreadable())?;
        }
    }
    Ok(())
}

/// Microseconds since 2000-01-01 00:00. JSON gets ISO 8601 with a `T`, which
/// a browser reads; CSV gets PostgreSQL's own spelling with a space.
fn timestamp(micros: i64, format: Format, buf: &mut String) -> Result<(), EngineError> {
    match micros {
        i64::MAX => buf.push_str("infinity"),
        i64::MIN => buf.push_str("-infinity"),
        _ => {
            let days =
                i32::try_from(micros.div_euclid(MICROS_PER_DAY)).map_err(|_| unreadable())?;
            let of_day = micros.rem_euclid(MICROS_PER_DAY);
            let seconds = u32::try_from(of_day / 1_000_000).map_err(|_| unreadable())?;
            let nanos = u32::try_from(of_day % 1_000_000 * 1000).map_err(|_| unreadable())?;
            let day = days
                .checked_add(DAYS_TO_2000)
                .and_then(NaiveDate::from_num_days_from_ce_opt)
                .ok_or_else(unreadable)?;
            let time = NaiveTime::from_num_seconds_from_midnight_opt(seconds, nanos)
                .ok_or_else(unreadable)?;
            let separator = match format {
                Format::Json => 'T',
                Format::Csv => ' ',
            };
            write!(buf, "{day}{separator}{time}").map_err(|_| unreadable())?;
        }
    }
    Ok(())
}

/// Microseconds since midnight, with the fraction only when it is not zero.
fn time_of_day(micros: i64, buf: &mut String) -> Result<(), EngineError> {
    if !(0..=86_400_000_000).contains(&micros) {
        return Err(unreadable());
    }
    let (h, m, s, fraction) = (
        micros / 3_600_000_000,
        micros / 60_000_000 % 60,
        micros / 1_000_000 % 60,
        micros % 1_000_000,
    );
    write!(buf, "{h:02}:{m:02}:{s:02}").map_err(|_| unreadable())?;
    if fraction != 0 {
        write!(buf, ".{fraction:06}").map_err(|_| unreadable())?;
    }
    Ok(())
}

/// PostgreSQL's default `postgres` interval style: `1 year 2 mons 3 days
/// 04:05:06.5`. Each part is written only when it is not zero.
fn interval(bytes: &[u8], buf: &mut String) -> Result<(), EngineError> {
    let (micros, rest) = bytes.split_at_checked(8).ok_or_else(unreadable)?;
    let (days, months) = rest.split_at_checked(4).ok_or_else(unreadable)?;
    let micros = i64::from_be_bytes(fixed(micros)?);
    let days = i32::from_be_bytes(fixed(days)?);
    let months = i32::from_be_bytes(fixed(months)?);
    let part = |value: i64, unit: &str, buf: &mut String| -> Result<(), EngineError> {
        if value == 0 {
            return Ok(());
        }
        let space = if buf.is_empty() { "" } else { " " };
        let plural = if value == 1 { "" } else { "s" };
        write!(buf, "{space}{value} {unit}{plural}").map_err(|_| unreadable())
    };
    part(i64::from(months / 12), "year", buf)?;
    part(i64::from(months % 12), "mon", buf)?;
    part(i64::from(days), "day", buf)?;
    if micros != 0 || buf.is_empty() {
        if !buf.is_empty() {
            buf.push(' ');
        }
        if micros < 0 {
            buf.push('-');
        }
        let micros = micros.unsigned_abs();
        let (h, m, s, fraction) = (
            micros / 3_600_000_000,
            micros / 60_000_000 % 60,
            micros / 1_000_000 % 60,
            micros % 1_000_000,
        );
        write!(buf, "{h:02}:{m:02}:{s:02}").map_err(|_| unreadable())?;
        if fraction != 0 {
            let digits = format!("{fraction:06}");
            write!(buf, ".{}", digits.trim_end_matches('0')).map_err(|_| unreadable())?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text_of(kind: Scalar, bytes: &[u8], format: Format) -> String {
        let mut buf = String::new();
        match temporal(kind, bytes, format, &mut buf).unwrap() {
            Cell::Text(t) | Cell::Date(t) | Cell::DateTime(t) => t.to_owned(),
            other => format!("{other:?}"),
        }
    }

    #[test]
    fn dates_and_timestamps_count_from_2000() {
        let d = |days: i32| text_of(Scalar::Date, &days.to_be_bytes(), Format::Json);
        assert_eq!(d(0), "2000-01-01");
        assert_eq!(d(8825), "2024-02-29");
        assert_eq!(d(-1), "1999-12-31");
        assert_eq!(d(i32::MAX), "infinity");
        assert_eq!(d(i32::MIN), "-infinity");

        let micros = (8825 * 86_400 + 7 * 3600 + 8 * 60 + 9) * 1_000_000_i64;
        let ts = |m: i64, f| text_of(Scalar::Timestamp, &m.to_be_bytes(), f);
        assert_eq!(ts(micros, Format::Json), "2024-02-29T07:08:09");
        assert_eq!(ts(micros, Format::Csv), "2024-02-29 07:08:09");
        assert_eq!(
            ts(micros + 120_000, Format::Json),
            "2024-02-29T07:08:09.120"
        );
        let tz = |f| text_of(Scalar::TimestampTz, &micros.to_be_bytes(), f);
        assert_eq!(tz(Format::Json), "2024-02-29T07:08:09Z");
        assert_eq!(tz(Format::Csv), "2024-02-29 07:08:09+00");
        assert_eq!(ts(i64::MAX, Format::Json), "infinity");
    }

    #[test]
    fn time_of_day_has_a_fraction_only_when_it_is_not_zero() {
        let t = |m: i64| text_of(Scalar::Time, &m.to_be_bytes(), Format::Json);
        assert_eq!(t(0), "00:00:00");
        assert_eq!(t(45_296_500_000), "12:34:56.500000");
        assert_eq!(t(86_400_000_000), "24:00:00");
        let mut bytes = 45_296_000_000_i64.to_be_bytes().to_vec();
        bytes.extend((-10_800_i32).to_be_bytes());
        assert_eq!(
            text_of(Scalar::TimeTz, &bytes, Format::Json),
            "12:34:56+03:00"
        );
    }

    #[test]
    fn an_interval_reads_like_the_server_prints_it() {
        let i = |micros: i64, days: i32, months: i32| {
            let mut bytes = micros.to_be_bytes().to_vec();
            bytes.extend(days.to_be_bytes());
            bytes.extend(months.to_be_bytes());
            text_of(Scalar::Interval, &bytes, Format::Json)
        };
        assert_eq!(i(0, 0, 0), "00:00:00");
        assert_eq!(i(14_706_500_000, 3, 14), "1 year 2 mons 3 days 04:05:06.5");
        assert_eq!(i(0, 1, 0), "1 day");
        assert_eq!(i(0, 0, 24), "2 years");
        assert_eq!(i(-3_600_000_000, -2, 0), "-2 days -01:00:00");
    }
}
