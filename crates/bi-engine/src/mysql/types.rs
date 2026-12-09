//! Turns each MySQL or MariaDB value into a `Cell` that borrows the row, so a
//! cell is written to the output without an owned copy.
//!
//! The type table follows SQLPage (github.com/sqlpage/SQLPage, version 0.48,
//! `src/webserver/database/sql_to_json.rs`), MIT licence, Copyright (c) 2023
//! Ophir LOJKINE. The logic is ported, not the file: SQLPage builds a
//! `serde_json::Value` on another `sqlx` version. Where this file differs:
//! DECIMAL keeps its exact text instead of going through a number type,
//! TIMESTAMP is read like DATETIME without a zone, JSON is written as its
//! text, BIT is always a number because `sqlx` does not expose its width, and
//! a stored date with no calendar day is written as text instead of failing.

use std::borrow::Cow;
use std::fmt::{self, Write as _};

use sqlx::mysql::MySqlValueRef;
use sqlx::mysql::types::MySqlTime;
use sqlx::types::chrono::{NaiveDate, NaiveDateTime};
use sqlx::{Decode, MySql, TypeInfo, ValueRef};

use crate::EngineError;
use crate::executor::Format;
use crate::limits::Cell;

/// How a column type is read, chosen from the type name `sqlx` reports.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Kind {
    Int,
    UInt,
    Bool,
    Decimal,
    Float,
    Double,
    Date,
    DateTime,
    Time,
    Text,
}

fn kind(type_name: &str) -> Kind {
    match type_name {
        "TINYINT" | "SMALLINT" | "MEDIUMINT" | "INT" | "BIGINT" => Kind::Int,
        "TINYINT UNSIGNED" | "SMALLINT UNSIGNED" | "MEDIUMINT UNSIGNED" | "INT UNSIGNED"
        | "BIGINT UNSIGNED" | "YEAR" | "BIT" => Kind::UInt,
        // `sqlx` names TINYINT(1) BOOLEAN, as MySQL's BOOL is an alias of it.
        "BOOLEAN" => Kind::Bool,
        "DECIMAL" => Kind::Decimal,
        "FLOAT" => Kind::Float,
        "DOUBLE" => Kind::Double,
        "DATE" => Kind::Date,
        "DATETIME" | "TIMESTAMP" => Kind::DateTime,
        "TIME" => Kind::Time,
        // Strings, ENUM, SET, JSON (a LONGTEXT in MariaDB anyway), binary
        // strings, and any type newer than this table.
        _ => Kind::Text,
    }
}

