//! Turns each PostgreSQL value into a `Cell`. `sqlx` asks the server for the
//! binary format of every column, and this file reads it directly: the types
//! the engine promises need no `sqlx` feature beyond the ones already on, and
//! `numeric` keeps every digit instead of going through a number type.
//!
//! Text, JSON and the other values that already are UTF-8 on the wire are
//! borrowed from the row; the rest are written into one `String` per cell.
//! A column whose type this file does not know fails the query with
//! `column_unreadable`, and the log names the type, so the author can cast it
//! to `text` in SQL.

use std::borrow::Cow;
use std::fmt::Write as _;
use std::net::{Ipv4Addr, Ipv6Addr};

use sqlx::postgres::{PgTypeKind, PgValueFormat, PgValueRef};
use sqlx::types::chrono::{NaiveDate, NaiveTime};
use sqlx::{TypeInfo, ValueRef};

use crate::EngineError;
use crate::executor::Format;
use crate::limits::Cell;

/// A type with one value per cell. Arrays hold these.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Scalar {
    Bool,
    Int2,
    Int4,
    Int8,
    /// `oid` is unsigned.
    Oid,
    Float4,
    Float8,
    Numeric,
    Text,
    Bytea,
    Json,
    Jsonb,
    Uuid,
    Date,
    Time,
    TimeTz,
    Timestamp,
    TimestampTz,
    Interval,
    Inet,
    MacAddr,
    Unknown,
}

fn scalar(type_name: &str, kind: &PgTypeKind) -> Scalar {
    match type_name {
        "BOOL" => Scalar::Bool,
        "INT2" => Scalar::Int2,
        "INT4" => Scalar::Int4,
        "INT8" => Scalar::Int8,
        "OID" => Scalar::Oid,
        "FLOAT4" => Scalar::Float4,
        "FLOAT8" => Scalar::Float8,
        "NUMERIC" => Scalar::Numeric,
        // `"char"` is the one-byte internal type; `CHAR` is `char(n)`.
        "TEXT" | "VARCHAR" | "CHAR" | "\"CHAR\"" | "NAME" | "xml" | "citext" => Scalar::Text,
        "BYTEA" => Scalar::Bytea,
        "JSON" => Scalar::Json,
        "JSONB" => Scalar::Jsonb,
        "UUID" => Scalar::Uuid,
        "DATE" => Scalar::Date,
        "TIME" => Scalar::Time,
        "TIMETZ" => Scalar::TimeTz,
        "TIMESTAMP" => Scalar::Timestamp,
        "TIMESTAMPTZ" => Scalar::TimestampTz,
        "INTERVAL" => Scalar::Interval,
        "INET" | "CIDR" => Scalar::Inet,
        "MACADDR" => Scalar::MacAddr,
        // An enum travels as its label.
        _ if matches!(kind, PgTypeKind::Enum(_)) => Scalar::Text,
        _ => Scalar::Unknown,
    }
}

