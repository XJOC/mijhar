//! JSON result writer. The shape is
//! `{"columns":[...],"rows":[[...],...],"truncated":false}`: each column name
//! once, then cells written one by one straight into the output buffer.
//!
//! A number the browser's `JSON.parse` would round is written as a string of
//! its digits, so the page never shows a value that differs from the database.

use crate::EngineError;
use crate::limits::{Cell, Limits, Output, RowBuffer};

const CLOSE: &[u8] = b"],\"truncated\":false}";
const CLOSE_TRUNCATED: &[u8] = b"],\"truncated\":true}";
const HEX: &[u8; 16] = b"0123456789abcdef";
/// `Number.MAX_SAFE_INTEGER`: every integer up to it is exact as a double.
const MAX_SAFE_INTEGER: u64 = (1 << 53) - 1;
/// A double keeps any decimal of up to 15 significant digits (`DBL_DIG`).
const MAX_EXACT_DIGITS: usize = 15;

#[derive(Debug)]
pub struct JsonWriter {
    buf: RowBuffer,
    first_cell: bool,
}

impl JsonWriter {
    pub fn new<'c>(
        limits: Limits,
        columns: impl IntoIterator<Item = &'c str>,
    ) -> Result<Self, EngineError> {
        // The longer closing is kept, so either one fits after the last row.
        let mut buf = RowBuffer::new(limits, CLOSE.len().max(CLOSE_TRUNCATED.len()));
        buf.push(b"{\"columns\":[");
        for (i, name) in columns.into_iter().enumerate() {
            if i > 0 {
                buf.push(b",");
            }
            push_string(&mut buf, name);
        }
        buf.push(b"],\"rows\":[");
        buf.end_header()?;
        Ok(Self {
            buf,
            first_cell: true,
        })
    }

    /// Returns false when the output is cut: stop reading rows.
    pub fn begin_row(&mut self) -> bool {
        if !self.buf.begin_row() {
            return false;
        }
        if self.buf.rows() > 0 {
            self.buf.push(b",");
        }
        self.buf.push(b"[");
        self.first_cell = true;
        true
    }

    pub fn cell(&mut self, cell: Cell<'_>) {
        if !self.first_cell {
            self.buf.push(b",");
        }
        self.first_cell = false;
        match cell {
            Cell::Null => self.buf.push(b"null"),
            Cell::Int(v) if v.unsigned_abs() <= MAX_SAFE_INTEGER => self.buf.push_display(v),
            Cell::UInt(v) if v <= MAX_SAFE_INTEGER => self.buf.push_display(v),
            Cell::Int(v) => self.push_digits(v),
            Cell::UInt(v) => self.push_digits(v),
            Cell::Decimal(v) if is_json_number(v) && significant_digits(v) <= MAX_EXACT_DIGITS => {
                self.buf.push(v.as_bytes());
            }
            // Too precise for a double, or not plain digits at all.
            Cell::Decimal(v) => push_string(&mut self.buf, v),
            Cell::Float(v) if v.is_finite() => self.buf.push_display(v),
            Cell::Float(_) => self.buf.push(b"null"),
            Cell::Text(v) => push_string(&mut self.buf, v),
            Cell::Bool(true) => self.buf.push(b"true"),
            Cell::Bool(false) => self.buf.push(b"false"),
        }
    }

    /// An integer as a string. Digits need no escaping.
    fn push_digits(&mut self, v: impl std::fmt::Display) {
        self.buf.push(b"\"");
        self.buf.push_display(v);
        self.buf.push(b"\"");
    }

    /// Returns false when the row did not fit: it was dropped and the output
    /// is cut.
    pub fn end_row(&mut self) -> bool {
        self.buf.push(b"]");
        self.buf.end_row()
    }

    pub fn finish(self) -> Output {
        let close = if self.buf.truncated() {
            CLOSE_TRUNCATED
        } else {
            CLOSE
        };
        self.buf.finish(close)
    }
}

/// Plain decimal digits as `DECIMAL` prints them: `-12.50`, `0.1`, `100`.
fn is_json_number(s: &str) -> bool {
    let unsigned = s.strip_prefix('-').unwrap_or(s);
    let (int, frac) = match unsigned.split_once('.') {
        Some((int, frac)) => (int, Some(frac)),
        None => (unsigned, None),
    };
    let digits = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    digits(int) && (int == "0" || !int.starts_with('0')) && frac.is_none_or(digits)
}

