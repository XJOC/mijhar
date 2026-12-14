//! CSV export writer: a UTF-8 BOM so Excel reads Arabic, a header line, and
//! RFC 4180 quoting. The file holds the data and nothing else: a cut export is
//! reported through `Output::truncated` (sent as a header), never as a line.

use crate::EngineError;
use crate::limits::{Cell, Limits, Output, RowBuffer};

const BOM: &[u8] = b"\xEF\xBB\xBF";

#[derive(Debug)]
pub struct CsvWriter {
    buf: RowBuffer,
    first_cell: bool,
}

impl CsvWriter {
    pub fn new<'c>(
        limits: Limits,
        columns: impl IntoIterator<Item = &'c str>,
    ) -> Result<Self, EngineError> {
        let mut buf = RowBuffer::new(limits, 0);
        buf.push(BOM);
        for (i, name) in columns.into_iter().enumerate() {
            if i > 0 {
                buf.push(b",");
            }
            push_field(&mut buf, name, true);
        }
        buf.push(b"\r\n");
        buf.end_header()?;
        Ok(Self {
            buf,
            first_cell: true,
        })
    }

    /// Returns false when the output is cut: stop reading rows.
    pub fn begin_row(&mut self) -> bool {
        self.first_cell = true;
        self.buf.begin_row()
    }

    pub fn cell(&mut self, cell: Cell<'_>) {
        if !self.first_cell {
            self.buf.push(b",");
        }
        self.first_cell = false;
        match cell {
            Cell::Null => {}
            Cell::Int(v) => self.buf.push_display(v),
            Cell::UInt(v) => self.buf.push_display(v),
            // Numbers keep their sign: only text cells can be a formula.
            Cell::Decimal(v) => push_field(&mut self.buf, v, false),
            Cell::Float(v) if v.is_finite() => self.buf.push_display(v),
            Cell::Float(_) => {}
            Cell::Text(v) => push_field(&mut self.buf, v, true),
            // Digits and separators only, so nothing can run as a formula.
            Cell::Date(v) | Cell::DateTime(v) => push_field(&mut self.buf, v, false),
            Cell::Bool(true) => self.buf.push(b"true"),
            Cell::Bool(false) => self.buf.push(b"false"),
        }
    }

    /// Returns false when the row did not fit: it was dropped and the output
    /// is cut.
    pub fn end_row(&mut self) -> bool {
        self.buf.push(b"\r\n");
        self.buf.end_row()
    }

    pub fn finish(self) -> Output {
        self.buf.finish(b"")
    }
}

/// The characters Excel reads as the start of a formula.
fn is_formula_start(b: u8) -> bool {
    matches!(b, b'=' | b'+' | b'-' | b'@' | b'\t' | b'\r')
}