/// Decodes `value` and hands the cell to `write`. A value that cannot be
/// decoded fails the query rather than writing a wrong cell. `format` only
/// changes how timestamps are spelled.
pub(crate) fn with_cell<R>(
    value: PgValueRef<'_>,
    format: Format,
    write: impl FnOnce(Cell<'_>) -> R,
) -> Result<R, EngineError> {
    if value.is_null() {
        return Ok(write(Cell::Null));
    }
    let info = value.type_info().into_owned();
    let bytes = value
        .as_bytes()
        .map_err(|_| EngineError::ColumnUnreadable)?;
    let mut buf = String::new();
    let cell = match (info.kind(), value.format()) {
        (PgTypeKind::Array(element), PgValueFormat::Binary) => {
            let element = scalar(element.name(), element.kind());
            array(bytes, element, format, &mut buf)?;
            Cell::Text(&buf)
        }
        (kind, PgValueFormat::Binary) => cell(scalar(info.name(), kind), bytes, format, &mut buf)
            .inspect_err(|_| {
            tracing::warn!(type_name = info.name(), "column value could not be read");
        })?,
        // Rows of a plain `query` arrive as text; `sqlx` sends none today,
        // but the text is already what a reader wants.
        (_, PgValueFormat::Text) => Cell::Text(text(bytes)?),
    };
    Ok(write(cell))
}

/// One value in the binary format. `buf` holds the text of the values that
/// are not already text.
fn cell<'c>(
    kind: Scalar,
    bytes: &'c [u8],
    format: Format,
    buf: &'c mut String,
) -> Result<Cell<'c>, EngineError> {
    Ok(match kind {
        Scalar::Bool => Cell::Bool(*fixed::<1>(bytes)?.first().ok_or(unreadable())? != 0),
        Scalar::Int2 => Cell::Int(i64::from(i16::from_be_bytes(fixed(bytes)?))),
        Scalar::Int4 => Cell::Int(i64::from(i32::from_be_bytes(fixed(bytes)?))),
        Scalar::Int8 => Cell::Int(i64::from_be_bytes(fixed(bytes)?)),
        Scalar::Oid => Cell::UInt(u64::from(u32::from_be_bytes(fixed(bytes)?))),
        Scalar::Float4 => {
            // The double that prints as the f32 does, so 0.1 stays 0.1 rather
            // than 0.10000000149011612.
            let v = f32::from_be_bytes(fixed(bytes)?);
            write!(buf, "{v}").map_err(|_| unreadable())?;
            Cell::Float(buf.parse().map_err(|_| unreadable())?)
        }
        Scalar::Float8 => Cell::Float(f64::from_be_bytes(fixed(bytes)?)),
        Scalar::Numeric => {
            numeric(bytes, buf)?;
            Cell::Decimal(buf)
        }
        Scalar::Text | Scalar::Json => Cell::Text(text(bytes)?),
        Scalar::Jsonb => match bytes.split_first() {
            // Version 1 is the only one that exists.
            Some((1, json)) => Cell::Text(text(json)?),
            _ => return Err(unreadable()),
        },
        Scalar::Bytea => {
            buf.push_str("\\x");
            for byte in bytes {
                write!(buf, "{byte:02x}").map_err(|_| unreadable())?;
            }
            Cell::Text(buf)
        }
        Scalar::Uuid => {
            let id = fixed::<16>(bytes)?;
            for (i, byte) in id.iter().enumerate() {
                if matches!(i, 4 | 6 | 8 | 10) {
                    buf.push('-');
                }
                write!(buf, "{byte:02x}").map_err(|_| unreadable())?;
            }
            Cell::Text(buf)
        }
        Scalar::Date
        | Scalar::Time
        | Scalar::TimeTz
        | Scalar::Timestamp
        | Scalar::TimestampTz
        | Scalar::Interval => temporal(kind, bytes, format, buf)?,
        Scalar::Inet => {
            inet(bytes, buf)?;
            Cell::Text(buf)
        }
        Scalar::MacAddr => {
            let mac = fixed::<6>(bytes)?;
            for (i, byte) in mac.iter().enumerate() {
                let colon = if i == 0 { "" } else { ":" };
                write!(buf, "{colon}{byte:02x}").map_err(|_| unreadable())?;
            }
            Cell::Text(buf)
        }
        Scalar::Unknown => return Err(unreadable()),
    })
}

