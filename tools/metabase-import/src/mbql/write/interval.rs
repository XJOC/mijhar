//! `time-interval`: the periods around now, as two dates the column is
//! compared with directly, so an index on the column can be used.

use crate::mbql::ast::{Amount, Unit};
use crate::mbql::refusal::Refusal;

/// Past this many periods the number is more likely a typo than a question.
const MAX_PERIODS: i64 = 100_000;

/// `[from, to)` for the periods `amount` names, as SQL dates.
pub(super) fn bounds(
    amount: Amount,
    unit: Unit,
    include_current: bool,
) -> Result<(String, String), Refusal> {
    let (first, after) = match amount {
        Amount::Current => (0, 1),
        Amount::Periods(0) => return Err(Refusal::Cannot("time-interval of zero periods")),
        Amount::Periods(n) if n.abs() > MAX_PERIODS => {
            return Err(Refusal::Cannot("time-interval of too many periods"));
        }
        // The last n periods end where the current one starts, and the next
        // n begin where it ends; including the current one moves one edge.
        Amount::Periods(n) if n < 0 => (n, i64::from(include_current)),
        Amount::Periods(n) => (i64::from(!include_current), n + 1),
    };
    Ok((start(unit, first), start(unit, after)))
}

/// `[from, to)` of `relative-time-interval`, as Metabase's own desugaring
/// builds it: the periods before the current one (or after it, not counting
/// it), both edges then moved by the offset. Zero periods is refused for
/// the same reason `time-interval` refuses it.
pub(super) fn relative_bounds(
    periods: i64,
    unit: Unit,
    offset: i64,
    offset_unit: Unit,
) -> Result<(String, String), Refusal> {
    if offset.abs() > MAX_PERIODS {
        return Err(Refusal::Cannot("relative-time-interval offset too large"));
    }
    let (from, to) = bounds(Amount::Periods(periods), unit, false)?;
    let moved = |edge: String| match offset {
        0 => edge,
        n if n > 0 => format!("{edge} + INTERVAL {n} {}", unit_name(offset_unit)),
        n => format!("{edge} - INTERVAL {} {}", -n, unit_name(offset_unit)),
    };
    Ok((moved(from), moved(to)))
}

fn unit_name(unit: Unit) -> &'static str {
    match unit {
        Unit::Day => "DAY",
        Unit::Month => "MONTH",
        Unit::Quarter => "QUARTER",
        Unit::Year => "YEAR",
    }
}

