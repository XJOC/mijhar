//! Turns each SQLite value into a `Cell` that borrows the row.
//!
//! SQLite types the value, not the column: whatever the column says, a row may
//! hold an integer, a real, a text, a blob or NULL. So the cell follows how
//! the value is stored, and the column's declared type only adds meaning to
//! the two things SQLite has no storage class for, which are the boolean
//! (`BOOLEAN`, stored 0 or 1) and the date (`DATE`, `DATETIME` and
//! `TIMESTAMP`, stored as text). A value that does not look like what its
//! column declares is written as stored. `sqlx` names a declared type with
//! its own list, so `tinyint(1)`, the boolean Laravel writes, is an integer
//! here, and a type with a size such as `datetime(3)` is not read as a date.

use std::borrow::Cow;

use sqlx::sqlite::{SqliteTypeInfo, SqliteValueRef};
use sqlx::{Decode, Sqlite, TypeInfo, ValueRef};

use crate::EngineError;
use crate::executor::Format;
use crate::limits::Cell;
use crate::template::is_valid_date;

/// What a column declares, as far as it changes how a value is written.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Declared {
    Other,
    Bool,
    Date,
    DateTime,
}

/// Read once per query, from the statement's columns.
pub(crate) fn declared(info: &SqliteTypeInfo) -> Declared {
    match info.name() {
        "BOOLEAN" => Declared::Bool,
        "DATE" => Declared::Date,
        "DATETIME" => Declared::DateTime,
        _ => Declared::Other,
    }
}

