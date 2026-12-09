//! When a scheduled report goes out next, and whether a send that was due is
//! still worth making. Both are pure: the time is an argument.

use bi_store::repos::reports::{Cadence, Weekdays};
use sqlx::types::chrono::NaiveDateTime;

use super::{DAY, HOUR, UtcOffset, civil_from_days, from_seconds, seconds_between};

/// A send that was due more than this long ago is recorded as missed, not
/// sent: a report of last week's numbers arriving a day late misleads.
const LATE_LIMIT_SECONDS: i64 = 6 * HOUR;
/// Most days to look ahead: a monthly report on day 28 is at most 31 away.
const LOOK_AHEAD_DAYS: i64 = 62;

/// The part of a report that says when it goes out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReportTime {
    pub cadence: Cadence,
    pub weekdays: Weekdays,
    /// 1 to 28, or -1 for the last day of the month; read for monthly only.
    pub month_day: Option<i64>,
    pub hour: i64,
}

/// The first `hour:00` after `now`, by the clock of `offset`, on a day the
/// report goes out: a chosen weekday (every day when none is chosen, which
/// the routes never store), or the day of the month. Never `now` itself, so
/// a send that has just run is never due again at once.
pub fn next_run(time: ReportTime, now: NaiveDateTime, offset: UtcOffset) -> NaiveDateTime {
    let local = now.and_utc().timestamp() + offset.seconds;
    let today = local.div_euclid(DAY);
    let due = (today..=today + LOOK_AHEAD_DAYS)
        .map(|day| (day, day * DAY + time.hour * HOUR))
        .find(|(day, at)| *at > local && goes_out(time, *day))
        .map_or(local + DAY, |(_, at)| at);
    from_seconds(due - offset.seconds)
}

fn goes_out(time: ReportTime, day: i64) -> bool {
    match time.cadence {
        Cadence::Daily | Cadence::Weekly => {
            time.weekdays.count() == 0 || time.weekdays.contains(weekday(day))
        }
        Cadence::Monthly => match time.month_day.unwrap_or(1) {
            -1 => civil_from_days(day + 1).2 == 1,
            wanted => civil_from_days(day).2 == wanted,
        },
    }
}

/// 0 for Sunday to 6 for Saturday. Day 0 of the epoch, 1970-01-01, was a
/// Thursday.
fn weekday(days: i64) -> i64 {
    (days + 4).rem_euclid(7)
}

