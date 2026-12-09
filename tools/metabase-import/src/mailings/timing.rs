//! When Metabase sent something, and the nearest thing mijhar can do. Hours
//! carry over as written: Metabase reads them in its report time zone and
//! mijhar in `REPORTS_UTC_OFFSET`.

use bi_store::repos::alerts::Frequency;
use bi_store::repos::reports::{Cadence, Weekdays};

use super::export::Schedule;

/// The hour of a schedule that names none.
const DEFAULT_HOUR: i64 = 8;
/// Metabase's day names, Sunday first, as `Weekdays` counts them.
const DAYS: [&str; 7] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/// A Metabase schedule, from either shape.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Every {
    Hour,
    Day,
    Week(Option<i64>),
    /// `frame` is `first`, `mid` or `last`; a weekday makes it "the first
    /// Monday".
    Month {
        frame: Option<String>,
        weekday: bool,
    },
    Minutes,
    /// A cron string no builder of Metabase's makes.
    Cron(String),
    Unknown,
}

/// What a schedule was in Metabase when mijhar's differs from it. Rendered
/// by the report.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Changed {
    Hourly,
    Weekly,
    Monthly,
    /// "The first Monday of the month" became a day of the month.
    MonthlyWeekday,
    Minutely,
    Cron(String),
    Unknown,
    /// More than one time; the first is kept.
    Several,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) struct AlertTime {
    pub(super) frequency: Frequency,
    pub(super) hour: Option<i64>,
    pub(super) changed: Vec<Changed>,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) struct ReportSlot {
    pub(super) cadence: Cadence,
    pub(super) weekdays: Weekdays,
    pub(super) month_day: Option<i64>,
    pub(super) hour: i64,
    pub(super) changed: Vec<Changed>,
}

/// Hourly and daily carry over; everything else is checked daily.
pub(super) fn alert(schedules: &[Schedule]) -> AlertTime {
    let (every, hour, mut changed) = first(schedules);
    let frequency = match every {
        Every::Hour => Frequency::Hourly,
        Every::Day => Frequency::Daily,
        other => {
            changed.extend(difference(&other));
            Frequency::Daily
        }
    };
    AlertTime {
        frequency,
        hour: (frequency == Frequency::Daily).then_some(hour),
        changed,
    }
}

/// Daily, weekly and monthly carry over; everything else goes out daily.
pub(super) fn report(schedules: &[Schedule]) -> ReportSlot {
    let (every, hour, mut changed) = first(schedules);
    let daily = Weekdays::from_days(&[0, 1, 2, 3, 4, 5, 6]).unwrap_or(Weekdays::NONE);
    let (cadence, weekdays, month_day) = match every {
        Every::Day => (Cadence::Daily, daily, None),
        Every::Week(day) => {
            if day.is_none() {
                changed.push(Changed::Unknown);
            }
            let one = Weekdays::from_days(&[day.unwrap_or(0)]).unwrap_or(Weekdays::NONE);
            (Cadence::Weekly, one, None)
        }
        Every::Month { frame, weekday } => {
            if weekday {
                changed.push(Changed::MonthlyWeekday);
            }
            let day = match frame.as_deref() {
                Some("mid") => 15,
                Some("last") => -1,
                _ => 1,
            };
            (Cadence::Monthly, Weekdays::NONE, Some(day))
        }
        other => {
            changed.extend(difference(&other));
            (Cadence::Daily, daily, None)
        }
    };
    ReportSlot {
        cadence,
        weekdays,
        month_day,
        hour,
        changed,
    }
}

fn difference(every: &Every) -> Option<Changed> {
    match every {
        Every::Day => None,
        Every::Hour => Some(Changed::Hourly),
        Every::Week(_) => Some(Changed::Weekly),
        Every::Month { .. } => Some(Changed::Monthly),
        Every::Minutes => Some(Changed::Minutely),
        Every::Cron(text) => Some(Changed::Cron(text.clone())),
        Every::Unknown => Some(Changed::Unknown),
    }
}

/// The first schedule, its hour, and whether others were left out.
fn first(schedules: &[Schedule]) -> (Every, i64, Vec<Changed>) {
    let changed = (schedules.len() > 1)
        .then_some(Changed::Several)
        .into_iter()
        .collect();
    let Some(schedule) = schedules.first() else {
        return (Every::Unknown, DEFAULT_HOUR, changed);
    };
    let (every, hour) = match &schedule.cron {
        Some(cron) => from_cron(cron),
        None => (from_fields(schedule), schedule.hour),
    };
    let hour = hour.filter(|hour| (0..=23).contains(hour));
    (every, hour.unwrap_or(DEFAULT_HOUR), changed)
}

fn from_fields(schedule: &Schedule) -> Every {
    let day = || {
        let name = schedule.day.as_deref()?;
        (0..).zip(DAYS).find(|(_, d)| *d == name).map(|(n, _)| n)
    };
    match schedule.every.as_deref() {
        Some("hourly") => Every::Hour,
        Some("daily") => Every::Day,
        Some("weekly") => Every::Week(day()),
        Some("monthly") => Every::Month {
            frame: schedule.frame.clone(),
            weekday: schedule.day.is_some(),
        },
        Some("minutely") => Every::Minutes,
        _ => Every::Unknown,
    }
}

