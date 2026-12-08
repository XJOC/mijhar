//! Dates and times the author typed. A date without a time on a datetime
//! column means the whole day, so the writer needs the next day's date and
//! a time written the way MySQL reads it.

use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct Date {
    year: u16,
    month: u8,
    day: u8,
}

/// What a typed text holds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Moment {
    Day(Date),
    /// `YYYY-MM-DD HH:MM:SS`, with a fraction when the text had one.
    Time(String),
}

impl Date {
    /// `YYYY-MM-DD` and nothing else, on a day that exists.
    pub(super) fn parse(text: &str) -> Option<Date> {
        let b = text.as_bytes();
        let digits = |range: std::ops::Range<usize>| -> Option<u16> {
            let part = b.get(range)?;
            if !part.iter().all(u8::is_ascii_digit) {
                return None;
            }
            std::str::from_utf8(part).ok()?.parse().ok()
        };
        if b.len() != 10 || b.get(4) != Some(&b'-') || b.get(7) != Some(&b'-') {
            return None;
        }
        let year = digits(0..4)?;
        let month = u8::try_from(digits(5..7)?).ok()?;
        let day = u8::try_from(digits(8..10)?).ok()?;
        let date = Date { year, month, day };
        let valid = (1..=12).contains(&month) && day >= 1 && day <= date.days_in_month();
        (valid && year >= 1000).then_some(date)
    }

    fn days_in_month(self) -> u8 {
        let leap = self.year.is_multiple_of(4)
            && (!self.year.is_multiple_of(100) || self.year.is_multiple_of(400));
        match self.month {
            2 if leap => 29,
            2 => 28,
            4 | 6 | 9 | 11 => 30,
            _ => 31,
        }
    }

    /// The day after, or `None` past year 9999.
    pub(super) fn next_day(self) -> Option<Date> {
        if self.day < self.days_in_month() {
            return Some(Date {
                day: self.day + 1,
                ..self
            });
        }
        if self.month < 12 {
            return Some(Date {
                month: self.month + 1,
                day: 1,
                ..self
            });
        }
        (self.year < 9999).then_some(Date {
            year: self.year + 1,
            month: 1,
            day: 1,
        })
    }
}

impl fmt::Display for Date {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:04}-{:02}-{:02}", self.year, self.month, self.day)
    }
}

/// A date, or a date with a time (`T` or a space between them). A time zone
/// suffix is not read: the column has no zone to compare it with.
pub(super) fn parse(text: &str) -> Option<Moment> {
    if let Some(date) = Date::parse(text) {
        return Some(Moment::Day(date));
    }
    let date = Date::parse(text.get(..10)?)?;
    let rest = text.get(10..)?;
    let time = rest.strip_prefix('T').or_else(|| rest.strip_prefix(' '))?;
    let (clock, fraction) = match time.split_once('.') {
        Some((clock, fraction)) => (clock, Some(fraction)),
        None => (time, None),
    };
    let mut parts = clock.split(':');
    let (hour, minute, second) = (parts.next()?, parts.next()?, parts.next()?);
    let in_range =
        |part: &str, max: u8| part.len() == 2 && part.parse::<u8>().is_ok_and(|n| n <= max);
    let fraction_ok = fraction
        .is_none_or(|f| (1..=6).contains(&f.len()) && f.bytes().all(|b| b.is_ascii_digit()));
    let valid = parts.next().is_none()
        && in_range(hour, 23)
        && in_range(minute, 59)
        && in_range(second, 59)
        && fraction_ok;
    if !valid {
        return None;
    }
    let fraction = fraction.map(|f| format!(".{f}")).unwrap_or_default();
    Some(Moment::Time(format!(
        "{date} {hour}:{minute}:{second}{fraction}"
    )))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn next(text: &str) -> Option<String> {
        Date::parse(text)?.next_day().map(|d| d.to_string())
    }

    #[test]
    fn the_next_day_crosses_months_years_and_leap_days() {
        assert_eq!(next("2024-01-31").as_deref(), Some("2024-02-01"));
        assert_eq!(next("2024-02-28").as_deref(), Some("2024-02-29"));
        assert_eq!(next("2023-02-28").as_deref(), Some("2023-03-01"));
        assert_eq!(next("2024-12-31").as_deref(), Some("2025-01-01"));
        assert_eq!(next("1900-02-28").as_deref(), Some("1900-03-01"));
        assert_eq!(next("2000-02-28").as_deref(), Some("2000-02-29"));
        assert_eq!(next("9999-12-31"), None);
    }

    #[test]
    fn only_real_dates_parse() {
        for bad in [
            "2024-13-01",
            "2024-02-30",
            "2023-02-29",
            "24-01-01",
            "2024/01/01",
            "2024-1-01",
            "2024-01-011",
            "abcd-01-01",
            "0999-01-01",
            "",
        ] {
            assert!(Date::parse(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn a_time_reads_with_a_space_or_a_t() {
        let time = |s: &str| match parse(s) {
            Some(Moment::Time(t)) => Some(t),
            _ => None,
        };
        assert_eq!(
            time("2024-05-06T07:08:09").as_deref(),
            Some("2024-05-06 07:08:09")
        );
        assert_eq!(
            time("2024-05-06 07:08:09.25").as_deref(),
            Some("2024-05-06 07:08:09.25")
        );
        assert!(matches!(parse("2024-05-06"), Some(Moment::Day(_))));
        for bad in [
            "2024-05-06T07:08",
            "2024-05-06T25:00:00",
            "2024-05-06T07:08:09Z",
            "2024-05-06T07:08:09+03:00",
            "2024-05-06T07:08:09.1234567",
            "2024-05-06x07:08:09",
            "2024-02-30T01:00:00",
            "yesterday",
        ] {
            assert!(parse(bad).is_none(), "{bad}");
        }
    }
}