/// Decodes `value` and hands the cell to `write`. A value that cannot be
/// decoded fails the query rather than writing a wrong cell. `format` only
/// changes how a date with a time is spelled.
pub(crate) fn with_cell<R>(
    value: SqliteValueRef<'_>,
    declared: Declared,
    format: Format,
    limit: usize,
    write: impl FnOnce(Cell<'_>) -> R,
) -> Result<R, EngineError> {
    if value.is_null() {
        return Ok(write(Cell::Null));
    }
    let storage = value.type_info().name().to_owned();
    let mut buf = String::new();
    let text: Cow<'_, str>;
    let cell = match storage.as_str() {
        "INTEGER" => {
            let number: i64 = decode(value)?;
            match (declared, number) {
                (Declared::Bool, 0 | 1) => Cell::Bool(number == 1),
                _ => Cell::Int(number),
            }
        }
        "REAL" => Cell::Float(decode(value)?),
        "TEXT" => {
            let bytes: &[u8] = decode(value)?;
            // Invalid UTF-8 is the one case that copies: the bad bytes
            // become U+FFFD, as MySQL's binary strings are read. Not past
            // what the output could hold, since a longer value cuts the row
            // where it stands, and the copy would be as large as the value.
            text = match std::str::from_utf8(bytes) {
                Ok(valid) => Cow::Borrowed(valid),
                Err(_) => String::from_utf8_lossy(bytes.get(..limit).unwrap_or(bytes)),
            };
            dated(&text, declared, format, &mut buf)
        }
        "BLOB" => {
            hex(decode(value)?, limit, &mut buf);
            Cell::Text(&buf)
        }
        _ => return Err(EngineError::ColumnUnreadable),
    };
    Ok(write(cell))
}

/// `Decode` is called directly: the check `sqlx` makes on a column's type
/// would refuse a text read as bytes, which is how both are borrowed here.
fn decode<'r, T: Decode<'r, Sqlite>>(value: SqliteValueRef<'r>) -> Result<T, EngineError> {
    T::decode(value).map_err(|_| {
        tracing::warn!(
            target_type = std::any::type_name::<T>(),
            "column value could not be decoded"
        );
        EngineError::ColumnUnreadable
    })
}

/// A text from a column declared to hold a date or a time, written as one
/// when it is spelled as SQLite's own functions spell it.
fn dated<'c>(text: &'c str, declared: Declared, format: Format, buf: &'c mut String) -> Cell<'c> {
    match declared {
        Declared::Date if is_valid_date(text) => Cell::Date(text),
        Declared::DateTime => match datetime(text, format, buf) {
            Some(spelled) => Cell::DateTime(spelled),
            None => Cell::Text(text),
        },
        _ => Cell::Text(text),
    }
}

/// `YYYY-MM-DD`, a space or a `T`, `HH:MM`, then optionally `:SS` and a
/// fraction of one to nine digits. JSON gets the `T` a browser reads as a
/// local time, CSV the space Excel reads as a date; a text already spelled
/// so is not copied. Anything else, such as a zone suffix, is not a time here.
fn datetime<'c>(text: &'c str, format: Format, buf: &'c mut String) -> Option<&'c str> {
    let (date, rest) = (text.get(..10)?, text.get(11..)?);
    let separator = text.as_bytes().get(10).copied()?;
    if !is_valid_date(date) || !matches!(separator, b' ' | b'T') || !is_time(rest) {
        return None;
    }
    let wanted = match format {
        Format::Json => b'T',
        Format::Csv => b' ',
    };
    if separator == wanted {
        return Some(text);
    }
    buf.push_str(date);
    buf.push(char::from(wanted));
    buf.push_str(rest);
    Some(buf)
}

/// `HH:MM[:SS[.f]]` with a real hour, minute and second.
fn is_time(text: &str) -> bool {
    let two = |part: Option<&str>, most: u32| {
        part.is_some_and(|part| {
            part.len() == 2
                && part.bytes().all(|b| b.is_ascii_digit())
                && part.parse::<u32>().is_ok_and(|n| n <= most)
        })
    };
    let mut parts = text.splitn(3, ':');
    let (hour, minute, seconds) = (parts.next(), parts.next(), parts.next());
    if !(two(hour, 23) && two(minute, 59)) {
        return false;
    }
    let Some(seconds) = seconds else {
        return true;
    };
    let (whole, fraction) = match seconds.split_once('.') {
        Some((whole, fraction)) => (whole, Some(fraction)),
        None => (seconds, None),
    };
    two(Some(whole), 59)
        && fraction.is_none_or(|digits| {
            (1..=9).contains(&digits.len()) && digits.bytes().all(|b| b.is_ascii_digit())
        })
}

/// A blob as `\x` and its bytes in hex, as PostgreSQL writes `bytea`. A blob
/// is a gigabyte at most in SQLite, and its hex twice that, so only as many
/// bytes are written as can fit in `limit` characters of output: with more,
/// the cell cuts the row where it stands, so the rest would only be memory.
fn hex(bytes: &[u8], limit: usize, buf: &mut String) {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let bytes = bytes.get(..limit / 2 + 1).unwrap_or(bytes);
    buf.reserve(2 + bytes.len() * 2);
    buf.push_str("\\x");
    for byte in bytes {
        buf.push(char::from(DIGITS[usize::from(byte >> 4)]));
        buf.push(char::from(DIGITS[usize::from(byte & 15)]));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spelled(text: &str, format: Format) -> Option<String> {
        let mut buf = String::new();
        datetime(text, format, &mut buf).map(str::to_owned)
    }

    #[test]
    fn a_time_with_a_space_or_a_t_is_spelled_for_the_format() {
        for text in ["2024-05-06 07:08:09", "2024-05-06T07:08:09"] {
            assert_eq!(
                spelled(text, Format::Json).as_deref(),
                Some("2024-05-06T07:08:09")
            );
            assert_eq!(
                spelled(text, Format::Csv).as_deref(),
                Some("2024-05-06 07:08:09")
            );
        }
        assert_eq!(
            spelled("2024-05-06 07:08", Format::Json).as_deref(),
            Some("2024-05-06T07:08")
        );
        assert_eq!(
            spelled("2024-05-06 07:08:09.123456789", Format::Csv).as_deref(),
            Some("2024-05-06 07:08:09.123456789")
        );
    }

    #[test]
    fn text_that_is_not_a_time_stays_text() {
        for text in [
            "",
            "2024-05-06",
            "2024-05-06 ",
            "2024-05-06 7:08:09",
            "2024-05-06 24:00:00",
            "2024-05-06 07:60:00",
            "2024-05-06 07:08:60",
            "2024-05-06 07:08:09.",
            "2024-05-06 07:08:09.1234567890",
            "2024-05-06 07:08:09Z",
            "2024-05-06 07:08:09+03:00",
            "2024-05-06 07:08:09 PM",
            "2024-02-30 07:08:09",
            "2024-05-06_07:08:09",
            "06/05/2024 07:08:09",
            "now",
            "٢٠٢٤-٠٥-٠٦ ٠٧:٠٨:٠٩",
        ] {
            assert_eq!(spelled(text, Format::Json), None, "{text:?}");
        }
    }

    #[test]
    fn a_blob_is_hex_after_a_backslash_x() {
        let mut buf = String::new();
        hex(&[0x00, 0xde, 0xad, 0xbe, 0xef, 0x0a], 1 << 20, &mut buf);
        assert_eq!(buf, "\\x00deadbeef0a");
        let mut empty = String::new();
        hex(&[], 1 << 20, &mut empty);
        assert_eq!(empty, "\\x");
    }

    #[test]
    fn a_blob_longer_than_the_output_is_written_only_as_far_as_it_could_fit() {
        // The hex of the first bytes is already past the limit, so the row is
        // cut whatever follows, and the rest of the blob is not copied.
        let blob = vec![0xab; 10_000_000];
        let mut buf = String::new();
        hex(&blob, 1000, &mut buf);
        assert!(buf.len() > 1000, "{}", buf.len());
        assert!(buf.len() <= 1000 + 4, "{}", buf.len());
        assert!(buf.starts_with("\\xabab"));
        // A blob that fits is whole, to the byte.
        let mut whole = String::new();
        hex(&[1, 2, 3], 1000, &mut whole);
        assert_eq!(whole, "\\x010203");
    }
}
