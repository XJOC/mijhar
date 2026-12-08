//! Decimal numbers written as text, as the API writes every DECIMAL.

use std::cmp::Ordering;

/// A decimal number written as text (`-12.50`), as every DECIMAL is in the
/// API. Kept as digits, never as a float, so two of them compare without
/// losing any. Leading zeros of the whole part and trailing zeros of the
/// fraction are dropped, so equal numbers are equal values.
#[derive(Debug, PartialEq, Eq)]
pub struct Decimal {
    negative: bool,
    whole: String,
    fraction: String,
}

impl Decimal {
    /// An optional minus sign, digits, and optionally a point with digits
    /// after it. Anything else (spaces, a sign of plus, an exponent, a
    /// point with nothing on one side, non-ASCII digits) is `None`.
    pub fn parse(text: &str) -> Option<Self> {
        let (negative, unsigned) = match text.strip_prefix('-') {
            Some(rest) => (true, rest),
            None => (false, text),
        };
        let (whole, fraction) = match unsigned.split_once('.') {
            Some((_, "")) => return None,
            Some(parts) => parts,
            None => (unsigned, ""),
        };
        let digits = |part: &str| part.bytes().all(|byte| byte.is_ascii_digit());
        if whole.is_empty() || !digits(whole) || !digits(fraction) {
            return None;
        }
        let whole = match whole.trim_start_matches('0') {
            "" => "0",
            trimmed => trimmed,
        };
        let fraction = fraction.trim_end_matches('0');
        // Zero has no sign, so `-0` equals `0`.
        let zero = whole == "0" && fraction.is_empty();
        Some(Self {
            negative: negative && !zero,
            whole: whole.to_owned(),
            fraction: fraction.to_owned(),
        })
    }

    pub fn is_positive(&self) -> bool {
        !self.negative && !(self.whole == "0" && self.fraction.is_empty())
    }

    // A longer whole part is the larger number; the fractions then compare as
    // text, which is their numeric order once trailing zeros are gone.
    fn magnitude_cmp(&self, other: &Self) -> Ordering {
        self.whole
            .len()
            .cmp(&other.whole.len())
            .then_with(|| self.whole.cmp(&other.whole))
            .then_with(|| self.fraction.cmp(&other.fraction))
    }
}

impl Ord for Decimal {
    fn cmp(&self, other: &Self) -> Ordering {
        match (self.negative, other.negative) {
            (false, true) => Ordering::Greater,
            (true, false) => Ordering::Less,
            (false, false) => self.magnitude_cmp(other),
            (true, true) => other.magnitude_cmp(self),
        }
    }
}

impl PartialOrd for Decimal {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dec(text: &str) -> Decimal {
        Decimal::parse(text).unwrap()
    }

    #[test]
    fn decimals_parse_only_plain_numbers() {
        for good in [
            "0",
            "7",
            "-7",
            "0.5",
            "-0.5",
            "12.340",
            "0007",
            "10000000000000000000000.000000000001",
        ] {
            assert!(Decimal::parse(good).is_some(), "{good}");
        }
        for bad in [
            "", "-", ".", "5.", ".5", "+5", "1e3", " 5", "5 ", "5,5", "--5", "1.2.3", "a", "٥",
        ] {
            assert!(Decimal::parse(bad).is_none(), "{bad:?}");
        }
    }

    #[test]
    fn decimals_compare_by_value_not_by_text() {
        assert!(dec("9") < dec("10"));
        assert!(dec("9.75") < dec("10"));
        assert!(dec("0.25") < dec("0.3"));
        assert!(dec("0.5") < dec("0.55"));
        assert!(dec("-10") < dec("-9"));
        assert!(dec("-0.5") < dec("0"));
        assert!(dec("-1") < dec("1"));
        assert_eq!(dec("60"), dec("60.0"));
        assert_eq!(dec("007.50"), dec("7.5"));
        assert_eq!(dec("-0"), dec("0"));
        assert!(dec("10000000000000000000000.000000000001") > dec("10000000000000000000000"));
    }

    #[test]
    fn only_a_number_above_zero_is_positive() {
        assert!(dec("0.001").is_positive());
        assert!(!dec("0").is_positive());
        assert!(!dec("0.000").is_positive());
        assert!(!dec("-0").is_positive());
        assert!(!dec("-5").is_positive());
    }
}
