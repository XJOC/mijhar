//! One sheet of an Excel workbook, written row by row. A row is held until it
//! is complete, so a row that does not fit is dropped whole, as in CSV; the
//! rows already complete are on disk (the library's constant-memory mode),
//! so a sheet never takes more memory than its widest row.

mod validated;

use std::fmt::{self, Write as _};
use std::ops::Range;

use rust_xlsxwriter::{ExcelDateTime, Format, Worksheet, XlsxError};

use crate::EngineError;
use crate::limits::{Cell, Limits, Output};

/// Excel's row count. The header takes the first.
const MAX_ROWS: u32 = 1_048_576;
const MAX_COLUMNS: usize = 16_384;
/// Excel refuses a longer text cell (in UTF-16 units).
const MAX_CELL_UNITS: usize = 32_767;
/// A whole number past this many digits cannot be kept exactly in a double.
const MAX_EXACT_DIGITS: usize = 15;
/// Rows that decide a column's width, with the header.
const WIDTH_ROWS: u64 = 50;
const WIDTH_MAX: usize = 40;
const WIDTH_MIN: usize = 6;
const WIDTH_PADDING: usize = 2;

const DATE_FORMAT: &str = "yyyy-mm-dd";
const DATE_TIME_FORMAT: &str = "yyyy-mm-dd hh:mm:ss";

/// A cell of the row being read, owned until the row is complete. Text lives
/// in `Sheet::text`, so a row costs one buffer, not a `String` per cell.
#[derive(Debug, Clone)]
enum Held {
    Empty,
    Number(f64),
    Boolean(bool),
    Text(Range<usize>),
    Date(Range<usize>),
    DateTime(Range<usize>),
}

pub struct Sheet {
    sheet: Worksheet,
    name: String,
    formats: Formats,
    limits: Limits,
    /// Characters of the widest value seen per column, in the first rows.
    widths: Vec<usize>,
    /// Bytes of cell text so far: what `max_bytes` counts, as in CSV.
    used: usize,
    row_start: usize,
    /// The worksheet row the next complete row goes to.
    next: u32,
    rows: u64,
    truncated: bool,
    /// A row did not fit in `max_bytes`: the sheet was cut by size, not by rows.
    full: bool,
    overflow: bool,
    held: Vec<Held>,
    text: String,
}

struct Formats {
    header: Format,
    date: Format,
    date_time: Format,
}

impl fmt::Debug for Sheet {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Sheet")
            .field("name", &self.name)
            .field("rows", &self.rows)
            .finish_non_exhaustive()
    }
}

impl Sheet {
    pub(super) fn new(mut sheet: Worksheet, name: String) -> Result<Self, EngineError> {
        sheet.set_name(&name).map_err(unwritable)?;
        sheet.set_right_to_left(true);
        sheet.set_freeze_panes(1, 0).map_err(unwritable)?;
        Ok(Self {
            sheet,
            name,
            formats: Formats {
                header: Format::new().set_bold(),
                date: Format::new().set_num_format(DATE_FORMAT),
                date_time: Format::new().set_num_format(DATE_TIME_FORMAT),
            },
            limits: Limits {
                max_rows: 0,
                max_bytes: 0,
            },
            widths: Vec::new(),
            used: 0,
            row_start: 0,
            next: 1,
            rows: 0,
            truncated: false,
            full: false,
            overflow: false,
            held: Vec::new(),
            text: String::new(),
        })
    }