/// The first day of the current period of `unit`, moved by `shift` periods.
fn start(unit: Unit, shift: i64) -> String {
    let base = match unit {
        Unit::Day => "CURDATE()",
        Unit::Month => "CAST(DATE_FORMAT(CURDATE(), '%Y-%m-01') AS DATE)",
        Unit::Year => "MAKEDATE(YEAR(CURDATE()), 1)",
        Unit::Quarter => {
            // The quarter's own number is part of the interval, since MySQL
            // has no first-day-of-quarter function.
            let count = match shift - 1 {
                0 => "QUARTER(CURDATE())".to_owned(),
                n if n > 0 => format!("QUARTER(CURDATE()) + {n}"),
                n => format!("QUARTER(CURDATE()) - {}", -n),
            };
            return format!("MAKEDATE(YEAR(CURDATE()), 1) + INTERVAL ({count}) QUARTER");
        }
    };
    let name = unit_name(unit);
    match shift {
        0 => base.to_owned(),
        n if n > 0 => format!("{base} + INTERVAL {n} {name}"),
        n => format!("{base} - INTERVAL {} {name}", -n),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pair(amount: Amount, unit: Unit, include: bool) -> (String, String) {
        bounds(amount, unit, include).unwrap()
    }

    #[test]
    fn the_last_days_end_before_today_unless_today_is_included() {
        let (from, to) = pair(Amount::Periods(-30), Unit::Day, false);
        assert_eq!(
            (from.as_str(), to.as_str()),
            ("CURDATE() - INTERVAL 30 DAY", "CURDATE()")
        );
        let (_, to) = pair(Amount::Periods(-30), Unit::Day, true);
        assert_eq!(to, "CURDATE() + INTERVAL 1 DAY");
    }

    #[test]
    fn the_next_days_start_after_today_unless_today_is_included() {
        let (from, to) = pair(Amount::Periods(3), Unit::Day, false);
        assert_eq!(
            (from.as_str(), to.as_str()),
            ("CURDATE() + INTERVAL 1 DAY", "CURDATE() + INTERVAL 4 DAY")
        );
        let (from, _) = pair(Amount::Periods(3), Unit::Day, true);
        assert_eq!(from, "CURDATE()");
    }

    #[test]
    fn the_current_period_ignores_include_current() {
        for include in [false, true] {
            let (from, to) = pair(Amount::Current, Unit::Month, include);
            let first = "CAST(DATE_FORMAT(CURDATE(), '%Y-%m-01') AS DATE)";
            assert_eq!(from, first);
            assert_eq!(to, format!("{first} + INTERVAL 1 MONTH"));
        }
    }

    #[test]
    fn quarters_and_years_shift_from_their_first_day() {
        let (from, to) = pair(Amount::Current, Unit::Quarter, false);
        let year = "MAKEDATE(YEAR(CURDATE()), 1)";
        assert_eq!(
            from,
            format!("{year} + INTERVAL (QUARTER(CURDATE()) - 1) QUARTER")
        );
        assert_eq!(
            to,
            format!("{year} + INTERVAL (QUARTER(CURDATE())) QUARTER")
        );
        let (from, to) = pair(Amount::Periods(-2), Unit::Quarter, false);
        assert_eq!(
            from,
            format!("{year} + INTERVAL (QUARTER(CURDATE()) - 3) QUARTER")
        );
        assert_eq!(
            to,
            format!("{year} + INTERVAL (QUARTER(CURDATE()) - 1) QUARTER")
        );
        let (from, to) = pair(Amount::Periods(1), Unit::Quarter, false);
        assert_eq!(
            from,
            format!("{year} + INTERVAL (QUARTER(CURDATE())) QUARTER")
        );
        assert_eq!(
            to,
            format!("{year} + INTERVAL (QUARTER(CURDATE()) + 1) QUARTER")
        );
        let (from, to) = pair(Amount::Periods(-1), Unit::Year, false);
        assert_eq!(
            (from, to),
            (format!("{year} - INTERVAL 1 YEAR"), year.to_owned())
        );
    }

    #[test]
    fn a_relative_interval_moves_both_edges_by_the_offset() {
        // Metabase: the last 7 days, moved back a month.
        let (from, to) = relative_bounds(-7, Unit::Day, -1, Unit::Month).unwrap();
        assert_eq!(from, "CURDATE() - INTERVAL 7 DAY - INTERVAL 1 MONTH");
        assert_eq!(to, "CURDATE() - INTERVAL 1 MONTH");
        // The next 3 days start after today, moved forward 2 years.
        let (from, to) = relative_bounds(3, Unit::Day, 2, Unit::Year).unwrap();
        assert_eq!(from, "CURDATE() + INTERVAL 1 DAY + INTERVAL 2 YEAR");
        assert_eq!(to, "CURDATE() + INTERVAL 4 DAY + INTERVAL 2 YEAR");
        // No offset adds nothing.
        let (from, to) = relative_bounds(-1, Unit::Day, 0, Unit::Day).unwrap();
        assert_eq!(
            (from.as_str(), to.as_str()),
            ("CURDATE() - INTERVAL 1 DAY", "CURDATE()")
        );
        assert!(relative_bounds(0, Unit::Day, 0, Unit::Day).is_err());
        assert!(relative_bounds(-1, Unit::Day, 100_001, Unit::Day).is_err());
    }

    #[test]
    fn zero_and_huge_counts_are_refused() {
        assert!(bounds(Amount::Periods(0), Unit::Day, false).is_err());
        assert!(bounds(Amount::Periods(-100_001), Unit::Day, false).is_err());
        assert!(bounds(Amount::Periods(100_000), Unit::Day, false).is_ok());
    }
}