/// Digits from the first non-zero to the last, for a string that passed
/// `is_json_number`: zeros at either end cost a double no precision.
fn significant_digits(s: &str) -> usize {
    s.trim_matches(['-', '0', '.'])
        .bytes()
        .filter(u8::is_ascii_digit)
        .count()
}

/// Writes `s` as a JSON string, copying the runs that need no escape as they
/// are. U+2028 and U+2029 are escaped too: they are valid JSON but end a line
/// in older JavaScript.
fn push_string(buf: &mut RowBuffer, s: &str) {
    buf.push(b"\"");
    let bytes = s.as_bytes();
    let mut start = 0;
    for (i, ch) in s.char_indices() {
        let escape: Option<&[u8]> = match ch {
            '"' => Some(b"\\\""),
            '\\' => Some(b"\\\\"),
            '\n' => Some(b"\\n"),
            '\r' => Some(b"\\r"),
            '\t' => Some(b"\\t"),
            '\u{2028}' => Some(b"\\u2028"),
            '\u{2029}' => Some(b"\\u2029"),
            _ => None,
        };
        let control = ch < ' ';
        if escape.is_none() && !control {
            continue;
        }
        buf.push(&bytes[start..i]);
        match escape {
            Some(seq) => buf.push(seq),
            None => {
                let b = ch as u8;
                buf.push(&[
                    b'\\',
                    b'u',
                    b'0',
                    b'0',
                    HEX[usize::from(b >> 4)],
                    HEX[usize::from(b & 0xf)],
                ]);
            }
        }
        start = i + ch.len_utf8();
    }
    buf.push(&bytes[start..]);
    buf.push(b"\"");
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;

    const ROOMY: Limits = Limits {
        max_rows: 1000,
        max_bytes: 1 << 20,
    };

    fn text(output: &Output) -> String {
        String::from_utf8(output.chunks.concat()).unwrap()
    }

    fn one_row(cells: &[Cell<'_>]) -> Output {
        let names: Vec<String> = (0..cells.len()).map(|i| format!("c{i}")).collect();
        let mut w = JsonWriter::new(ROOMY, names.iter().map(String::as_str)).unwrap();
        assert!(w.begin_row());
        for cell in cells {
            w.cell(*cell);
        }
        assert!(w.end_row());
        w.finish()
    }

    fn parse(output: &Output) -> Value {
        serde_json::from_str(&text(output)).unwrap()
    }

    #[test]
    fn every_cell_type() {
        let output = one_row(&[
            Cell::Null,
            Cell::Int(-42),
            Cell::UInt(7),
            Cell::Decimal("-12.50"),
            Cell::Float(1.5),
            Cell::Text("abc"),
            Cell::Bool(true),
            Cell::Bool(false),
        ]);
        let value = parse(&output);
        assert_eq!(
            value,
            json!({
                "columns": ["c0", "c1", "c2", "c3", "c4", "c5", "c6", "c7"],
                "rows": [[null, -42, 7, -12.5, 1.5, "abc", true, false]],
                "truncated": false,
            })
        );
        assert!(text(&output).contains("-12.50"));
        assert_eq!(output.rows, 1);
    }

    #[test]
    fn escapes_quotes_backslashes_controls_and_line_separators() {
        let raw = "a\"b\\c\nd\re\tf\u{1}g\u{1f}h\u{2028}i\u{2029}j";
        let output = one_row(&[Cell::Text(raw)]);
        assert_eq!(parse(&output)["rows"][0][0], raw);
        let out = text(&output);
        assert!(out.contains(r"\u0001") && out.contains(r"\u001f"));
        assert!(out.contains("\\u2028") && out.contains("\\u2029"));
        assert!(!out.contains('\u{2028}') && !out.contains('\n'));
    }

    #[test]
    fn arabic_text_is_written_as_is() {
        let output = one_row(&[Cell::Text("مِجهَر: لوحة المبيعات")]);
        assert_eq!(parse(&output)["rows"][0][0], "مِجهَر: لوحة المبيعات");
        assert!(text(&output).contains("مِجهَر"));
    }

    #[test]
    fn integer_extremes_keep_every_digit() {
        let output = one_row(&[Cell::UInt(u64::MAX), Cell::Int(i64::MIN)]);
        let value = parse(&output);
        assert_eq!(
            value["rows"][0],
            json!(["18446744073709551615", "-9223372036854775808"])
        );
    }

    #[test]
    fn integers_past_the_safe_range_become_strings() {
        let output = one_row(&[
            Cell::Int(9_007_199_254_740_991),
            Cell::Int(9_007_199_254_740_992),
            Cell::Int(-9_007_199_254_740_991),
            Cell::Int(-9_007_199_254_740_992),
            Cell::UInt(9_007_199_254_740_991),
            Cell::UInt(9_007_199_254_740_992),
        ]);
        assert!(text(&output).contains(
            r#"[9007199254740991,"9007199254740992",-9007199254740991,"-9007199254740992",9007199254740991,"9007199254740992"]"#
        ));
    }

    #[test]
    fn a_long_decimal_is_a_string_with_every_digit() {
        let digits = "-12345678901234567890123456789.123456789012345678901234567890";
        let output = one_row(&[Cell::Decimal(digits)]);
        assert_eq!(parse(&output)["rows"][0][0], digits);
    }

    #[test]
    fn decimals_past_fifteen_significant_digits_become_strings() {
        let output = one_row(&[
            Cell::Decimal("123456789012345"),
            Cell::Decimal("1234567890123456"),
            Cell::Decimal("-1234567890.12345"),
            Cell::Decimal("-1234567890.123456"),
        ]);
        assert!(text(&output).contains(
            r#"[123456789012345,"1234567890123456",-1234567890.12345,"-1234567890.123456"]"#
        ));
    }

    #[test]
    fn leading_and_trailing_zeros_are_not_significant() {
        let output = one_row(&[
            Cell::Decimal("0.000123456789012345"),
            Cell::Decimal("-123456789012345000.0000"),
            Cell::Decimal("0.0000"),
            Cell::Decimal("100000000000000.1"),
        ]);
        assert!(text(&output).contains(
            r#"[0.000123456789012345,-123456789012345000.0000,0.0000,"100000000000000.1"]"#
        ));
    }

    #[test]
    fn a_decimal_that_is_not_plain_digits_becomes_a_string() {
        for odd in ["1e5", "01", ".5", "5.", "-", "", "1,5", "NaN"] {
            let output = one_row(&[Cell::Decimal(odd)]);
            assert_eq!(parse(&output)["rows"][0][0], odd);
        }
    }

    #[test]
    fn non_finite_floats_are_null() {
        let output = one_row(&[
            Cell::Float(f64::NAN),
            Cell::Float(f64::INFINITY),
            Cell::Float(f64::NEG_INFINITY),
            Cell::Float(1e300),
        ]);
        let value = parse(&output);
        assert_eq!(value["rows"][0], json!([null, null, null, 1e300]));
    }

    #[test]
    fn column_names_are_escaped() {
        let w = JsonWriter::new(ROOMY, ["a\"b", "الاسم"]).unwrap();
        let value = parse(&w.finish());
        assert_eq!(value["columns"], json!(["a\"b", "الاسم"]));
        assert_eq!(value["rows"], json!([]));
    }

    fn write_rows(limits: Limits, count: usize) -> Output {
        let mut w = JsonWriter::new(limits, ["id", "name"]).unwrap();
        for i in 0..count {
            if !w.begin_row() {
                break;
            }
            w.cell(Cell::Int(i as i64));
            w.cell(Cell::Text("صف كامل"));
            if !w.end_row() {
                break;
            }
        }
        w.finish()
    }

    #[test]
    fn output_cut_by_bytes_is_still_valid_json() {
        let limits = Limits {
            max_rows: 1000,
            max_bytes: 300,
        };
        let output = write_rows(limits, 1000);
        let out = text(&output);
        assert!(out.len() <= 300, "{} bytes", out.len());
        let value = parse(&output);
        assert_eq!(value["truncated"], true);
        assert_eq!(value["rows"].as_array().unwrap().len() as u64, output.rows);
        assert!(output.rows > 0);
    }

    #[test]
    fn output_cut_by_rows_is_still_valid_json() {
        let limits = Limits {
            max_rows: 2,
            max_bytes: 1 << 20,
        };
        let value = parse(&write_rows(limits, 5));
        assert_eq!(value["truncated"], true);
        assert_eq!(value["rows"], json!([[0, "صف كامل"], [1, "صف كامل"]]));
    }

    #[test]
    fn columns_over_the_limit_are_an_error() {
        let limits = Limits {
            max_rows: 10,
            max_bytes: 30,
        };
        let err = JsonWriter::new(limits, ["a_rather_long_column_name"]).unwrap_err();
        assert_eq!(err, EngineError::OutputTooSmall);
    }
}