/// The date and time types, which all end up as text.
fn temporal<'c>(
    kind: Scalar,
    bytes: &[u8],
    format: Format,
    buf: &'c mut String,
) -> Result<Cell<'c>, EngineError> {
    match kind {
        Scalar::Date => {
            date(i32::from_be_bytes(fixed(bytes)?), buf)?;
        }
        Scalar::Time => {
            time_of_day(i64::from_be_bytes(fixed(bytes)?), buf)?;
        }
        Scalar::TimeTz => {
            let (micros, west) = bytes.split_at_checked(8).ok_or_else(unreadable)?;
            time_of_day(i64::from_be_bytes(fixed(micros)?), buf)?;
            // The stored zone counts seconds west of UTC.
            let east = -i32::from_be_bytes(fixed(west)?);
            let sign = if east < 0 { '-' } else { '+' };
            let east = east.unsigned_abs();
            write!(buf, "{sign}{:02}:{:02}", east / 3600, east % 3600 / 60)
                .map_err(|_| unreadable())?;
        }
        Scalar::Timestamp => {
            timestamp(i64::from_be_bytes(fixed(bytes)?), format, buf)?;
        }
        Scalar::TimestampTz => {
            // The wire value is UTC; the zone is spelled so a browser reads
            // the instant, not a local time.
            timestamp(i64::from_be_bytes(fixed(bytes)?), format, buf)?;
            buf.push_str(match format {
                Format::Json => "Z",
                Format::Csv => "+00",
            });
        }
        Scalar::Interval => {
            interval(bytes, buf)?;
        }
        _ => return Err(unreadable()),
    }
    Ok(Cell::Text(buf))
}

fn unreadable() -> EngineError {
    EngineError::ColumnUnreadable
}

/// The first `N` bytes as an array, and nothing else: a length that is not
/// the type's own means the value is not what the type says.
fn fixed<const N: usize>(bytes: &[u8]) -> Result<[u8; N], EngineError> {
    bytes.try_into().map_err(|_| unreadable())
}

fn text(bytes: &[u8]) -> Result<&str, EngineError> {
    std::str::from_utf8(bytes).map_err(|_| unreadable())
}

/// `numeric`: base 10000 digits, with the weight of the first one. Every
/// digit is kept, so `12345.6700` stays `12345.6700`.
fn numeric(bytes: &[u8], buf: &mut String) -> Result<(), EngineError> {
    let head = bytes.get(..8).ok_or_else(unreadable)?;
    let ndigits = usize::from(u16::from_be_bytes(fixed(&head[0..2])?));
    let weight = i32::from(i16::from_be_bytes(fixed(&head[2..4])?));
    let sign = u16::from_be_bytes(fixed(&head[4..6])?);
    let scale = usize::from(u16::from_be_bytes(fixed(&head[6..8])?));
    if bytes.len() != 8 + 2 * ndigits {
        return Err(unreadable());
    }
    match sign {
        0x0000 => {}
        0x4000 => buf.push('-'),
        0xC000 | 0xD000 | 0xF000 => {
            buf.push_str(match sign {
                0xC000 => "NaN",
                0xD000 => "Infinity",
                _ => "-Infinity",
            });
            return Ok(());
        }
        _ => return Err(unreadable()),
    }
    // The group of four digits at `place`: 0 is the units group, -1 the
    // first after the point. Groups the server left out are zero.
    let group = |place: i32| -> u16 {
        let index = usize::try_from(weight - place).ok();
        index
            .filter(|&i| i < ndigits)
            .and_then(|i| bytes.get(8 + 2 * i..10 + 2 * i))
            .and_then(|pair| <[u8; 2]>::try_from(pair).ok())
            .map_or(0, u16::from_be_bytes)
    };
    if weight < 0 {
        buf.push('0');
    } else {
        for place in (0..=weight).rev() {
            if place == weight {
                write!(buf, "{}", group(place)).map_err(|_| unreadable())?;
            } else {
                write!(buf, "{:04}", group(place)).map_err(|_| unreadable())?;
            }
        }
    }
    if scale > 0 {
        buf.push('.');
        let mut written = 0;
        let mut place = -1;
        while written < scale {
            let digits = format!("{:04}", group(place));
            let take = (scale - written).min(4);
            buf.push_str(digits.get(..take).ok_or_else(unreadable)?);
            written += take;
            place -= 1;
        }
    }
    Ok(())
}

/// Days from 0001-01-01 (day 1) to 2000-01-01, which PostgreSQL counts from.
const DAYS_TO_2000: i32 = 730_120;

const MICROS_PER_DAY: i64 = 86_400_000_000;

