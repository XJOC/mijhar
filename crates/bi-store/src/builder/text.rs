//! What a piece of text may hold, so the browser writes every saved
//! definition into SQL without escaping that differs between MySQL modes.

use super::validate::Rule;

const NAME_CHARS: std::ops::RangeInclusive<usize> = 1..=64;
const VALUE_CHARS: std::ops::RangeInclusive<usize> = 1..=500;
const EXPR_CHARS: std::ops::RangeInclusive<usize> = 1..=2000;

/// Text that would open or close a template block.
const TEMPLATE_MARKS: [&str; 4] = ["{{", "}}", "[[", "]]"];

fn has_template_mark(text: &str) -> bool {
    TEMPLATE_MARKS.iter().any(|mark| text.contains(mark))
}

/// A table, column, result, computed or filter name.
pub(super) fn name(text: &str) -> Result<(), Rule> {
    if !NAME_CHARS.contains(&text.chars().count()) {
        return Err(Rule::BadLength);
    }
    if text.contains('`') || has_template_mark(text) {
        return Err(Rule::ForbiddenText);
    }
    Ok(())
}

/// A condition value of any operation.
pub(super) fn value(text: &str) -> Result<(), Rule> {
    if !VALUE_CHARS.contains(&text.chars().count()) {
        return Err(Rule::BadLength);
    }
    if text.contains('\\') || has_template_mark(text) {
        return Err(Rule::ForbiddenText);
    }
    Ok(())
}

/// `LIKE` reads `%` and `_` as wildcards and the generator does not escape them.
pub(super) fn like_value(text: &str) -> Result<(), Rule> {
    value(text)?;
    if text.contains(['%', '_']) {
        return Err(Rule::ForbiddenText);
    }
    Ok(())
}

/// An expression is one row of SQL: no second statement, comment or subquery.
pub(super) fn expr(text: &str) -> Result<(), Rule> {
    if !EXPR_CHARS.contains(&text.chars().count()) {
        return Err(Rule::BadLength);
    }
    let banned = has_template_mark(text)
        || text.contains(';')
        || text.contains("--")
        || text.contains("/*")
        || has_select_word(text);
    if banned {
        Err(Rule::ForbiddenText)
    } else {
        Ok(())
    }
}

/// The word `select` in any case, not inside a longer word (`select_flag`,
/// `preselect`). Only ASCII letters, digits and `_` make a word, as in `\b`.
fn has_select_word(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    let bytes = lower.as_bytes();
    let word = |byte: u8| byte.is_ascii_alphanumeric() || byte == b'_';
    lower.match_indices("select").any(|(start, found)| {
        let before = start.checked_sub(1).and_then(|i| bytes.get(i));
        let after = bytes.get(start + found.len());
        !before.is_some_and(|&b| word(b)) && !after.is_some_and(|&b| word(b))
    })
}

/// `-?[0-9]+(\.[0-9]+)?`, as filter values of a number filter are.
pub(super) fn is_number(text: &str) -> bool {
    let digits = text.strip_prefix('-').unwrap_or(text);
    let (whole, fraction) = digits.split_once('.').unwrap_or((digits, "1"));
    let all_digits = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    all_digits(whole) && all_digits(fraction)
}

/// `YYYY-MM-DD` naming a day that exists.
pub(super) fn is_date(text: &str) -> bool {
    let bytes = text.as_bytes();
    let shape = bytes.len() == 10
        && bytes[4] == b'-'
        && bytes[7] == b'-'
        && bytes
            .iter()
            .enumerate()
            .all(|(i, b)| i == 4 || i == 7 || b.is_ascii_digit());
    if !shape {
        return false;
    }
    let part = |range: std::ops::Range<usize>| text[range].parse::<u32>().unwrap_or(0);
    let (year, month, day) = (part(0..4), part(5..7), part(8..10));
    (1..=9999).contains(&year) && (1..=days_in(year, month)).contains(&day)
}

fn days_in(year: u32, month: u32) -> u32 {
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => 0,
    }
}
