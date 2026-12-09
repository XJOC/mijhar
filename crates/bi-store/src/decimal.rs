//! Decimal numbers written as text, as the API writes every DECIMAL.

use std::cmp::Ordering;

/// A decimal number written as text (`-12.50`), as every DECIMAL is in the
/// API. Kept as digits, never as a float, so two of them compare without
/// losing any. Leading zeros of the whole part and trailing zeros of the
/// fraction are dropped, so equal numbers are equal values.
#[derive(Debug, Clone, PartialEq, Eq)]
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

    /// The same number with the other sign. Zero stays zero.
    pub fn negated(&self) -> Self {
        let zero = self.whole == "0" && self.fraction.is_empty();
        Self {
            negative: !self.negative && !zero,
            whole: self.whole.clone(),
            fraction: self.fraction.clone(),
        }
    }

    /// The exact sum, however many digits either side has.
    pub fn plus(&self, other: &Self) -> Self {
        let places = self.fraction.len().max(other.fraction.len());
        let (a, b) = (self.scaled(places), other.scaled(places));
        let (negative, digits) = if self.negative == other.negative {
            (self.negative, add_digits(&a, &b))
        } else if a.len() > b.len() || (a.len() == b.len() && a >= b) {
            (self.negative, subtract_digits(&a, &b))
        } else {
            (other.negative, subtract_digits(&b, &a))
        };
        Self::from_digits(negative, &digits, places)
    }

    /// The digits of the number with `places` digits after the point, as one
    /// run without the point.
    fn scaled(&self, places: usize) -> Vec<u8> {
        let mut digits = Vec::with_capacity(self.whole.len() + places);
        digits.extend_from_slice(self.whole.as_bytes());
        digits.extend_from_slice(self.fraction.as_bytes());
        digits.resize(self.whole.len() + places, b'0');
        digits
    }

    fn from_digits(negative: bool, digits: &[u8], places: usize) -> Self {
        let split = digits.len().saturating_sub(places);
        let (whole, fraction) = digits.split_at(split);
        // Digits are ASCII by construction, so the conversion cannot fail.
        let text = |part: &[u8]| String::from_utf8_lossy(part).into_owned();
        let whole = match text(whole).trim_start_matches('0') {
            "" => "0".to_owned(),
            trimmed => trimmed.to_owned(),
        };
        let fraction = text(fraction).trim_end_matches('0').to_owned();
        let zero = whole == "0" && fraction.is_empty();
        Self {
            negative: negative && !zero,
            whole,
            fraction,
        }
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

/// Adds two runs of ASCII digits, most significant first.
fn add_digits(a: &[u8], b: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(a.len().max(b.len()) + 1);
    let mut carry = 0;
    let (mut a, mut b) = (a.iter().rev(), b.iter().rev());
    loop {
        let (x, y) = (a.next(), b.next());
        if x.is_none() && y.is_none() && carry == 0 {
            break;
        }
        let sum = x.map_or(0, |d| d - b'0') + y.map_or(0, |d| d - b'0') + carry;
        out.push(b'0' + sum % 10);
        carry = sum / 10;
    }
    out.reverse();
    out
}

/// `a - b` for runs of ASCII digits with `a >= b`.
fn subtract_digits(a: &[u8], b: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(a.len());
    let mut borrow = 0;
    let mut b = b.iter().rev();
    for x in a.iter().rev() {
        let taken = b.next().map_or(0, |d| d - b'0') + borrow;
        let x = x - b'0';
        let (digit, next) = if x >= taken {
            (x - taken, 0)
        } else {
            (x + 10 - taken, 1)
        };
        out.push(b'0' + digit);
        borrow = next;
    }
    out.reverse();
    out
}

impl std::fmt::Display for Decimal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        if self.negative {
            f.write_str("-")?;
        }
        f.write_str(&self.whole)?;
        if !self.fraction.is_empty() {
            write!(f, ".{}", self.fraction)?;
        }
        Ok(())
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
    fn sums_are_exact_and_keep_every_digit() {
        let sum = |a: &str, b: &str| dec(a).plus(&dec(b)).to_string();
        assert_eq!(sum("0.1", "0.2"), "0.3");
        assert_eq!(sum("9.99", "0.01"), "10");
        assert_eq!(
            sum("999999999999999999999.9", "0.1"),
            "1000000000000000000000"
        );
        assert_eq!(sum("5", "-7.25"), "-2.25");
        assert_eq!(sum("-5", "7.25"), "2.25");
        assert_eq!(sum("-1.5", "-1.5"), "-3");
        assert_eq!(sum("1.5", "-1.5"), "0");
        assert_eq!(sum("100", "-0.001"), "99.999");
        assert_eq!(sum("0", "0"), "0");
        assert_eq!(dec("-0.50").to_string(), "-0.5");
    }

    #[test]
    fn negating_flips_the_sign_and_leaves_zero_alone() {
        assert_eq!(dec("3.5").negated().to_string(), "-3.5");
        assert_eq!(dec("-3.5").negated().to_string(), "3.5");
        assert_eq!(dec("0").negated().to_string(), "0");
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