/// Whether the send due at `due_at` is too late to make at `now`.
pub fn is_missed(due_at: NaiveDateTime, now: NaiveDateTime) -> bool {
    seconds_between(due_at, now) > LATE_LIMIT_SECONDS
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

    fn days(list: &[i64]) -> Weekdays {
        Weekdays::from_days(list).unwrap()
    }

    fn daily(list: &[i64], hour: i64) -> ReportTime {
        ReportTime {
            cadence: Cadence::Daily,
            weekdays: days(list),
            month_day: None,
            hour,
        }
    }

    fn weekly(day: i64, hour: i64) -> ReportTime {
        ReportTime {
            cadence: Cadence::Weekly,
            weekdays: days(&[day]),
            month_day: None,
            hour,
        }
    }

    fn monthly(month_day: i64, hour: i64) -> ReportTime {
        ReportTime {
            cadence: Cadence::Monthly,
            weekdays: Weekdays::NONE,
            month_day: Some(month_day),
            hour,
        }
    }

    fn next(time: ReportTime, now: &str, offset: &str) -> String {
        next_run(time, at(now), off(offset))
            .format("%Y-%m-%d %H:%M:%S")
            .to_string()
    }

    #[test]
    fn the_weekdays_count_from_sunday() {
        // 2026-12-09 is a Wednesday, 2026-12-13 a Sunday.
        assert_eq!(weekday(20796), 3);
        assert_eq!(weekday(20800), 0);
        assert_eq!(weekday(0), 4);
        assert_eq!(weekday(-1), 3);
    }

    #[test]
    fn a_daily_report_goes_out_today_if_the_hour_is_ahead_else_tomorrow() {
        let every_day = daily(&[0, 1, 2, 3, 4, 5, 6], 8);
        assert_eq!(
            next(every_day, "2026-12-09 05:00:00", "+00:00"),
            "2026-12-09 08:00:00"
        );
        assert_eq!(
            next(every_day, "2026-12-09 08:00:00", "+00:00"),
            "2026-12-10 08:00:00"
        );
        assert_eq!(
            next(every_day, "2026-12-09 23:59:59", "+00:00"),
            "2026-12-10 08:00:00"
        );
    }

    #[test]
    fn a_daily_report_skips_the_days_not_chosen() {
        // Sunday to Thursday, the Saudi working week.
        let work_week = daily(&[0, 1, 2, 3, 4], 9);
        // Thursday evening 2026-12-10: Friday and Saturday are out.
        assert_eq!(
            next(work_week, "2026-12-10 12:00:00", "+00:00"),
            "2026-12-13 09:00:00"
        );
        assert_eq!(
            next(work_week, "2026-12-11 01:00:00", "+00:00"),
            "2026-12-13 09:00:00"
        );
        assert_eq!(
            next(work_week, "2026-12-13 08:00:00", "+00:00"),
            "2026-12-13 09:00:00"
        );
        // One chosen day is a week away from the day it just ran.
        let saturday = daily(&[6], 0);
        assert_eq!(
            next(saturday, "2026-12-12 00:00:00", "+00:00"),
            "2026-12-19 00:00:00"
        );
    }

    #[test]
    fn a_weekly_report_has_one_day_and_waits_a_week_after_it_ran() {
        let sunday = weekly(0, 8);
        assert_eq!(
            next(sunday, "2026-12-09 10:00:00", "+00:00"),
            "2026-12-13 08:00:00"
        );
        assert_eq!(
            next(sunday, "2026-12-13 07:59:59", "+00:00"),
            "2026-12-13 08:00:00"
        );
        assert_eq!(
            next(sunday, "2026-12-13 08:00:00", "+00:00"),
            "2026-12-20 08:00:00"
        );
        assert_eq!(
            next(weekly(3, 8), "2026-12-09 09:00:00", "+00:00"),
            "2026-12-16 08:00:00"
        );
    }

    #[test]
    fn the_hour_is_the_hour_of_the_offsets_clock() {
        // 8:00 in +03:00 is 05:00 UTC, which is the day before for 01:00.
        assert_eq!(
            next(weekly(0, 8), "2026-12-09 10:00:00", "+03:00"),
            "2026-12-13 05:00:00"
        );
        // 21:30 UTC is already the 10th in +03:00, so 01:00 there is still ahead.
        assert_eq!(
            next(daily(&[], 1), "2026-12-09 21:30:00", "+03:00"),
            "2026-12-09 22:00:00"
        );
        assert_eq!(
            next(daily(&[], 23), "2026-12-09 21:30:00", "-05:30"),
            "2026-12-10 04:30:00"
        );
        // A weekday is the weekday in the zone: Saturday 22:00 UTC is Sunday in +03:00.
        assert_eq!(
            next(weekly(0, 8), "2026-12-12 22:00:00", "+03:00"),
            "2026-12-13 05:00:00"
        );
        assert_eq!(
            next(weekly(0, 8), "2026-12-12 22:00:00", "+00:00"),
            "2026-12-13 08:00:00"
        );
    }

    #[test]
    fn a_monthly_report_goes_out_on_its_day_and_next_month_once_it_has() {
        assert_eq!(
            next(monthly(1, 7), "2026-12-09 00:00:00", "+00:00"),
            "2027-01-01 07:00:00"
        );
        assert_eq!(
            next(monthly(15, 7), "2026-12-09 00:00:00", "+00:00"),
            "2026-12-15 07:00:00"
        );
        assert_eq!(
            next(monthly(15, 7), "2026-12-15 07:00:00", "+00:00"),
            "2027-01-15 07:00:00"
        );
        assert_eq!(
            next(monthly(28, 7), "2026-12-28 06:59:59", "+00:00"),
            "2026-12-28 07:00:00"
        );
        // The year turns over.
        assert_eq!(
            next(monthly(5, 0), "2026-12-31 23:00:00", "+00:00"),
            "2027-01-05 00:00:00"
        );
    }

    #[test]
    fn the_last_day_follows_the_length_of_the_month() {
        let last = monthly(-1, 6);
        assert_eq!(
            next(last, "2026-12-09 00:00:00", "+00:00"),
            "2026-12-31 06:00:00"
        );
        assert_eq!(
            next(last, "2026-12-31 06:00:00", "+00:00"),
            "2027-01-31 06:00:00"
        );
        assert_eq!(
            next(last, "2026-04-30 06:00:00", "+00:00"),
            "2026-05-31 06:00:00"
        );
        // A short month: February has 28 days, or 29 in a leap year.
        assert_eq!(
            next(last, "2027-01-31 06:00:00", "+00:00"),
            "2027-02-28 06:00:00"
        );
        assert_eq!(
            next(last, "2028-01-31 06:00:00", "+00:00"),
            "2028-02-29 06:00:00"
        );
        assert_eq!(
            next(last, "2028-02-29 06:00:00", "+00:00"),
            "2028-03-31 06:00:00"
        );
        // Century years that are not leap years.
        assert_eq!(
            next(last, "2100-01-31 06:00:00", "+00:00"),
            "2100-02-28 06:00:00"
        );
    }

    #[test]
    fn day_28_exists_in_every_month_so_a_short_month_never_skips_it() {
        let mut now = at("2027-01-01 00:00:00");
        for month in 1..=12 {
            let due = next_run(monthly(28, 12), now, UtcOffset::UTC);
            assert_eq!(
                due.format("%Y-%m-%d").to_string(),
                format!("2027-{month:02}-28")
            );
            now = due;
        }
    }

    #[test]
    fn the_last_day_is_the_last_in_the_offsets_zone_too() {
        // 22:00 UTC on 2026-12-30 is already the 31st in +03:00, and 06:00 there is ahead.
        assert_eq!(
            next(monthly(-1, 6), "2026-12-30 22:00:00", "+03:00"),
            "2026-12-31 03:00:00"
        );
        assert_eq!(
            next(monthly(-1, 6), "2026-12-31 03:00:00", "+03:00"),
            "2027-01-31 03:00:00"
        );
        // 22:00 UTC on the 31st is already January in +03:00.
        assert_eq!(
            next(monthly(-1, 6), "2026-12-31 22:00:00", "+03:00"),
            "2027-01-31 03:00:00"
        );
    }

    #[test]
    fn a_send_up_to_six_hours_late_is_made_and_an_older_one_is_missed() {
        let due = at("2026-12-13 05:00:00");
        assert!(!is_missed(due, at("2026-12-13 05:00:00")));
        assert!(!is_missed(due, at("2026-12-13 05:01:00")));
        assert!(!is_missed(due, at("2026-12-13 11:00:00")));
        assert!(is_missed(due, at("2026-12-13 11:00:01")));
        assert!(is_missed(due, at("2026-12-14 05:00:00")));
        // The server's clock stepping back is not lateness.
        assert!(!is_missed(due, at("2026-12-13 04:00:00")));
    }

    #[test]
    fn the_next_time_is_always_after_now() {
        let times = [
            daily(&[1, 2], 0),
            weekly(6, 23),
            monthly(1, 0),
            monthly(-1, 23),
        ];
        let mut now = at("2026-02-27 20:00:00");
        for _ in 0..400 {
            for time in times {
                assert!(next_run(time, now, off("+03:00")) > now, "{time:?} {now}");
            }
            now = crate::dates::plus_seconds(now, 37 * 3600 + 1234);
        }
    }
}