/// Decodes `value` and hands the cell to `write`. A value that cannot be
/// decoded fails the query rather than writing a wrong cell. `format` only
/// changes how DATETIME and TIMESTAMP are spelled.
pub(crate) fn with_cell<R>(
    value: MySqlValueRef<'_>,
    format: Format,
    write: impl FnOnce(Cell<'_>) -> R,
) -> Result<R, EngineError> {
    if value.is_null() {
        return Ok(write(Cell::Null));
    }
    let kind = kind(value.type_info().name());
    let mut scratch = Scratch::default();
    let lossy: Cow<'_, str>;
    let cell = match kind {
        Kind::Int => Cell::Int(decode(value)?),
        Kind::UInt => Cell::UInt(decode(value)?),
        Kind::Bool => Cell::Bool(decode(value)?),
        Kind::Decimal => Cell::Decimal(decode(value)?),
        Kind::Float => Cell::Float(widen(decode(value)?, &mut scratch)?),
        Kind::Double => Cell::Float(decode(value)?),
        // `decode` is not used for the first try: it logs every failure.
        Kind::Date => match <NaiveDate as Decode<MySql>>::decode(value.clone()) {
            Ok(d) => Cell::Date(scratch.date(d)?),
            Err(_) => invalid_date(decode(value)?, false, &mut scratch)?,
        },
        Kind::DateTime => match <NaiveDateTime as Decode<MySql>>::decode(value.clone()) {
            Ok(dt) => Cell::DateTime(scratch.datetime(dt, format)?),
            Err(_) => invalid_date(decode(value)?, true, &mut scratch)?,
        },
        Kind::Time => Cell::Text(scratch.time(&decode(value)?)?),
        Kind::Text => {
            // Binary strings that are not UTF-8 are the one case that copies.
            lossy = String::from_utf8_lossy(decode(value)?);
            Cell::Text(&lossy)
        }
    };
    Ok(write(cell))
}

/// The double that prints as the f32 does, so 0.1 stays 0.1 rather than
/// 0.10000000149011612. Going through the f32's shortest text is what gives
/// that double; `f64::from` keeps the binary error instead.
fn widen(v: f32, scratch: &mut Scratch) -> Result<f64, EngineError> {
    scratch
        .format(format_args!("{v}"))?
        .parse()
        .map_err(|_| EngineError::ColumnUnreadable)
}

/// Calls the `sqlx` decoder directly: its type check would refuse a DECIMAL
/// or JSON column as `&str`, yet both arrive as text on the wire.
fn decode<'r, T: Decode<'r, MySql>>(value: MySqlValueRef<'r>) -> Result<T, EngineError> {
    T::decode(value).map_err(|_| {
        tracing::warn!(
            target_type = std::any::type_name::<T>(),
            "column value could not be decoded"
        );
        EngineError::ColumnUnreadable
    })
}

/// A date `chrono` refused, such as `2024-00-10`, which MySQL stores when
/// NO_ZERO_IN_DATE is off. Failing the whole query for one cell helps no one,
/// so it is written as MySQL prints it. An all-zero date is NULL, as `sqlx`
/// already treats it over the binary protocol.
fn invalid_date<'c>(
    raw: &'c [u8],
    with_time: bool,
    scratch: &'c mut Scratch,
) -> Result<Cell<'c>, EngineError> {
    match raw {
        // The text protocol sends digits; the binary one starts with a length
        // byte (4, 7 or 11), never an ASCII digit.
        [first, ..] if first.is_ascii_digit() => {
            let text = std::str::from_utf8(raw).map_err(|_| EngineError::ColumnUnreadable)?;
            if text.bytes().all(|b| b == b'0' || !b.is_ascii_digit()) {
                Ok(Cell::Null)
            } else {
                Ok(Cell::Text(text))
            }
        }
        [_len, y0, y1, month, day, time @ ..] => {
            let year = u16::from_le_bytes([*y0, *y1]);
            let text = match (with_time, time) {
                (false, _) => scratch.format(format_args!("{year:04}-{month:02}-{day:02}")),
                (true, [h, m, s, micros @ ..]) => {
                    let micros = match micros {
                        [a, b, c, d] => u32::from_le_bytes([*a, *b, *c, *d]),
                        _ => 0,
                    };
                    if micros == 0 {
                        scratch.format(format_args!(
                            "{year:04}-{month:02}-{day:02} {h:02}:{m:02}:{s:02}"
                        ))
                    } else {
                        scratch.format(format_args!(
                            "{year:04}-{month:02}-{day:02} {h:02}:{m:02}:{s:02}.{micros:06}"
                        ))
                    }
                }
                (true, _) => scratch.format(format_args!("{year:04}-{month:02}-{day:02} 00:00:00")),
            };
            Ok(Cell::Text(text?))
        }
        _ => Err(EngineError::ColumnUnreadable),
    }
}

/// Stack room for one formatted value. The longest is an f32 such as 1e-45,
/// which prints as 47 characters.
const SCRATCH: usize = 64;

/// Formats dates, times and floats without a `String` per cell.
struct Scratch {
    buf: [u8; SCRATCH],
    len: usize,
}

impl Default for Scratch {
    fn default() -> Self {
        Self {
            buf: [0; SCRATCH],
            len: 0,
        }
    }
}

impl fmt::Write for Scratch {
    fn write_str(&mut self, s: &str) -> fmt::Result {
        let end = self.len + s.len();
        let room = self.buf.get_mut(self.len..end).ok_or(fmt::Error)?;
        room.copy_from_slice(s.as_bytes());
        self.len = end;
        Ok(())
    }
}

impl Scratch {
    fn format(&mut self, args: fmt::Arguments<'_>) -> Result<&str, EngineError> {
        self.len = 0;
        self.write_fmt(args)
            .map_err(|_| EngineError::ColumnUnreadable)?;
        let bytes = self.buf.get(..self.len).unwrap_or_default();
        std::str::from_utf8(bytes).map_err(|_| EngineError::ColumnUnreadable)
    }

    fn date(&mut self, d: NaiveDate) -> Result<&str, EngineError> {
        self.format(format_args!("{d}"))
    }

