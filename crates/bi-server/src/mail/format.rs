//! Small text helpers for a message: escaping for HTML, digit grouping, the
//! Arabic date and time, and percent-encoding for a link.

use bi_store::repos::settings;
use sqlx::SqlitePool;
use sqlx::types::chrono::NaiveDateTime;

use crate::dates::{self, UtcOffset};
use crate::error::AppError;

const MONTHS: [&str; 12] = [
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر",
];

/// Text for the inside of an HTML element or a quoted attribute. Every value
/// that came from a database or a person goes through here.
pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for ch in text.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c if c.is_control() && c != '\n' => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

/// `text` cut to `max` characters, with an ellipsis when it was longer.
pub fn clip(text: &str, max: usize) -> String {
    if text.chars().count() <= max {
        return text.to_owned();
    }
    let mut cut: String = text.chars().take(max.saturating_sub(1)).collect();
    cut.push('…');
    cut
}

/// What follows an amount in a message, with its space. The riyal has its
/// Arabic letters, and every other currency its ISO code, which no reader
/// takes for another country's dollar or pound.
pub async fn amount_unit(pool: &SqlitePool) -> Result<String, AppError> {
    Ok(match settings::currency(pool).await? {
        Some(code) => format!(" {code}"),
        None => " ر.س".to_owned(),
    })
}

/// A decimal number with its whole part grouped by thousands: `1234567.50`
/// is `1,234,567.50`. Text that is not a plain number is left as it is.
pub fn grouped(number: &str) -> String {
    let (sign, rest) = number
        .strip_prefix('-')
        .map_or(("", number), |rest| ("-", rest));
    let (whole, fraction) = rest
        .split_once('.')
        .map_or((rest, None), |(w, f)| (w, Some(f)));
    if whole.is_empty() || !whole.bytes().all(|b| b.is_ascii_digit()) {
        return number.to_owned();
    }
    let mut out = String::from(sign);
    for (at, digit) in whole.chars().enumerate() {
        if at > 0 && (whole.len() - at) % 3 == 0 {
            out.push(',');
        }
        out.push(digit);
    }
    if let Some(fraction) = fraction {
        out.push('.');
        out.push_str(fraction);
    }
    out
}

/// `9 ديسمبر` for the day `time` falls on in the zone.
pub fn day(time: NaiveDateTime, offset: UtcOffset) -> String {
    let (_, month, day) = dates::local_date(time, offset);
    let name = usize::try_from(month - 1)
        .ok()
        .and_then(|at| MONTHS.get(at))
        .copied()
        .unwrap_or_default();
    format!("{day} {name}")
}

/// `7:00 م`: the hour of a twelve-hour clock, the minutes, and ص or م.
pub fn clock(time: NaiveDateTime, offset: UtcOffset) -> String {
    let (hour, minute) = dates::local_clock(time, offset);
    hour_minute(hour, minute)
}

/// `clock` for a time given as hour (0 to 23) and minute.
pub fn hour_minute(hour: i64, minute: i64) -> String {
    let twelve = match hour % 12 {
        0 => 12,
        other => other,
    };
    let part = if hour < 12 { "ص" } else { "م" };
    format!("{twelve}:{minute:02} {part}")
}

/// A `YYYY-MM-DD` date as `9 ديسمبر`; text that is not one is left as it is.
pub fn date_label(date: &str) -> String {
    let parts: Vec<&str> = date.split('-').collect();
    let named = match parts.as_slice() {
        [_, month, day] => month
            .parse::<usize>()
            .ok()
            .and_then(|month| month.checked_sub(1))
            .and_then(|at| MONTHS.get(at))
            .zip(day.parse::<u32>().ok()),
        _ => None,
    };
    named.map_or_else(|| date.to_owned(), |(name, day)| format!("{day} {name}"))
}

/// `value` for a query string or a path piece: letters, digits and `-_.~`
/// stay, every other byte becomes `%XX`.
pub fn percent(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> NaiveDateTime {
        NaiveDateTime::parse_from_str(text, "%Y-%m-%d %H:%M:%S").unwrap()
    }

    #[test]
    fn escaping_covers_markup_quotes_and_control_characters() {
        assert_eq!(
            escape(r#"<script>alert("x")</script> & 'y'"#),
            "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;"
        );
        assert_eq!(escape("a\u{0}b\r\nc"), "a b \nc");
        assert_eq!(escape("مبيعات"), "مبيعات");
    }

    #[test]
    fn clipping_counts_characters_not_bytes() {
        assert_eq!(clip("abcdef", 6), "abcdef");
        assert_eq!(clip("abcdefg", 6), "abcde…");
        assert_eq!(clip("مرحبا بالعالم", 5), "مرحب…");
    }

    #[test]
    fn digits_are_grouped_in_the_whole_part_only() {
        for (text, want) in [
            ("0", "0"),
            ("999", "999"),
            ("1000", "1,000"),
            ("1234567.50", "1,234,567.50"),
            ("-1234.5", "-1,234.5"),
            ("12345", "12,345"),
            ("abc", "abc"),
            ("", ""),
            ("1e5", "1e5"),
        ] {
            assert_eq!(grouped(text), want, "{text}");
        }
    }

    #[test]
    fn the_day_and_the_clock_follow_the_offset() {
        let now = at("2026-12-09 16:00:00");
        let off = UtcOffset::parse("+03:00").unwrap();
        assert_eq!(day(now, off), "9 ديسمبر");
        assert_eq!(clock(now, off), "7:00 م");
        assert_eq!(clock(at("2026-12-09 21:05:00"), off), "12:05 ص");
        assert_eq!(clock(at("2026-12-09 09:00:00"), off), "12:00 م");
        assert_eq!(clock(at("2026-12-09 00:30:00"), UtcOffset::UTC), "12:30 ص");
        assert_eq!(day(at("2026-01-31 22:00:00"), off), "1 فبراير");
    }

    #[test]
    fn a_stored_date_reads_as_day_and_month() {
        assert_eq!(date_label("2026-12-09"), "9 ديسمبر");
        assert_eq!(date_label("2027-01-31"), "31 يناير");
        for odd in ["", "x", "2026-13-01", "2026-00-01", "2026-12-xx", "@day:1"] {
            assert_eq!(date_label(odd), odd);
        }
        assert_eq!(hour_minute(8, 0), "8:00 ص");
        assert_eq!(hour_minute(0, 0), "12:00 ص");
        assert_eq!(hour_minute(23, 5), "11:05 م");
    }

    #[test]
    fn a_link_value_keeps_only_safe_bytes() {
        assert_eq!(percent("a b&c=d/é"), "a%20b%26c%3Dd%2F%C3%A9");
        assert_eq!(percent("2026-12-09"), "2026-12-09");
    }
}
