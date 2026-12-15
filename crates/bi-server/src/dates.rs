//! Calendar arithmetic for alerts and reports: relative filter dates and the
//! time of the next check. Every function takes the current time as an
//! argument, so a test can pin it; none reads the clock.
//!
//! `sqlx` re-exports only the date types, not the calendar methods, so the
//! days are counted here. The algorithm is Howard Hinnant's civil-from-days,
//! which is exact for every proleptic Gregorian date, leap years included.

mod report;

use bi_store::filter_defaults::{BadRelative, RelativeUnit, parse_relative};
use bi_store::repos::alerts::Frequency;
use sqlx::types::chrono::{DateTime, NaiveDateTime, Utc};

pub use report::{ReportTime, is_missed, next_run};

const DAY: i64 = 86_400;
const HOUR: i64 = 3_600;
/// Largest offset any time zone has.
const MAX_OFFSET: i64 = 14 * HOUR;

/// The clock, to the second: the one place that reads it, so every other
/// function here can take the time as an argument.
pub fn now() -> NaiveDateTime {
    from_seconds(Utc::now().timestamp())
}

/// A stored time as every route writes it: `2026-12-09 10:00:00`.
pub fn timestamp(at: NaiveDateTime) -> String {
    at.format("%Y-%m-%d %H:%M:%S").to_string()
}

/// `REPORTS_UTC_OFFSET`: a fixed distance from UTC, with no daylight saving.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct UtcOffset {
    seconds: i64,
}

impl UtcOffset {
    pub const UTC: Self = Self { seconds: 0 };

    /// `+03:00` or `-05:30`: a sign, two digits of hours, a colon, two of
    /// minutes. Nothing else, and nothing past 14 hours.
    pub fn parse(text: &str) -> Option<Self> {
        let sign = match text.as_bytes().first()? {
            b'+' => 1,
            b'-' => -1,
            _ => return None,
        };
        let (hours, minutes) = text.get(1..)?.split_once(':')?;
        let two_digits = |part: &str| {
            (part.len() == 2 && part.bytes().all(|b| b.is_ascii_digit()))
                .then(|| part.parse::<i64>().ok())
                .flatten()
        };
        let (hours, minutes) = (two_digits(hours)?, two_digits(minutes)?);
        let seconds = hours * HOUR + minutes * 60;
        (minutes < 60 && seconds <= MAX_OFFSET).then_some(Self {
            seconds: sign * seconds,
        })
    }

    /// The text `parse` reads, as the API shows it.
    pub fn label(self) -> String {
        let sign = if self.seconds < 0 { '-' } else { '+' };
        let minutes = self.seconds.abs() / 60;
        format!("{sign}{:02}:{:02}", minutes / 60, minutes % 60)
    }
}

/// A filter value that moves with the day it is read on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Relative {
    /// Today minus this many days, 0 to 366.
    Day(i64),
    /// The first day of the month this many months back, 0 to 24.
    Month(i64),
    /// The last day of the month this many months back, 1 to 24. There is no
    /// 0: the month in progress has not ended.
    MonthEnd(i64),
}

/// Parses the same date values accepted in stored dashboard defaults.
pub fn relative(value: &str) -> Result<Option<Relative>, BadRelative> {
    Ok(parse_relative(value)?.map(|(unit, count)| match unit {
        RelativeUnit::Day => Relative::Day(count),
        RelativeUnit::Month => Relative::Month(count),
        RelativeUnit::MonthEnd => Relative::MonthEnd(count),
    }))
}

impl Relative {
    /// The date as `YYYY-MM-DD`, in the zone `offset` gives, on the day
    /// `now` falls in there.
    pub fn resolve(self, now: NaiveDateTime, offset: UtcOffset) -> String {
        let today = local_days(now, offset);
        let (year, month, day) = match self {
            Self::Day(count) => civil_from_days(today - count),
            Self::Month(count) => {
                let (year, month) = months_back(today, count);
                (year, month, 1)
            }
            Self::MonthEnd(count) => {
                let (year, month) = months_back(today, count);
                (year, month, days_in_month(year, month))
            }
        };
        format!("{year:04}-{month:02}-{day:02}")
    }
}