/// Writes one field, quoted only when it holds a separator, a quote or a line
/// break. With `guard`, text Excel would run as a formula gets a leading `'`,
/// which Excel shows as plain text. Excel splits a line on the machine's list
/// separator (`;` on many machines) and honours a quote only at the start of a
/// cell, and a `\n` or `\r` inside a quoted cell can also start a new one, so
/// the text after each of them is guarded the same way as the start.
fn push_field(buf: &mut RowBuffer, s: &str, guard: bool) {
    let bytes = s.as_bytes();
    let quoted = bytes
        .iter()
        .any(|b| matches!(b, b',' | b'"' | b'\r' | b'\n'));
    if quoted {
        buf.push(b"\"");
    }
    if guard && bytes.first().copied().is_some_and(is_formula_start) {
        buf.push(b"'");
    }
    // Unquoted text can still start a formula after Excel's list separator.
    if !quoted && (!guard || !bytes.contains(&b';')) {
        buf.push(bytes);
        return;
    }
    let mut start = 0;
    for (i, &b) in bytes.iter().enumerate() {
        if b == b'"' {
            buf.push(&bytes[start..i]);
            buf.push(b"\"\"");
            start = i + 1;
        } else if guard
            && matches!(b, b';' | b'\n' | b'\r')
            && bytes.get(i + 1).copied().is_some_and(is_formula_start)
        {
            buf.push(&bytes[start..=i]);
            buf.push(b"'");
            start = i + 1;
        }
    }
    buf.push(&bytes[start..]);
    if quoted {
        buf.push(b"\"");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROOMY: Limits = Limits {
        max_rows: 1000,
        max_bytes: 1 << 20,
    };

    fn text(output: &Output) -> String {
        String::from_utf8(output.chunks.concat()).unwrap()
    }

    /// The body after the BOM and the header line.
    fn body(output: &Output) -> String {
        let all = text(output);
        let (_, rest) = all.split_once("\r\n").unwrap();
        rest.to_owned()
    }

    fn one_row(cells: &[Cell<'_>]) -> Output {
        let mut w = CsvWriter::new(ROOMY, ["c"]).unwrap();
        assert!(w.begin_row());
        for cell in cells {
            w.cell(*cell);
        }
        assert!(w.end_row());
        w.finish()
    }

    #[test]
    fn starts_with_bom_then_header() {
        let output = one_row(&[Cell::Int(1)]);
        let bytes = output.chunks.concat();
        assert!(bytes.starts_with(BOM));
        assert_eq!(&bytes[BOM.len()..], b"c\r\n1\r\n");
    }

    #[test]
    fn every_formula_prefix_in_text_is_guarded() {
        let cases = [
            ("=1+2", "'=1+2"),
            ("=نص عربي", "'=نص عربي"),
            ("بيان;=1", "بيان;'=1"),
            ("+1", "'+1"),
            ("-1", "'-1"),
            ("@SUM(A1)", "'@SUM(A1)"),
            ("\tx", "'\tx"),
            ("\rx", "\"'\rx\""),
            ("=HYPERLINK(\"x\")", "\"'=HYPERLINK(\"\"x\"\")\""),
        ];
        for (raw, field) in cases {
            assert_eq!(body(&one_row(&[Cell::Text(raw)])), format!("{field}\r\n"));
        }
    }

    const FORMULA_STARTS: [char; 6] = ['=', '+', '-', '@', '\t', '\r'];

    #[test]
    fn formula_after_a_semicolon_is_guarded() {
        // Excel splits on `;` when that is the machine's list separator, and
        // the text after it starts a new cell. A `;` alone does not force
        // quoting; a CR in the cell does.
        for c in FORMULA_STARTS {
            let raw = format!("a;{c}x");
            let field = format!("a;'{c}x");
            let want = if c == '\r' {
                format!("\"{field}\"")
            } else {
                field
            };
            assert_eq!(
                body(&one_row(&[Cell::Text(&raw)])),
                format!("{want}\r\n"),
                "after ; then {c:?}"
            );
        }
    }

    #[test]
    fn formula_after_a_line_break_is_guarded() {
        for brk in ['\n', '\r'] {
            for c in FORMULA_STARTS {
                let raw = format!("a{brk}{c}x");
                let got = body(&one_row(&[Cell::Text(&raw)]));
                assert_eq!(got, format!("\"a{brk}'{c}x\"\r\n"), "{brk:?} then {c:?}");
            }
        }
    }

    #[test]
    fn separators_before_ordinary_text_or_at_the_end_are_unchanged() {
        let output = one_row(&[
            Cell::Text("a;b"),
            Cell::Text("a;"),
            Cell::Text("a;;b"),
            Cell::Text("a;1=1"),
        ]);
        assert_eq!(body(&output), "a;b,a;,a;;b,a;1=1\r\n");
        let output = one_row(&[Cell::Text("a\nb"), Cell::Text("a\n")]);
        assert_eq!(body(&output), "\"a\nb\",\"a\n\"\r\n");
    }

    #[test]
    fn only_the_character_after_each_break_is_guarded() {
        let output = one_row(&[Cell::Text("a;;=1\n\n+2\r\n@3")]);
        assert_eq!(body(&output), "\"a;;'=1\n\n'+2\r\n'@3\"\r\n");
    }

    #[test]
    fn separators_in_numbers_and_dates_are_left_alone() {
        let output = one_row(&[Cell::Decimal("-1.5"), Cell::Date("2026-01-02")]);
        assert_eq!(body(&output), "-1.5,2026-01-02\r\n");
    }

    #[test]
    fn column_names_guard_formulas_after_separators() {
        let w = CsvWriter::new(ROOMY, ["a;=x", "b\n@y"]).unwrap();
        let out = text(&w.finish());
        assert_eq!(out, "\u{feff}a;'=x,\"b\n'@y\"\r\n");
    }

    #[test]
    fn negative_numbers_are_left_alone() {
        let output = one_row(&[
            Cell::Int(-5),
            Cell::Float(-1.5),
            Cell::Decimal("-12.50"),
            Cell::UInt(u64::MAX),
        ]);
        assert_eq!(body(&output), "-5,-1.5,-12.50,18446744073709551615\r\n");
    }

    #[test]
    fn separators_quotes_and_line_breaks_are_quoted() {
        let output = one_row(&[
            Cell::Text("a,b"),
            Cell::Text("say \"hi\""),
            Cell::Text("l1\nl2"),
            Cell::Text("plain"),
        ]);
        assert_eq!(
            body(&output),
            "\"a,b\",\"say \"\"hi\"\"\",\"l1\nl2\",plain\r\n"
        );
    }

    #[test]
    fn arabic_text_is_written_as_is() {
        let output = one_row(&[Cell::Text("مبيعات الرياض")]);
        assert_eq!(body(&output), "مبيعات الرياض\r\n");
    }

    #[test]
    fn null_and_non_finite_are_empty_fields() {
        let output = one_row(&[
            Cell::Null,
            Cell::Int(1),
            Cell::Float(f64::NAN),
            Cell::Bool(true),
            Cell::Null,
        ]);
        assert_eq!(body(&output), ",1,,true,\r\n");
    }

    #[test]
    fn column_names_are_guarded_and_quoted() {
        let w = CsvWriter::new(ROOMY, ["=cmd", "a,b", "الاسم"]).unwrap();
        let out = text(&w.finish());
        assert_eq!(out, "\u{feff}'=cmd,\"a,b\",الاسم\r\n");
    }

    fn write_rows(limits: Limits, count: usize) -> Output {
        let mut w = CsvWriter::new(limits, ["id", "name"]).unwrap();
        for i in 0..count {
            if !w.begin_row() {
                break;
            }
            w.cell(Cell::Int(i as i64));
            w.cell(Cell::Text("صف, كامل"));
            if !w.end_row() {
                break;
            }
        }
        w.finish()
    }

    fn assert_whole_lines(output: &Output) {
        let out = text(output);
        assert!(out.ends_with("\r\n"));
        let lines = out.matches("\r\n").count() as u64;
        assert_eq!(lines, output.rows + 1, "header plus rows, nothing more");
        for line in out.trim_end_matches("\r\n").split("\r\n").skip(1) {
            assert!(line.ends_with(",\"صف, كامل\""), "{line}");
        }
    }

    #[test]
    fn output_cut_by_bytes_has_no_extra_line() {
        let limits = Limits {
            max_rows: 1000,
            max_bytes: 200,
        };
        let output = write_rows(limits, 1000);
        assert!(output.truncated);
        assert!(output.rows > 0);
        assert!(text(&output).len() <= 200);
        assert_whole_lines(&output);
    }

    #[test]
    fn output_cut_by_rows_has_no_extra_line() {
        let limits = Limits {
            max_rows: 3,
            max_bytes: 1 << 20,
        };
        let output = write_rows(limits, 10);
        assert!(output.truncated);
        assert_eq!(output.rows, 3);
        assert_whole_lines(&output);
    }

    #[test]
    fn columns_over_the_limit_are_an_error() {
        let limits = Limits {
            max_rows: 10,
            max_bytes: 10,
        };
        let err = CsvWriter::new(limits, ["a_long_column_name"]).unwrap_err();
        assert_eq!(err, EngineError::OutputTooSmall);
    }
}