/// Days since 2000-01-01.
fn date(days: i32, buf: &mut String) -> Result<(), EngineError> {
    match days {
        i32::MAX => buf.push_str("infinity"),
        i32::MIN => buf.push_str("-infinity"),
        _ => {
            let day = days
                .checked_add(DAYS_TO_2000)
                .and_then(NaiveDate::from_num_days_from_ce_opt)
                .ok_or_else(unreadable)?;
            write!(buf, "{day}").map_err(|_| unreadable())?;
        }
    }
    Ok(())
}

/// Microseconds since 2000-01-01 00:00. JSON gets ISO 8601 with a `T`, which
/// a browser reads; CSV gets PostgreSQL's own spelling with a space.
fn timestamp(micros: i64, format: Format, buf: &mut String) -> Result<(), EngineError> {
    match micros {
        i64::MAX => buf.push_str("infinity"),
        i64::MIN => buf.push_str("-infinity"),
        _ => {
            let days =
                i32::try_from(micros.div_euclid(MICROS_PER_DAY)).map_err(|_| unreadable())?;
            let of_day = micros.rem_euclid(MICROS_PER_DAY);
            let seconds = u32::try_from(of_day / 1_000_000).map_err(|_| unreadable())?;
            let nanos = u32::try_from(of_day % 1_000_000 * 1000).map_err(|_| unreadable())?;
            let day = days
                .checked_add(DAYS_TO_2000)
                .and_then(NaiveDate::from_num_days_from_ce_opt)
                .ok_or_else(unreadable)?;
            let time = NaiveTime::from_num_seconds_from_midnight_opt(seconds, nanos)
                .ok_or_else(unreadable)?;
            let separator = match format {
                Format::Json => 'T',
                Format::Csv => ' ',
            };
            write!(buf, "{day}{separator}{time}").map_err(|_| unreadable())?;
        }
    }
    Ok(())
}

/// Microseconds since midnight, with the fraction only when it is not zero.
fn time_of_day(micros: i64, buf: &mut String) -> Result<(), EngineError> {
    if !(0..=86_400_000_000).contains(&micros) {
        return Err(unreadable());
    }
    let (h, m, s, fraction) = (
        micros / 3_600_000_000,
        micros / 60_000_000 % 60,
        micros / 1_000_000 % 60,
        micros % 1_000_000,
    );
    write!(buf, "{h:02}:{m:02}:{s:02}").map_err(|_| unreadable())?;
    if fraction != 0 {
        write!(buf, ".{fraction:06}").map_err(|_| unreadable())?;
    }
    Ok(())
}

/// PostgreSQL's default `postgres` interval style: `1 year 2 mons 3 days
/// 04:05:06.5`. Each part is written only when it is not zero.
fn interval(bytes: &[u8], buf: &mut String) -> Result<(), EngineError> {
    let (micros, rest) = bytes.split_at_checked(8).ok_or_else(unreadable)?;
    let (days, months) = rest.split_at_checked(4).ok_or_else(unreadable)?;
    let micros = i64::from_be_bytes(fixed(micros)?);
    let days = i32::from_be_bytes(fixed(days)?);
    let months = i32::from_be_bytes(fixed(months)?);
    let part = |value: i64, unit: &str, buf: &mut String| -> Result<(), EngineError> {
        if value == 0 {
            return Ok(());
        }
        let space = if buf.is_empty() { "" } else { " " };
        let plural = if value == 1 { "" } else { "s" };
        write!(buf, "{space}{value} {unit}{plural}").map_err(|_| unreadable())
    };
    part(i64::from(months / 12), "year", buf)?;
    part(i64::from(months % 12), "mon", buf)?;
    part(i64::from(days), "day", buf)?;
    if micros != 0 || buf.is_empty() {
        if !buf.is_empty() {
            buf.push(' ');
        }
        if micros < 0 {
            buf.push('-');
        }
        let micros = micros.unsigned_abs();
        let (h, m, s, fraction) = (
            micros / 3_600_000_000,
            micros / 60_000_000 % 60,
            micros / 1_000_000 % 60,
            micros % 1_000_000,
        );
        write!(buf, "{h:02}:{m:02}:{s:02}").map_err(|_| unreadable())?;
        if fraction != 0 {
            let digits = format!("{fraction:06}");
            write!(buf, ".{}", digits.trim_end_matches('0')).map_err(|_| unreadable())?;
        }
    }
    Ok(())
}