/// The year and month (1 to 12) `count` months before the month `today`
/// (days since 1970-01-01) falls in.
fn months_back(today: i64, count: i64) -> (i64, i64) {
    let (year, month, _) = civil_from_days(today);
    let months = year * 12 + (month - 1) - count;
    (months.div_euclid(12), months.rem_euclid(12) + 1)
}

fn days_in_month(year: i64, month: i64) -> i64 {
    let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
    match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

/// When the next check of an alert is due: the next full hour for an hourly
/// one, the next `hour` o'clock for a daily one, both by the clock of
/// `offset`, and always after `now`.
pub fn next_check(
    frequency: Frequency,
    hour: Option<i64>,
    now: NaiveDateTime,
    offset: UtcOffset,
) -> NaiveDateTime {
    let local = now.and_utc().timestamp() + offset.seconds;
    let due = match (frequency, hour) {
        (Frequency::Daily, Some(hour)) => {
            let today = local.div_euclid(DAY) * DAY + hour * HOUR;
            if today > local { today } else { today + DAY }
        }
        _ => (local.div_euclid(HOUR) + 1) * HOUR,
    };
    from_seconds(due - offset.seconds)
}

/// `now` as a time of day in the zone: hour and minute, for the text of a message.
pub fn local_clock(now: NaiveDateTime, offset: UtcOffset) -> (i64, i64) {
    let local = now.and_utc().timestamp() + offset.seconds;
    let seconds = local.rem_euclid(DAY);
    (seconds / HOUR, seconds % HOUR / 60)
}

/// `now` as a date in the zone: year, month and day.
pub fn local_date(now: NaiveDateTime, offset: UtcOffset) -> (i64, i64, i64) {
    civil_from_days(local_days(now, offset))
}

/// `time` plus `seconds`.
pub fn plus_seconds(time: NaiveDateTime, seconds: i64) -> NaiveDateTime {
    from_seconds(time.and_utc().timestamp() + seconds)
}

/// Whole seconds from `earlier` to `later`.
pub fn seconds_between(earlier: NaiveDateTime, later: NaiveDateTime) -> i64 {
    later.and_utc().timestamp() - earlier.and_utc().timestamp()
}

fn local_days(now: NaiveDateTime, offset: UtcOffset) -> i64 {
    (now.and_utc().timestamp() + offset.seconds).div_euclid(DAY)
}

fn from_seconds(seconds: i64) -> NaiveDateTime {
    // Only a value 262,000 years away is out of range; the clock is not.
    DateTime::from_timestamp(seconds, 0)
        .map(|time| time.naive_utc())
        .unwrap_or_default()
}

/// Year, month (1 to 12) and day of the month for a count of days since
/// 1970-01-01.
fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let day_of_era = z.rem_euclid(146_097);
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let shifted_month = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * shifted_month + 2) / 5 + 1;
    let month = if shifted_month < 10 {
        shifted_month + 3
    } else {
        shifted_month - 9
    };
    let year = year_of_era + era * 400 + i64::from(month <= 2);
    (year, month, day)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
    }

    fn off(text: &str) -> UtcOffset {
        UtcOffset::parse(text).unwrap()
    }

    fn day(n: i64, now: &str, offset: &str) -> String {
        Relative::Day(n).resolve(at(now), off(offset))
    }

    fn month(n: i64, now: &str, offset: &str) -> String {
        Relative::Month(n).resolve(at(now), off(offset))
    }

    fn month_end(n: i64, now: &str, offset: &str) -> String {
        Relative::MonthEnd(n).resolve(at(now), off(offset))
    }

    #[test]
    fn offsets_are_a_sign_hours_and_minutes() {
        for (text, label) in [
            ("+00:00", "+00:00"),
            ("+03:00", "+03:00"),
            ("-05:30", "-05:30"),
            ("+14:00", "+14:00"),
            ("-00:00", "+00:00"),
        ] {
            assert_eq!(UtcOffset::parse(text).unwrap().label(), label, "{text}");
        }
        for bad in [
            "",
            "03:00",
            "+3:00",
            "+0300",
            "+03:0",
            "+03:60",
            "+14:01",
            "+15:00",
            "UTC",
            "+aa:bb",
            "+03:00 ",
            "++03:00",
            "+03:00:00",
        ] {
            assert_eq!(UtcOffset::parse(bad), None, "{bad:?}");
        }
    }

    #[test]
    fn relative_values_are_day_or_month_within_their_limits() {
        assert_eq!(relative("2026-12-01"), Ok(None));
        assert_eq!(relative(""), Ok(None));
        assert_eq!(relative("@day:0"), Ok(Some(Relative::Day(0))));
        assert_eq!(relative("@day:366"), Ok(Some(Relative::Day(366))));
        assert_eq!(relative("@month:0"), Ok(Some(Relative::Month(0))));
        assert_eq!(relative("@month:24"), Ok(Some(Relative::Month(24))));
        assert_eq!(relative("@month_end:1"), Ok(Some(Relative::MonthEnd(1))));
        assert_eq!(relative("@month_end:24"), Ok(Some(Relative::MonthEnd(24))));
        for bad in [
            "@day:367",
            "@month:25",
            "@month_end:0",
            "@month_end:25",
            "@month_end:",
            "@month_end",
            "@monthend:1",
            "@day:",
            "@day",
            "@day:-1",
            "@day:+1",
            "@day:1.5",
            "@day: 1",
            "@week:1",
            "@",
            "@Day:1",
            "@day:99999999999999999999",
        ] {
            assert_eq!(relative(bad), Err(BadRelative), "{bad}");
        }
    }

    #[test]
    fn a_day_is_counted_back_from_the_day_it_is_there() {
        assert_eq!(day(0, "2026-12-09 10:00:00", "+00:00"), "2026-12-09");
        assert_eq!(day(1, "2026-12-09 10:00:00", "+00:00"), "2026-12-08");
        assert_eq!(day(7, "2026-12-09 10:00:00", "+00:00"), "2026-12-02");
        assert_eq!(day(366, "2026-12-09 10:00:00", "+00:00"), "2025-12-08");
    }

    #[test]
    fn midnight_is_the_midnight_of_the_offset_not_of_utc() {
        // 22:30 UTC is already tomorrow at +03:00 and still today at -05:00.
        assert_eq!(day(0, "2026-12-09 22:30:00", "+03:00"), "2026-12-10");
        assert_eq!(day(0, "2026-12-09 22:30:00", "-05:00"), "2026-12-09");
        assert_eq!(day(0, "2026-12-10 02:59:59", "-03:00"), "2026-12-09");
        assert_eq!(day(0, "2026-12-10 03:00:00", "-03:00"), "2026-12-10");
        assert_eq!(day(0, "2026-12-09 20:59:59", "+03:00"), "2026-12-09");
        assert_eq!(day(0, "2026-12-09 21:00:00", "+03:00"), "2026-12-10");
        assert_eq!(day(0, "2026-12-09 18:29:59", "+05:30"), "2026-12-09");
        assert_eq!(day(0, "2026-12-09 18:30:00", "+05:30"), "2026-12-10");
    }

    #[test]
    fn a_rolling_thirty_day_period_moves_its_sql_binds_at_local_midnight() {
        use bi_engine::template::{self, BindValue};

        use crate::query::filters::{FilterValues, resolve_relative, variables};
        use crate::test_support::fixtures::date_filter;

        let defined = [date_filter("from"), date_filter("to")];
        let supplied = FilterValues::from([
            ("from".to_owned(), vec!["@day:30".to_owned()]),
            ("to".to_owned(), vec!["@day:1".to_owned()]),
        ]);
        let offset = off("+03:00");
        let query = "SELECT day FROM orders WHERE day >= {{from}} AND day <= {{to}}";
        for (now, from, to) in [
            ("2024-02-29 20:59:59", "2024-01-30", "2024-02-28"),
            ("2024-02-29 21:00:00", "2024-01-31", "2024-02-29"),
        ] {
            let dates = resolve_relative(&defined, &supplied, at(now), offset).unwrap();
            let vars = variables(&defined, &dates).unwrap();
            let rendered = template::render(query, &vars).unwrap();
            assert_eq!(
                rendered.sql,
                "SELECT day FROM orders WHERE day >= ? AND day <= ?"
            );
            assert_eq!(
                rendered.binds,
                [
                    BindValue::Date(from.to_owned()),
                    BindValue::Date(to.to_owned())
                ]
            );
        }
    }

    #[test]
    fn days_cross_months_years_and_leap_days() {
        assert_eq!(day(1, "2026-03-01 12:00:00", "+00:00"), "2026-02-28");
        assert_eq!(day(1, "2024-03-01 12:00:00", "+00:00"), "2024-02-29");
        assert_eq!(day(1, "2028-03-01 12:00:00", "+00:00"), "2028-02-29");
        assert_eq!(day(1, "2100-03-01 12:00:00", "+00:00"), "2100-02-28");
        assert_eq!(day(1, "2000-03-01 12:00:00", "+00:00"), "2000-02-29");
        assert_eq!(day(1, "2027-01-01 00:00:00", "+00:00"), "2026-12-31");
        assert_eq!(day(366, "2024-12-31 12:00:00", "+00:00"), "2023-12-31");
        assert_eq!(day(0, "2024-02-29 23:59:59", "+00:00"), "2024-02-29");
        assert_eq!(day(0, "1970-01-01 00:00:00", "+00:00"), "1970-01-01");
        assert_eq!(day(1, "1970-01-01 00:00:00", "+00:00"), "1969-12-31");
    }

    #[test]
    fn a_month_is_the_first_day_of_the_month_that_many_back() {
        assert_eq!(month(0, "2026-12-09 10:00:00", "+00:00"), "2026-12-01");
        assert_eq!(month(1, "2026-12-09 10:00:00", "+00:00"), "2026-11-01");
        assert_eq!(month(12, "2026-12-09 10:00:00", "+00:00"), "2025-12-01");
        assert_eq!(month(24, "2026-12-09 10:00:00", "+00:00"), "2024-12-01");
        // Across a year, from the first month, and from the last day of a
        // month that the month before it is shorter than.
        assert_eq!(month(1, "2026-01-15 10:00:00", "+00:00"), "2025-12-01");
        assert_eq!(month(2, "2026-01-15 10:00:00", "+00:00"), "2025-11-01");
        assert_eq!(month(1, "2026-03-31 10:00:00", "+00:00"), "2026-02-01");
        assert_eq!(month(1, "2024-03-31 10:00:00", "+00:00"), "2024-02-01");
    }

    #[test]
    fn a_month_end_is_the_last_day_of_the_month_that_many_back() {
        assert_eq!(month_end(1, "2026-12-09 10:00:00", "+00:00"), "2026-11-30");
        assert_eq!(month_end(2, "2026-12-09 10:00:00", "+00:00"), "2026-10-31");
        assert_eq!(month_end(24, "2026-12-09 10:00:00", "+00:00"), "2024-12-31");
        // Across a year, and into a short February in a leap and a common year.
        assert_eq!(month_end(1, "2026-01-15 10:00:00", "+00:00"), "2025-12-31");
        assert_eq!(month_end(1, "2026-03-31 10:00:00", "+00:00"), "2026-02-28");
        assert_eq!(month_end(1, "2024-03-31 10:00:00", "+00:00"), "2024-02-29");
        assert_eq!(month_end(1, "2100-03-01 10:00:00", "+00:00"), "2100-02-28");
        assert_eq!(month_end(1, "2000-03-01 10:00:00", "+00:00"), "2000-02-29");
        // The month in progress is the one the offset says.
        assert_eq!(month_end(1, "2026-11-30 22:00:00", "+03:00"), "2026-11-30");
        assert_eq!(month_end(1, "2026-11-30 22:00:00", "+00:00"), "2026-10-31");
    }

    #[test]
    fn the_end_of_a_month_belongs_to_the_next_one_by_the_offset() {
        assert_eq!(month(0, "2026-11-30 22:00:00", "+03:00"), "2026-12-01");
        assert_eq!(month(0, "2026-11-30 22:00:00", "+00:00"), "2026-11-01");
        assert_eq!(month(0, "2026-12-01 01:00:00", "-03:00"), "2026-11-01");
        assert_eq!(day(0, "2026-12-31 21:00:00", "+03:00"), "2027-01-01");
    }

    fn next(frequency: Frequency, hour: Option<i64>, now: &str, offset: &str) -> String {
        next_check(frequency, hour, at(now), off(offset))
            .format("%Y-%m-%d %H:%M:%S")
            .to_string()
    }

    #[test]
    fn an_hourly_check_is_on_the_next_full_hour_and_always_after_now() {
        let hourly = |now: &str, offset: &str| next(Frequency::Hourly, None, now, offset);
        assert_eq!(
            hourly("2026-12-09 10:15:30", "+00:00"),
            "2026-12-09 11:00:00"
        );
        assert_eq!(
            hourly("2026-12-09 10:00:00", "+00:00"),
            "2026-12-09 11:00:00"
        );
        assert_eq!(
            hourly("2026-12-09 23:59:59", "+00:00"),
            "2026-12-10 00:00:00"
        );
        // A half-hour zone has its full hours at :30 UTC.
        assert_eq!(
            hourly("2026-12-09 10:15:00", "+05:30"),
            "2026-12-09 10:30:00"
        );
        assert_eq!(
            hourly("2026-12-09 10:30:00", "+05:30"),
            "2026-12-09 11:30:00"
        );
    }

    #[test]
    fn a_daily_check_is_at_its_hour_by_the_offset() {
        let daily =
            |hour: i64, now: &str, offset: &str| next(Frequency::Daily, Some(hour), now, offset);
        // 09:00 at +03:00 is 06:00 UTC.
        assert_eq!(
            daily(9, "2026-12-09 02:00:00", "+03:00"),
            "2026-12-09 06:00:00"
        );
        assert_eq!(
            daily(9, "2026-12-09 05:59:59", "+03:00"),
            "2026-12-09 06:00:00"
        );
        assert_eq!(
            daily(9, "2026-12-09 06:00:00", "+03:00"),
            "2026-12-10 06:00:00"
        );
        assert_eq!(
            daily(9, "2026-12-09 20:59:00", "+03:00"),
            "2026-12-10 06:00:00"
        );
        // Midnight at +03:00 is 21:00 UTC the day before.
        assert_eq!(
            daily(0, "2026-12-09 20:00:00", "+03:00"),
            "2026-12-09 21:00:00"
        );
        assert_eq!(
            daily(0, "2026-12-09 21:00:00", "+03:00"),
            "2026-12-10 21:00:00"
        );
        assert_eq!(
            daily(23, "2026-12-31 22:30:00", "+00:00"),
            "2026-12-31 23:00:00"
        );
        assert_eq!(
            daily(23, "2026-12-31 23:00:00", "+00:00"),
            "2027-01-01 23:00:00"
        );
        assert_eq!(
            daily(8, "2026-12-09 12:00:00", "-05:00"),
            "2026-12-09 13:00:00"
        );
        assert_eq!(
            daily(8, "2026-12-09 13:00:00", "-05:00"),
            "2026-12-10 13:00:00"
        );
    }

    #[test]
    fn local_date_and_clock_follow_the_offset() {
        let now = at("2026-12-09 22:30:00");
        assert_eq!(local_date(now, off("+03:00")), (2026, 12, 10));
        assert_eq!(local_clock(now, off("+03:00")), (1, 30));
        assert_eq!(local_date(now, off("-05:00")), (2026, 12, 9));
        assert_eq!(local_clock(now, off("-05:00")), (17, 30));
        assert_eq!(
            local_clock(at("2026-12-09 00:00:00"), UtcOffset::UTC),
            (0, 0)
        );
    }

    #[test]
    fn seconds_are_added_and_counted_between_times() {
        let start = at("2026-12-09 10:00:00");
        assert_eq!(plus_seconds(start, 600), at("2026-12-09 10:10:00"));
        assert_eq!(plus_seconds(start, -1), at("2026-12-09 09:59:59"));
        assert_eq!(seconds_between(start, at("2026-12-10 10:00:00")), 86_400);
        assert_eq!(seconds_between(at("2026-12-10 10:00:00"), start), -86_400);
    }
}