/// `seconds minutes hours day-of-month month day-of-week [year]`, in the
/// forms Metabase's schedule picker writes (`metabase.util.cron`). Days of
/// the week count from 1 for Sunday.
fn from_cron(cron: &str) -> (Every, Option<i64>) {
    let fields: Vec<&str> = cron.split_whitespace().collect();
    let unknown = || (Every::Cron(cron.to_owned()), None);
    let [_, minute, hour, day, month, weekday, ..] = fields.as_slice() else {
        return unknown();
    };
    let number = |field: &str| field.parse::<i64>().ok();
    let any = |field: &str| field == "*" || field == "?";
    let at = number(hour);
    if number(minute).is_none() {
        return (Every::Minutes, at);
    }
    if *month != "*" {
        return unknown();
    }
    let every = match (at, any(day), any(weekday)) {
        (None, true, true) if *hour == "*" || *hour == "0/1" => Every::Hour,
        (Some(_), true, true) => Every::Day,
        (Some(_), true, false) => match weekday.split_once('#') {
            Some((_, "1")) => month_of("first", true),
            Some(_) => return unknown(),
            None if weekday.ends_with('L') => month_of("last", true),
            None => match number(weekday).filter(|n| (1..=7).contains(n)) {
                Some(n) => Every::Week(Some(n - 1)),
                None => return unknown(),
            },
        },
        (Some(_), false, true) => match *day {
            "1" => month_of("first", false),
            "15" => month_of("mid", false),
            "L" => month_of("last", false),
            _ => return unknown(),
        },
        _ => return unknown(),
    };
    (every, at)
}

fn month_of(frame: &str, weekday: bool) -> Every {
    Every::Month {
        frame: Some(frame.to_owned()),
        weekday,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cron(text: &str) -> Vec<Schedule> {
        vec![Schedule {
            cron: Some(text.to_owned()),
            ..Schedule::default()
        }]
    }

    fn fields(every: &str, hour: Option<i64>, day: Option<&str>, frame: Option<&str>) -> Schedule {
        Schedule {
            cron: None,
            every: Some(every.to_owned()),
            hour,
            day: day.map(str::to_owned),
            frame: frame.map(str::to_owned),
        }
    }

    #[test]
    fn hourly_and_daily_alerts_carry_over_in_both_shapes() {
        let hourly = alert(&cron("0 0 * * * ? *"));
        assert_eq!((hourly.frequency, hourly.hour), (Frequency::Hourly, None));
        assert!(hourly.changed.is_empty());
        assert_eq!(alert(&[fields("hourly", None, None, None)]), hourly);
        let daily = alert(&cron("0 0 9 * * ? *"));
        assert_eq!((daily.frequency, daily.hour), (Frequency::Daily, Some(9)));
        assert!(daily.changed.is_empty());
        assert_eq!(alert(&[fields("daily", Some(9), None, None)]), daily);
    }

    #[test]
    fn other_alert_schedules_become_daily_and_say_what_they_were() {
        let cases = [
            ("0 0 8 ? * 2 *", 8, Changed::Weekly),
            ("0 0 7 1 * ? *", 7, Changed::Monthly),
            ("0 0 7 ? * 2#1 *", 7, Changed::Monthly),
            ("0 0/10 * * * ? *", 8, Changed::Minutely),
            (
                "0 0 0/3 * * ? *",
                8,
                Changed::Cron("0 0 0/3 * * ? *".to_owned()),
            ),
            (
                "0 0 6 3 * ? *",
                8,
                Changed::Cron("0 0 6 3 * ? *".to_owned()),
            ),
        ];
        for (text, hour, was) in cases {
            let time = alert(&cron(text));
            assert_eq!(
                (time.frequency, time.hour, time.changed),
                (Frequency::Daily, Some(hour), vec![was]),
                "{text}"
            );
        }
        assert_eq!(alert(&[]).changed, [Changed::Unknown]);
        let two = [cron("0 0 9 * * ? *"), cron("0 0 18 * * ? *")].concat();
        let time = alert(&two);
        assert_eq!((time.hour, time.changed), (Some(9), vec![Changed::Several]));
    }

    #[test]
    fn report_rhythms_keep_their_day() {
        let weekly = report(&[fields("weekly", Some(7), Some("thu"), None)]);
        assert_eq!(weekly.cadence, Cadence::Weekly);
        assert_eq!((weekly.weekdays.days(), weekly.hour), (vec![4], 7));
        assert!(weekly.changed.is_empty());
        let daily = report(&[fields("daily", Some(0), None, None)]);
        assert_eq!(daily.cadence, Cadence::Daily);
        assert_eq!(daily.weekdays.count(), 7);
        for (frame, day) in [("first", 1), ("mid", 15), ("last", -1)] {
            let monthly = report(&[fields("monthly", Some(6), None, Some(frame))]);
            assert_eq!(monthly.cadence, Cadence::Monthly);
            assert_eq!(
                (monthly.month_day, monthly.weekdays.count()),
                (Some(day), 0)
            );
            assert!(monthly.changed.is_empty());
        }
    }

    #[test]
    fn a_report_with_no_such_rhythm_says_so() {
        let first_monday = report(&[fields("monthly", Some(6), Some("mon"), Some("first"))]);
        assert_eq!(first_monday.month_day, Some(1));
        assert_eq!(first_monday.changed, [Changed::MonthlyWeekday]);
        let hourly = report(&[fields("hourly", None, None, None)]);
        assert_eq!((hourly.cadence, hourly.hour), (Cadence::Daily, 8));
        assert_eq!(hourly.changed, [Changed::Hourly]);
    }
}