/// `inet` and `cidr`: family, prefix length, whether it is a `cidr`, the
/// address length, the address. A host address (`/32`, `/128`) of an `inet`
/// prints without its prefix, as the server does.
fn inet(bytes: &[u8], buf: &mut String) -> Result<(), EngineError> {
    let [family, bits, is_cidr, length, address @ ..] = bytes else {
        return Err(unreadable());
    };
    if usize::from(*length) != address.len() {
        return Err(unreadable());
    }
    let full = match (*family, address) {
        (2, &[a, b, c, d]) => {
            write!(buf, "{}", Ipv4Addr::new(a, b, c, d)).map_err(|_| unreadable())?;
            32
        }
        (3, _) => {
            let octets: [u8; 16] = address.try_into().map_err(|_| unreadable())?;
            write!(buf, "{}", Ipv6Addr::from(octets)).map_err(|_| unreadable())?;
            128
        }
        _ => return Err(unreadable()),
    };
    if *is_cidr != 0 || *bits != full {
        write!(buf, "/{bits}").map_err(|_| unreadable())?;
    }
    Ok(())
}

/// An array as PostgreSQL prints it: `{1,2,NULL}`, nested for more than one
/// dimension. The binary form is a header, the size of each dimension, then
/// every element in order, each with its own length.
fn array(
    bytes: &[u8],
    element: Scalar,
    format: Format,
    out: &mut String,
) -> Result<(), EngineError> {
    let mut reader = Reader(bytes);
    let dims = usize::try_from(reader.i32()?).map_err(|_| unreadable())?;
    reader.i32()?; // has-null flag
    reader.i32()?; // element type, already known from the column
    // `Vec` of at most six sizes: PostgreSQL allows no more dimensions.
    if dims > 6 {
        return Err(unreadable());
    }
    let mut sizes = Vec::with_capacity(dims);
    for _ in 0..dims {
        sizes.push(usize::try_from(reader.i32()?).map_err(|_| unreadable())?);
        reader.i32()?; // lower bound
    }
    if dims == 0 {
        out.push_str("{}");
        return Ok(());
    }
    array_level(&mut reader, &sizes, element, format, out)?;
    if reader.0.is_empty() {
        Ok(())
    } else {
        Err(unreadable())
    }
}

fn array_level(
    reader: &mut Reader<'_>,
    sizes: &[usize],
    element: Scalar,
    format: Format,
    out: &mut String,
) -> Result<(), EngineError> {
    let Some((&size, deeper)) = sizes.split_first() else {
        return Err(unreadable());
    };
    out.push('{');
    for n in 0..size {
        if n > 0 {
            out.push(',');
        }
        if deeper.is_empty() {
            array_element(reader, element, format, out)?;
        } else {
            array_level(reader, deeper, element, format, out)?;
        }
    }
    out.push('}');
    Ok(())
}

fn array_element(
    reader: &mut Reader<'_>,
    element: Scalar,
    format: Format,
    out: &mut String,
) -> Result<(), EngineError> {
    let length = reader.i32()?;
    let Ok(length) = usize::try_from(length) else {
        // -1 is a NULL element.
        out.push_str("NULL");
        return Ok(());
    };
    let bytes = reader.take(length)?;
    let mut buf = String::new();
    let (text, quotable) = match cell(element, bytes, format, &mut buf)? {
        Cell::Text(text) => (Cow::Borrowed(text), true),
        Cell::Decimal(text) => (Cow::Borrowed(text), false),
        Cell::Int(v) => (Cow::Owned(v.to_string()), false),
        Cell::UInt(v) => (Cow::Owned(v.to_string()), false),
        Cell::Float(v) => (Cow::Owned(v.to_string()), false),
        Cell::Bool(v) => (Cow::Borrowed(if v { "t" } else { "f" }), false),
        Cell::Null => (Cow::Borrowed("NULL"), false),
    };
    if quotable && needs_quotes(&text) {
        out.push('"');
        for ch in text.chars() {
            if matches!(ch, '"' | '\\') {
                out.push('\\');
            }
            out.push(ch);
        }
        out.push('"');
    } else {
        out.push_str(&text);
    }
    Ok(())
}

