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

/// The first day of the current period of `unit`, moved by `shift` periods.
fn start(unit: Unit, shift: i64) -> String {
    let (base, name) = match unit {
        Unit::Day => ("CURDATE()", "DAY"),
        Unit::Month => ("CAST(DATE_FORMAT(CURDATE(), '%Y-%m-01') AS DATE)", "MONTH"),
        Unit::Year => ("MAKEDATE(YEAR(CURDATE()), 1)", "YEAR"),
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
    fn zero_and_huge_counts_are_refused() {
        assert!(bounds(Amount::Periods(0), Unit::Day, false).is_err());
        assert!(bounds(Amount::Periods(-100_001), Unit::Day, false).is_err());
        assert!(bounds(Amount::Periods(100_000), Unit::Day, false).is_ok());
    }
}