    pub(super) fn into_worksheet(self) -> Worksheet {
        self.sheet
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    /// Bytes of cell text written, for the workbook's own size cap.
    pub fn bytes(&self) -> usize {
        self.used
    }

    /// Whether the sheet was cut because a row did not fit in `max_bytes`.
    pub fn is_full(&self) -> bool {
        self.full
    }

    /// Writes the header row. Fails when the names alone are over the limit,
    /// as a CSV does.
    pub(crate) fn begin<'c>(
        &mut self,
        limits: Limits,
        columns: impl IntoIterator<Item = &'c str>,
    ) -> Result<(), EngineError> {
        self.limits = limits;
        for (column, name) in columns.into_iter().enumerate() {
            let col = u16::try_from(column)
                .ok()
                .filter(|_| column < MAX_COLUMNS)
                .ok_or(EngineError::ExportUnwritable)?;
            let name = cut_to_cell(name);
            self.used += name.len();
            self.widths.push(name.chars().count());
            self.sheet
                .write_string_with_format(0, col, name, &self.formats.header)
                .map_err(unwritable)?;
        }
        if self.used > limits.max_bytes {
            return Err(EngineError::OutputTooSmall);
        }
        Ok(())
    }

    /// Returns false once the sheet is cut: stop reading rows.
    pub(crate) fn begin_row(&mut self) -> bool {
        if self.truncated {
            return false;
        }
        // The sheet holds `MAX_ROWS` rows with its header; one more cannot.
        if self.rows >= self.limits.max_rows || self.next >= MAX_ROWS {
            self.truncated = true;
            return false;
        }
        self.row_start = self.used;
        self.held.clear();
        self.text.clear();
        true
    }

    pub(crate) fn cell(&mut self, cell: Cell<'_>) {
        if self.overflow {
            return;
        }
        let (held, cost) = self.hold(cell);
        if cost > self.limits.max_bytes.saturating_sub(self.used) {
            self.overflow = true;
            return;
        }
        self.used += cost;
        self.held.push(held);
    }

    /// Returns false when the row did not fit: it was dropped and the sheet
    /// is cut.
    pub(crate) fn end_row(&mut self) -> bool {
        if self.overflow || self.write_row().is_err() {
            self.used = self.row_start;
            self.full = self.overflow;
            self.overflow = false;
            self.truncated = true;
            return false;
        }
        self.rows += 1;
        self.next += 1;
        true
    }

    /// Sets the column widths and reports what was written.
    pub(crate) fn finish(&mut self) -> Output {
        for (column, chars) in self.widths.iter().enumerate() {
            let width = (chars + WIDTH_PADDING).clamp(WIDTH_MIN, WIDTH_MAX);
            if let Ok(col) = u16::try_from(column) {
                // A width is a nicety: failing to set it must not fail the sheet.
                let _ = self.sheet.set_column_width(col, width as f64);
            }
        }
        Output {
            chunks: Vec::new(),
            rows: self.rows,
            truncated: self.truncated,
        }
    }

    /// The held form of a cell, and the bytes it counts toward `max_bytes`.
    fn hold(&mut self, cell: Cell<'_>) -> (Held, usize) {
        match cell {
            Cell::Null => (Held::Empty, 0),
            Cell::Int(v) if v.unsigned_abs() <= MAX_EXACT_INT => {
                (Held::Number(v as f64), digits_of(v))
            }
            Cell::Int(v) => self.keep_text(Held::Text, format_args!("{v}")),
            Cell::UInt(v) if v <= MAX_EXACT_INT => (Held::Number(v as f64), digits_of(v)),
            Cell::UInt(v) => self.keep_text(Held::Text, format_args!("{v}")),
            Cell::Float(v) if v.is_finite() => (Held::Number(v), digits_of(v)),
            Cell::Float(_) => (Held::Empty, 0),
            Cell::Decimal(v) => match exact_number(v) {
                Some(number) => (Held::Number(number), v.len()),
                None => self.keep_text(Held::Text, format_args!("{v}")),
            },
            Cell::Text(v) => self.keep_text(Held::Text, format_args!("{}", cut_to_cell(v))),
            Cell::Date(v) => self.keep_text(Held::Date, format_args!("{v}")),
            Cell::DateTime(v) => self.keep_text(Held::DateTime, format_args!("{v}")),
            Cell::Bool(v) => (Held::Boolean(v), if v { 4 } else { 5 }),
        }
    }

