//! Turns each MySQL or MariaDB value into a `Cell` that borrows the row, so a
//! cell is written to the output without an owned copy.
//!
//! The type table follows SQLPage (github.com/sqlpage/SQLPage, version 0.48,
//! `src/webserver/database/sql_to_json.rs`), MIT licence, Copyright (c) 2023
//! Ophir LOJKINE. The logic is ported, not the file: SQLPage builds a
//! `serde_json::Value` on another `sqlx` version. Where this file differs:
//! DECIMAL keeps its exact text instead of going through a number type,
//! TIMESTAMP is read like DATETIME without a zone, JSON is written as its
//! text, and BIT is always a number because `sqlx` does not expose its width.

use std::borrow::Cow;
use std::fmt::{self, Write as _};

use sqlx::mysql::MySqlValueRef;
use sqlx::mysql::types::MySqlTime;
use sqlx::types::chrono::{NaiveDate, NaiveDateTime};
use sqlx::{Decode, MySql, TypeInfo, ValueRef};

use crate::EngineError;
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
/// decoded fails the query rather than writing a wrong cell.
pub(crate) fn with_cell<R>(
    value: MySqlValueRef<'_>,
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
        // Printed from the f32 so 0.1 stays 0.1, not 0.10000000149011612.
        Kind::Float => Cell::Decimal(scratch.format(format_args!("{}", decode::<f32>(value)?))?),
        Kind::Double => Cell::Float(decode(value)?),
        Kind::Date => Cell::Text(scratch.date(decode(value)?)?),
        Kind::DateTime => Cell::Text(scratch.datetime(decode(value)?)?),
        Kind::Time => Cell::Text(scratch.time(&decode(value)?)?),
        Kind::Text => {
            // Binary strings that are not UTF-8 are the one case that copies.
            lossy = String::from_utf8_lossy(decode(value)?);
            Cell::Text(&lossy)
        }
    };
    Ok(write(cell))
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

    /// ISO 8601 without a zone, as SQLPage writes it: a browser reads
    /// `2024-03-14T13:14:15` as local time. chrono prints the fraction only
    /// when it is not zero.
    fn datetime(&mut self, dt: NaiveDateTime) -> Result<&str, EngineError> {
        self.format(format_args!("{}T{}", dt.date(), dt.time()))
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
        let dt = d.and_hms_micro_opt(7, 8, 9, 0).unwrap();
        assert_eq!(s.datetime(dt).unwrap(), "2024-02-29T07:08:09");
        let dt = d.and_hms_micro_opt(7, 8, 9, 120).unwrap();
        assert_eq!(s.datetime(dt).unwrap(), "2024-02-29T07:08:09.000120");
    }

    #[test]
    fn the_longest_float_fits() {
        let mut s = Scratch::default();
        let tiny = f32::from_bits(1);
        assert_eq!(s.format(format_args!("{tiny}")).unwrap().len(), 47);
        assert_eq!(s.format(format_args!("{}", -f32::MAX)).unwrap().len(), 40);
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

    #[cfg(feature = "live-db")]
    mod live {
        use std::time::Duration;

        use futures_util::TryStreamExt;
        use sqlx::Row;
        use sqlx::mysql::MySqlRow;

        use super::*;
        use crate::json::JsonWriter;
        use crate::limits::Limits;
        use crate::mysql::session;

        const ROOMY: Limits = Limits {
            max_rows: 100,
            max_bytes: 1 << 20,
        };

        /// The `types` table from scripts/test-db.sh, row by row, as the
        /// engine writes it. The BIGINT UNSIGNED and the 20-digit DECIMAL are
        /// strings: a double would round them.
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
                    with_cell(row.try_get_raw(i).unwrap(), |cell| w.cell(cell)).unwrap();
                }
                assert!(w.end_row());
            }
            let text = String::from_utf8(w.finish().chunks.concat()).unwrap();
            let start = text.find("\"rows\":").unwrap() + "\"rows\":".len();
            let end = text.rfind(",\"truncated\"").unwrap();
            text[start..end].to_owned()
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

        #[tokio::test]
        async fn float_and_time_values() {
            let sql = "SELECT CAST(0.1 AS FLOAT), CAST('-838:59:59' AS TIME), \
                       CAST('12:00:00.5' AS TIME(1))";
            let expected = r#"[[0.1,"-838:59:59","12:00:00.500000"]]"#;
            assert_eq!(rows_json(&binary_rows(sql).await), expected);
            assert_eq!(rows_json(&text_rows(sql).await), expected);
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