/// The elements PostgreSQL wraps in double quotes: empty ones, the word NULL,
/// and anything that could be read as array syntax.
fn needs_quotes(text: &str) -> bool {
    text.is_empty()
        || text.eq_ignore_ascii_case("null")
        || text
            .chars()
            .any(|ch| matches!(ch, '"' | '\\' | '{' | '}' | ',') || ch.is_whitespace())
}

/// Reads big-endian numbers off the front of a slice without indexing.
struct Reader<'b>(&'b [u8]);

impl<'b> Reader<'b> {
    fn take(&mut self, length: usize) -> Result<&'b [u8], EngineError> {
        let (head, rest) = self.0.split_at_checked(length).ok_or_else(unreadable)?;
        self.0 = rest;
        Ok(head)
    }

    fn i32(&mut self) -> Result<i32, EngineError> {
        Ok(i32::from_be_bytes(fixed(self.take(4)?)?))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn numeric_text(ndigits: u16, weight: i16, sign: u16, scale: u16, digits: &[u16]) -> String {
        let mut bytes = Vec::new();
        for head in [ndigits, weight as u16, sign, scale] {
            bytes.extend(head.to_be_bytes());
        }
        for digit in digits {
            bytes.extend(digit.to_be_bytes());
        }
        let mut out = String::new();
        numeric(&bytes, &mut out).unwrap();
        out
    }

    #[test]
    fn numeric_keeps_every_digit() {
        assert_eq!(numeric_text(3, 1, 0, 4, &[1, 2345, 6789]), "12345.6789");
        assert_eq!(numeric_text(2, 1, 0, 4, &[1, 2300]), "12300.0000");
        assert_eq!(numeric_text(1, 0, 0x4000, 2, &[1250]), "-1250.00");
        assert_eq!(numeric_text(1, -1, 0, 4, &[1]), "0.0001");
        assert_eq!(numeric_text(1, -2, 0, 5, &[1000]), "0.00001");
        assert_eq!(numeric_text(0, 0, 0, 2, &[]), "0.00");
        assert_eq!(numeric_text(0, 0, 0, 0, &[]), "0");
        assert_eq!(numeric_text(1, 3, 0, 0, &[7]), "7000000000000");
        assert_eq!(numeric_text(2, 0, 0x4000, 4, &[123, 4500]), "-123.4500");
        assert_eq!(numeric_text(0, 0, 0xC000, 0, &[]), "NaN");
        assert_eq!(numeric_text(0, 0, 0xD000, 0, &[]), "Infinity");
        assert_eq!(numeric_text(0, 0, 0xF000, 0, &[]), "-Infinity");
    }

    #[test]
    fn a_numeric_of_the_wrong_length_is_refused() {
        let mut out = String::new();
        assert!(numeric(&[0, 1, 0, 0, 0, 0, 0, 0], &mut out).is_err());
        assert!(numeric(&[0, 0], &mut out).is_err());
    }

    fn text_of(kind: Scalar, bytes: &[u8], format: Format) -> String {
        let mut buf = String::new();
        match cell(kind, bytes, format, &mut buf).unwrap() {
            Cell::Text(t) | Cell::Decimal(t) => t.to_owned(),
            other => format!("{other:?}"),
        }
    }

    #[test]
    fn dates_and_timestamps_count_from_2000() {
        let d = |days: i32| text_of(Scalar::Date, &days.to_be_bytes(), Format::Json);
        assert_eq!(d(0), "2000-01-01");
        assert_eq!(d(8825), "2024-02-29");
        assert_eq!(d(-1), "1999-12-31");
        assert_eq!(d(i32::MAX), "infinity");
        assert_eq!(d(i32::MIN), "-infinity");

        let micros = (8825 * 86_400 + 7 * 3600 + 8 * 60 + 9) * 1_000_000_i64;
        let ts = |m: i64, f| text_of(Scalar::Timestamp, &m.to_be_bytes(), f);
        assert_eq!(ts(micros, Format::Json), "2024-02-29T07:08:09");
        assert_eq!(ts(micros, Format::Csv), "2024-02-29 07:08:09");
        assert_eq!(
            ts(micros + 120_000, Format::Json),
            "2024-02-29T07:08:09.120"
        );
        let tz = |f| text_of(Scalar::TimestampTz, &micros.to_be_bytes(), f);
        assert_eq!(tz(Format::Json), "2024-02-29T07:08:09Z");
        assert_eq!(tz(Format::Csv), "2024-02-29 07:08:09+00");
        assert_eq!(ts(i64::MAX, Format::Json), "infinity");
    }

    #[test]
    fn time_of_day_has_a_fraction_only_when_it_is_not_zero() {
        let t = |m: i64| text_of(Scalar::Time, &m.to_be_bytes(), Format::Json);
        assert_eq!(t(0), "00:00:00");
        assert_eq!(t(45_296_500_000), "12:34:56.500000");
        assert_eq!(t(86_400_000_000), "24:00:00");
        let mut bytes = 45_296_000_000_i64.to_be_bytes().to_vec();
        bytes.extend((-10_800_i32).to_be_bytes());
        assert_eq!(
            text_of(Scalar::TimeTz, &bytes, Format::Json),
            "12:34:56+03:00"
        );
    }

    #[test]
    fn an_interval_reads_like_the_server_prints_it() {
        let i = |micros: i64, days: i32, months: i32| {
            let mut bytes = micros.to_be_bytes().to_vec();
            bytes.extend(days.to_be_bytes());
            bytes.extend(months.to_be_bytes());
            text_of(Scalar::Interval, &bytes, Format::Json)
        };
        assert_eq!(i(0, 0, 0), "00:00:00");
        assert_eq!(i(14_706_500_000, 3, 14), "1 year 2 mons 3 days 04:05:06.5");
        assert_eq!(i(0, 1, 0), "1 day");
        assert_eq!(i(0, 0, 24), "2 years");
        assert_eq!(i(-3_600_000_000, -2, 0), "-2 days -01:00:00");
    }

    #[test]
    fn uuid_inet_and_mac() {
        let id: Vec<u8> = (0..16).map(|n| n * 17).collect();
        assert_eq!(
            text_of(Scalar::Uuid, &id, Format::Json),
            "00112233-4455-6677-8899-aabbccddeeff"
        );
        let host = [2, 32, 0, 4, 10, 0, 0, 1];
        assert_eq!(text_of(Scalar::Inet, &host, Format::Json), "10.0.0.1");
        let net = [2, 8, 1, 4, 10, 0, 0, 0];
        assert_eq!(text_of(Scalar::Inet, &net, Format::Json), "10.0.0.0/8");
        let mut v6 = vec![3, 128, 0, 16];
        v6.extend([0; 15]);
        v6.push(1);
        assert_eq!(text_of(Scalar::Inet, &v6, Format::Json), "::1");
        assert_eq!(
            text_of(Scalar::MacAddr, &[8, 0, 0x2b, 1, 2, 3], Format::Json),
            "08:00:2b:01:02:03"
        );
    }

    #[test]
    fn jsonb_drops_its_version_byte() {
        let mut bytes = vec![1];
        bytes.extend(br#"{"a": 1}"#);
        assert_eq!(text_of(Scalar::Jsonb, &bytes, Format::Json), r#"{"a": 1}"#);
        let mut buf = String::new();
        assert!(cell(Scalar::Jsonb, br#"{"a": 1}"#, Format::Json, &mut buf).is_err());
    }

    #[test]
    fn bytea_is_hex() {
        assert_eq!(
            text_of(Scalar::Bytea, &[0, 255, 16], Format::Json),
            "\\x00ff10"
        );
    }

    #[test]
    fn a_wrong_length_is_an_error_not_a_panic() {
        let mut buf = String::new();
        for kind in [
            Scalar::Int4,
            Scalar::Int8,
            Scalar::Float8,
            Scalar::Date,
            Scalar::Uuid,
        ] {
            assert!(cell(kind, &[1, 2, 3], Format::Json, &mut buf).is_err());
        }
        assert!(cell(Scalar::Unknown, &[], Format::Json, &mut buf).is_err());
    }

    fn int4_array(dims: &[i32], elements: &[Option<i32>]) -> Vec<u8> {
        let mut bytes = Vec::new();
        bytes.extend((dims.len() as i32).to_be_bytes());
        bytes.extend(0_i32.to_be_bytes());
        bytes.extend(23_i32.to_be_bytes());
        for dim in dims {
            bytes.extend(dim.to_be_bytes());
            bytes.extend(1_i32.to_be_bytes());
        }
        for element in elements {
            match element {
                Some(v) => {
                    bytes.extend(4_i32.to_be_bytes());
                    bytes.extend(v.to_be_bytes());
                }
                None => bytes.extend((-1_i32).to_be_bytes()),
            }
        }
        bytes
    }

    fn array_text(bytes: &[u8], element: Scalar) -> String {
        let mut out = String::new();
        array(bytes, element, Format::Json, &mut out).unwrap();
        out
    }

    #[test]
    fn arrays_print_like_the_server() {
        let one = int4_array(&[3], &[Some(1), None, Some(-3)]);
        assert_eq!(array_text(&one, Scalar::Int4), "{1,NULL,-3}");
        let two = int4_array(&[2, 2], &[Some(1), Some(2), Some(3), Some(4)]);
        assert_eq!(array_text(&two, Scalar::Int4), "{{1,2},{3,4}}");
        assert_eq!(array_text(&int4_array(&[], &[]), Scalar::Int4), "{}");
    }

    #[test]
    fn text_elements_are_quoted_when_needed() {
        let mut bytes = Vec::new();
        bytes.extend(1_i32.to_be_bytes());
        bytes.extend(0_i32.to_be_bytes());
        bytes.extend(25_i32.to_be_bytes());
        bytes.extend(5_i32.to_be_bytes());
        bytes.extend(1_i32.to_be_bytes());
        for element in ["plain", "a b", "", "NULL", "q\"b\\"] {
            bytes.extend((element.len() as i32).to_be_bytes());
            bytes.extend(element.as_bytes());
        }
        assert_eq!(
            array_text(&bytes, Scalar::Text),
            r#"{plain,"a b","","NULL","q\"b\\"}"#
        );
    }

    #[test]
    fn a_cut_array_is_an_error_not_a_panic() {
        let mut bytes = int4_array(&[3], &[Some(1), Some(2), Some(3)]);
        bytes.truncate(bytes.len() - 2);
        let mut out = String::new();
        assert!(array(&bytes, Scalar::Int4, Format::Json, &mut out).is_err());
        let extra = [int4_array(&[1], &[Some(1)]), vec![0]].concat();
        assert!(array(&extra, Scalar::Int4, Format::Json, &mut out).is_err());
    }

    #[test]
    fn types_map_to_their_reader() {
        let simple = PgTypeKind::Simple;
        assert_eq!(scalar("INT8", &simple), Scalar::Int8);
        assert_eq!(scalar("VARCHAR", &simple), Scalar::Text);
        assert_eq!(scalar("TIMESTAMPTZ", &simple), Scalar::TimestampTz);
        assert_eq!(
            scalar("mood", &PgTypeKind::Enum(Vec::new().into())),
            Scalar::Text
        );
        assert_eq!(scalar("money", &simple), Scalar::Unknown);
    }
}
