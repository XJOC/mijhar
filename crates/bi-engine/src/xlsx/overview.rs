//! The first sheet of a dashboard workbook: what the file is, with what
//! filters, and one line per sheet. It is made empty first, so it stays the
//! first sheet, and filled once the cards have run and the lines are known.
//! It is an ordinary sheet in memory: it is a few hundred cells at most.

use rust_xlsxwriter::{Format, XlsxError};

use super::sheet::unwritable;
use super::{Book, clean_name};
use crate::EngineError;

/// Column widths of the overview sheet, in characters.
const WIDTHS: [f64; 4] = [30.0, 28.0, 12.0, 44.0];

/// One line of the table: a sheet, or a card that has none.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OverviewRow {
    pub sheet: String,
    pub tab: String,
    /// `None` for a card without a sheet.
    pub rows: Option<u64>,
    pub note: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Overview {
    pub title: String,
    /// Label and value, one pair per line under the title.
    pub facts: Vec<(String, String)>,
    pub head: [String; 4],
    pub rows: Vec<OverviewRow>,
    pub footnote: String,
}

impl Book {
    /// Adds the overview as the first sheet. Called once, before any `add`.
    pub fn start_overview(&mut self, name: &str) -> Result<(), EngineError> {
        let name = self.free_name(name);
        self.workbook
            .add_worksheet()
            .set_name(&name)
            .map_err(unwritable)?
            .set_right_to_left(true);
        self.names.push(clean_name(&name).to_lowercase());
        Ok(())
    }

    /// Fills the sheet `start_overview` added.
    pub fn write_overview(&mut self, overview: &Overview) -> Result<(), EngineError> {
        let sheet = self.workbook.worksheet_from_index(0).map_err(unwritable)?;
        fill(sheet, overview).map_err(unwritable)
    }
}

fn fill(sheet: &mut rust_xlsxwriter::Worksheet, overview: &Overview) -> Result<(), XlsxError> {
    let bold = Format::new().set_bold();
    let title = Format::new().set_bold().set_font_size(14);
    for (column, width) in WIDTHS.iter().enumerate() {
        sheet.set_column_width(u16::try_from(column).unwrap_or_default(), *width)?;
    }
    sheet.write_string_with_format(0, 0, &overview.title, &title)?;
    let mut row = 2;
    for (label, value) in &overview.facts {
        sheet.write_string_with_format(row, 0, label, &bold)?;
        sheet.write_string(row, 1, value)?;
        row += 1;
    }
    row += 1;
    for (column, head) in overview.head.iter().enumerate() {
        let col = u16::try_from(column).unwrap_or_default();
        sheet.write_string_with_format(row, col, head, &bold)?;
    }
    row += 1;
    for line in &overview.rows {
        sheet.write_string(row, 0, &line.sheet)?;
        sheet.write_string(row, 1, &line.tab)?;
        if let Some(rows) = line.rows {
            sheet.write_number(row, 2, rows as f64)?;
        }
        sheet.write_string(row, 3, &line.note)?;
        row += 1;
    }
    sheet.write_string(row + 1, 0, &overview.footnote)?;
    Ok(())
}