    /// JSON gets ISO 8601 without a zone, as SQLPage writes it: a browser
    /// reads `2024-03-14T13:14:15` as local time. CSV gets MySQL's own
    /// spelling, which Excel reads as a date and which matches what the page
    /// shows. chrono prints the fraction only when it is not zero.
    fn datetime(&mut self, dt: NaiveDateTime, format: Format) -> Result<&str, EngineError> {
        let separator = match format {
            Format::Json => 'T',
            Format::Csv => ' ',
        };
        self.format(format_args!("{}{separator}{}", dt.date(), dt.time()))
    }

    /// TIME is a duration in MySQL: it may be negative or past 24 hours, so
    /// it is not a time of day.
    fn time(&mut self, t: &MySqlTime) -> Result<&str, EngineError> {
        let sign = if t.is_negative() { "-" } else { "" };
        let (h, m, s, micros) = (t.hours(), t.minutes(), t.seconds(), t.microseconds());
        if micros == 0 {
            self.format(format_args!("{sign}{h:02}:{m:02}:{s:02}"))
        } else {
            self.format(format_args!("{sign}{h:02}:{m:02}:{s:02}.{micros:06}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn type_names_map_to_their_reader() {
        assert_eq!(kind("BIGINT UNSIGNED"), Kind::UInt);
        assert_eq!(kind("BIGINT"), Kind::Int);
        assert_eq!(kind("BOOLEAN"), Kind::Bool);
        assert_eq!(kind("DECIMAL"), Kind::Decimal);
        assert_eq!(kind("TIMESTAMP"), Kind::DateTime);
        assert_eq!(kind("JSON"), Kind::Text);
    }

    #[test]
    fn an_unknown_type_is_read_as_text() {
        assert_eq!(kind("GEOMETRY"), Kind::Text);
        assert_eq!(kind("SOMETHING NEW"), Kind::Text);
    }

    #[test]
    fn dates_and_times_print_without_a_string() {
        let mut s = Scratch::default();
        let d = NaiveDate::from_ymd_opt(2024, 2, 29).unwrap();
        assert_eq!(s.date(d).unwrap(), "2024-02-29");
    }

    #[test]
    fn a_datetime_has_a_t_in_json_and_a_space_in_csv() {
        let mut s = Scratch::default();
        let d = NaiveDate::from_ymd_opt(2024, 2, 29).unwrap();
        let whole = d.and_hms_micro_opt(7, 8, 9, 0).unwrap();
        let fraction = d.and_hms_micro_opt(7, 8, 9, 120).unwrap();
        assert_eq!(
            s.datetime(whole, Format::Json).unwrap(),
            "2024-02-29T07:08:09"
        );
        assert_eq!(
            s.datetime(fraction, Format::Json).unwrap(),
            "2024-02-29T07:08:09.000120"
        );
        assert_eq!(
            s.datetime(whole, Format::Csv).unwrap(),
            "2024-02-29 07:08:09"
        );
        assert_eq!(
            s.datetime(fraction, Format::Csv).unwrap(),
            "2024-02-29 07:08:09.000120"
        );
    }

    #[test]
    fn the_longest_float_fits() {
        let mut s = Scratch::default();
        let tiny = f32::from_bits(1);
        assert_eq!(s.format(format_args!("{tiny}")).unwrap().len(), 47);
        assert_eq!(s.format(format_args!("{}", -f32::MAX)).unwrap().len(), 40);
    }

    #[test]
    fn a_float_widens_to_the_double_it_prints_as() {
        let mut s = Scratch::default();
        assert_eq!(widen(0.1, &mut s), Ok(0.1));
        assert_eq!(widen(-1.5, &mut s), Ok(-1.5));
        assert_eq!(widen(f32::MAX, &mut s), Ok(3.4028235e38));
        assert_eq!(widen(f32::from_bits(1), &mut s), Ok(1e-45));
    }

    #[test]
    fn overflowing_the_scratch_is_an_error_not_a_panic() {
        let mut s = Scratch::default();
        let long = "x".repeat(SCRATCH + 1);
        assert_eq!(
            s.format(format_args!("{long}")),
            Err(EngineError::ColumnUnreadable)
        );
    }

    #[test]
    fn an_invalid_binary_date_prints_its_parts() {
        let mut s = Scratch::default();
        // Length byte, year 2024 little-endian, month, day.
        let date = [4, 0xe8, 0x07, 0, 10];
        assert_eq!(
            invalid_date(&date, false, &mut s),
            Ok(Cell::Text("2024-00-10"))
        );
        let datetime = [7, 0xe8, 0x07, 2, 30, 7, 8, 9];
        assert_eq!(
            invalid_date(&datetime, true, &mut s),
            Ok(Cell::Text("2024-02-30 07:08:09"))
        );
        let micros = [11, 0xe8, 0x07, 2, 30, 7, 8, 9, 120, 0, 0, 0];
        assert_eq!(
            invalid_date(&micros, true, &mut s),
            Ok(Cell::Text("2024-02-30 07:08:09.000120"))
        );
        let midnight = [4, 0xe8, 0x07, 0, 10];
        assert_eq!(
            invalid_date(&midnight, true, &mut s),
            Ok(Cell::Text("2024-00-10 00:00:00"))
        );
    }

    #[test]
    fn an_invalid_text_date_is_kept_as_sent() {
        let mut s = Scratch::default();
        assert_eq!(
            invalid_date(b"2024-00-10 07:08:09", true, &mut s),
            Ok(Cell::Text("2024-00-10 07:08:09"))
        );
        assert_eq!(invalid_date(b"0000-00-00", false, &mut s), Ok(Cell::Null));
        assert_eq!(
            invalid_date(b"0000-00-00 00:00:00.000", true, &mut s),
            Ok(Cell::Null)
        );
    }

    #[test]
    fn a_malformed_date_is_still_an_error() {
        let mut s = Scratch::default();
        assert_eq!(
            invalid_date(&[1, 2], false, &mut s),
            Err(EngineError::ColumnUnreadable)
        );
        assert_eq!(
            invalid_date(&[], false, &mut s),
            Err(EngineError::ColumnUnreadable)
        );
    }

    #[cfg(feature = "live-db")]
    mod live {
        use std::time::Duration;

        use futures_util::TryStreamExt;
        use sqlx::Row;
        use sqlx::mysql::MySqlRow;

        use super::*;
        use crate::csv::CsvWriter;
        use crate::json::JsonWriter;
        use crate::limits::Limits;
        use crate::mysql::session;

        const ROOMY: Limits = Limits {
            max_rows: 100,
            max_bytes: 1 << 20,
        };

        /// The `types` table from scripts/test-db.sh, row by row, as the
        /// engine writes it. The BIGINT UNSIGNED is a string because a double
        /// would round it, and the DECIMAL because every DECIMAL is one.
        const TYPES_ROWS: &str = concat!(
            r#"[[1,-2147483648,"18446744073709551615","-1234567890123456.7891",3.5,true,"#,
            r#""abc","مرحبا بالعالم","2024-02-29","2024-05-06T07:08:09","#,
            r#""2024-05-06T07:08:09","{\"a\": [1, \"ب\"]}",165],"#,
            r#"[2,null,null,null,null,null,null,null,null,null,null,null,null]]"#,
        );

        async fn conn() -> sqlx::pool::PoolConnection<MySql> {
            let url = std::env::var("MIJHAR_TEST_URL").expect("MIJHAR_TEST_URL");
            let options = session::connect_options(&url).unwrap();
            let pool = session::pool(options, 1, Duration::from_secs(5));
            pool.acquire().await.unwrap()
        }

        /// The `rows` array of the JSON the engine writes for `rows`.
        fn rows_json(rows: &[MySqlRow]) -> String {
            let columns = rows.first().map(|r| r.len()).unwrap_or(0);
            let names: Vec<String> = (0..columns).map(|i| format!("c{i}")).collect();
            let mut w = JsonWriter::new(ROOMY, names.iter().map(String::as_str)).unwrap();
            for row in rows {
                assert!(w.begin_row());
                for i in 0..row.len() {
                    with_cell(row.try_get_raw(i).unwrap(), Format::Json, |cell| {
                        w.cell(cell)
                    })
                    .unwrap();
                }
                assert!(w.end_row());
            }
            let text = String::from_utf8(w.finish().chunks.concat()).unwrap();
            let start = text.find("\"rows\":").unwrap() + "\"rows\":".len();
            let end = text.rfind(",\"truncated\"").unwrap();
            text[start..end].to_owned()
        }

        /// The CSV lines the engine writes for `rows`, after the header.
        fn rows_csv(rows: &[MySqlRow]) -> String {
            let columns = rows.first().map(|r| r.len()).unwrap_or(0);
            let names: Vec<String> = (0..columns).map(|i| format!("c{i}")).collect();
            let mut w = CsvWriter::new(ROOMY, names.iter().map(String::as_str)).unwrap();
            for row in rows {
                assert!(w.begin_row());
                for i in 0..row.len() {
                    with_cell(row.try_get_raw(i).unwrap(), Format::Csv, |cell| {
                        w.cell(cell)
                    })
                    .unwrap();
                }
                assert!(w.end_row());
            }
            let text = String::from_utf8(w.finish().chunks.concat()).unwrap();
            let (_, body) = text.split_once("\r\n").unwrap();
            body.to_owned()
        }

        async fn binary_rows(sql: &'static str) -> Vec<MySqlRow> {
            let mut c = conn().await;
            sqlx::query(sql).fetch(&mut *c).try_collect().await.unwrap()
        }

        async fn text_rows(sql: &'static str) -> Vec<MySqlRow> {
            let mut c = conn().await;
            sqlx::raw_sql(sql)
                .fetch(&mut *c)
                .try_collect()
                .await
                .unwrap()
        }

        #[tokio::test]
        async fn every_type_over_the_binary_protocol() {
            let rows = binary_rows("SELECT * FROM types ORDER BY id").await;
            assert_eq!(rows_json(&rows), TYPES_ROWS);
        }

        #[tokio::test]
        async fn every_type_over_the_text_protocol() {
            let rows = text_rows("SELECT * FROM types ORDER BY id").await;
            assert_eq!(rows_json(&rows), TYPES_ROWS);
        }

        /// The same cells: a space in CSV, a `T` in JSON. Text that only
        /// looks like a datetime is left as it is.
        #[tokio::test]
        async fn csv_spells_a_datetime_as_mysql_does() {
            let sql = "SELECT CAST('2024-05-06 07:08:09' AS DATETIME), \
                       CAST('2024-05-06 07:08:09.5' AS DATETIME(1)), \
                       CAST('2024-02-29' AS DATE), CAST(NULL AS DATETIME), \
                       '2024-05-06T07:08:09'";
            let csv = "2024-05-06 07:08:09,2024-05-06 07:08:09.500,2024-02-29,,\
                       2024-05-06T07:08:09\r\n";
            let json = r#"[["2024-05-06T07:08:09","2024-05-06T07:08:09.500","2024-02-29",null,"2024-05-06T07:08:09"]]"#;
            for rows in [binary_rows(sql).await, text_rows(sql).await] {
                assert_eq!(rows_csv(&rows), csv);
                assert_eq!(rows_json(&rows), json);
            }
        }

        #[tokio::test]
        async fn float_and_time_values() {
            let sql = "SELECT CAST(0.1 AS FLOAT), CAST('-838:59:59' AS TIME), \
                       CAST('12:00:00.5' AS TIME(1))";
            let expected = r#"[[0.1,"-838:59:59","12:00:00.500000"]]"#;
            assert_eq!(rows_json(&binary_rows(sql).await), expected);
            assert_eq!(rows_json(&text_rows(sql).await), expected);
        }

        /// Dates a server without NO_ZERO_IN_DATE accepts. CAST gives the
        /// same DATE and DATETIME column types a stored value would, and the
        /// `reader` user cannot create a table.
        #[tokio::test]
        async fn an_invalid_date_is_written_as_the_server_sent_it() {
            let sql = "SELECT CAST('2024-00-10' AS DATE), \
                       CAST('2024-00-10 07:08:09' AS DATETIME), \
                       CAST('0000-00-00' AS DATE), CAST('0000-00-00 00:00:00' AS DATETIME), \
                       CAST('2024-02-29' AS DATE)";
            let expected = r#"[["2024-00-10","2024-00-10 07:08:09",null,null,"2024-02-29"]]"#;
            let mut c = conn().await;
            sqlx::raw_sql("SET SESSION sql_mode = ''")
                .execute(&mut *c)
                .await
                .unwrap();
            let binary: Vec<MySqlRow> =
                sqlx::query(sql).fetch(&mut *c).try_collect().await.unwrap();
            assert_eq!(rows_json(&binary), expected);
            let text: Vec<MySqlRow> = sqlx::raw_sql(sql)
                .fetch(&mut *c)
                .try_collect()
                .await
                .unwrap();
            assert_eq!(rows_json(&text), expected);
        }

        #[tokio::test]
        async fn unknown_and_binary_types_become_text() {
            let sql = "SELECT ST_GeomFromText('POINT(1 1)'), CAST('ab' AS BINARY), \
                       UNHEX('FF00'), 'x'";
            let json = rows_json(&binary_rows(sql).await);
            let tail = format!(r#","ab","{}\u0000","x"]]"#, char::REPLACEMENT_CHARACTER);
            assert!(json.ends_with(&tail), "{json}");
        }
    }
}