    fn keep_text(
        &mut self,
        kind: fn(Range<usize>) -> Held,
        text: fmt::Arguments<'_>,
    ) -> (Held, usize) {
        let start = self.text.len();
        // Writing to a `String` cannot fail.
        let _ = self.text.write_fmt(text);
        let span = start..self.text.len();
        let cost = span.len();
        (kind(span), cost)
    }

    fn write_row(&mut self) -> Result<(), XlsxError> {
        let row = self.next;
        let sample = self.rows + 1 < WIDTH_ROWS;
        for (column, held) in self.held.iter().enumerate() {
            let col = u16::try_from(column).map_err(|_| XlsxError::RowColumnLimitError)?;
            let chars = write_cell(&mut self.sheet, &self.formats, row, col, held, &self.text)?;
            if sample && let Some(width) = self.widths.get_mut(column) {
                *width = (*width).max(chars);
            }
        }
        Ok(())
    }
}

/// Characters shown for a cell, for the column width.
fn write_cell(
    sheet: &mut Worksheet,
    formats: &Formats,
    row: u32,
    col: u16,
    held: &Held,
    text: &str,
) -> Result<usize, XlsxError> {
    let span = |range: &Range<usize>| text.get(range.clone()).unwrap_or_default();
    match held {
        Held::Empty => Ok(0),
        Held::Number(v) => {
            sheet.write_number(row, col, *v)?;
            Ok(digits_of(*v))
        }
        Held::Boolean(v) => {
            sheet.write_boolean(row, col, *v)?;
            Ok(5)
        }
        Held::Text(range) => {
            let value = span(range);
            sheet.write_string(row, col, value)?;
            Ok(value.chars().count())
        }
        Held::Date(range) | Held::DateTime(range) => {
            let value = span(range);
            let format = if matches!(held, Held::Date(_)) {
                &formats.date
            } else {
                &formats.date_time
            };
            // A date Excel cannot hold, such as year 0, stays text.
            match ExcelDateTime::parse_from_str(value) {
                Ok(date) => sheet.write_datetime_with_format(row, col, &date, format)?,
                Err(_) => sheet.write_string(row, col, value)?,
            };
            Ok(value.chars().count())
        }
    }
}

const MAX_EXACT_INT: u64 = 999_999_999_999_999;

/// A `DECIMAL` as a number, unless it has more digits than a double keeps.
fn exact_number(text: &str) -> Option<f64> {
    let unsigned = text.trim_start_matches('-');
    let (whole, fraction) = unsigned.split_once('.').unwrap_or((unsigned, ""));
    let whole = whole.trim_start_matches('0');
    let fraction = fraction.trim_end_matches('0');
    if whole.len() + fraction.len() > MAX_EXACT_DIGITS {
        return None;
    }
    text.parse().ok()
}

/// The text a cell may hold: Excel refuses more than `MAX_CELL_UNITS`.
fn cut_to_cell(text: &str) -> &str {
    if text.len() <= MAX_CELL_UNITS {
        return text;
    }
    let mut units = 0;
    for (index, ch) in text.char_indices() {
        units += ch.len_utf16();
        if units > MAX_CELL_UNITS {
            return text.get(..index).unwrap_or_default();
        }
    }
    text
}

/// Characters a value prints as, counted without building the string.
fn digits_of(value: impl fmt::Display) -> usize {
    struct Count(usize);
    impl fmt::Write for Count {
        fn write_str(&mut self, s: &str) -> fmt::Result {
            self.0 += s.len();
            Ok(())
        }
    }
    let mut count = Count(0);
    // `Count` never fails.
    let _ = write!(count, "{value}");
    count.0
}

pub(super) fn unwritable(error: XlsxError) -> EngineError {
    // The library's message can hold a path, so only the kind of I/O failure
    // is logged.
    let io = match &error {
        XlsxError::IoError(e) | XlsxError::TempFileError(_, e) => Some(e.kind()),
        _ => None,
    };
    tracing::warn!(?io, "workbook could not be written");
    EngineError::ExportUnwritable
}
