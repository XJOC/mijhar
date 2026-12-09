//! When a report goes out: how often, and on which days.

use serde::{Deserialize, Serialize};

/// `report_schedules.cadence`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type, Serialize, Deserialize)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum Cadence {
    /// Every day, or only on the days chosen.
    Daily,
    /// One day of the week.
    Weekly,
    /// One day of the month.
    Monthly,
}

/// The days of the week a report goes out on: bit 0 is Sunday, bit 6 is
/// Saturday, as `report_schedules.weekdays` stores them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::Type)]
#[sqlx(transparent)]
pub struct Weekdays(i64);

impl Weekdays {
    pub const NONE: Self = Self(0);

    /// Day numbers 0 (Sunday) to 6 (Saturday), each at most once. Anything
    /// else is `None`.
    pub fn from_days(days: &[i64]) -> Option<Self> {
        let mut mask = 0;
        for day in days {
            if !(0..=6).contains(day) || mask & (1 << day) != 0 {
                return None;
            }
            mask |= 1 << day;
        }
        Some(Self(mask))
    }

    pub fn contains(self, day: i64) -> bool {
        (0..=6).contains(&day) && self.0 & (1 << day) != 0
    }

    pub fn count(self) -> u32 {
        self.0.count_ones()
    }

    /// The day numbers, in order.
    pub fn days(self) -> Vec<i64> {
        (0..=6).filter(|day| self.contains(*day)).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn days_become_bits_and_back() {
        let set = Weekdays::from_days(&[0, 3, 6]).unwrap();
        assert_eq!(set.days(), [0, 3, 6]);
        assert_eq!(set.count(), 3);
        assert!(set.contains(3) && !set.contains(4) && !set.contains(7));
        assert_eq!(Weekdays::from_days(&[]), Some(Weekdays::NONE));
    }

    #[test]
    fn a_day_outside_the_week_or_twice_is_refused() {
        for bad in [&[7][..], &[-1], &[2, 2]] {
            assert_eq!(Weekdays::from_days(bad), None, "{bad:?}");
        }
    }
}
