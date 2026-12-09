//! Excel export writer, the third output beside `csv` and `json`. Cells go
//! into a `Sheet` as rows are read, and the library keeps every finished row
//! in a temporary file, so a workbook of any size costs one row of memory.
//! The workbook is zipped to a file only when `Book::save` is called.

mod overview;
mod sheet;

#[cfg(test)]
mod tests;
#[cfg(test)]
mod unzip;

use std::path::Path;

use rust_xlsxwriter::Workbook;

use crate::EngineError;
pub use overview::{Overview, OverviewRow};
pub use sheet::Sheet;
use sheet::unwritable;

/// What Excel allows in a sheet name.
const NAME_MAX_UNITS: usize = 31;
const NAME_FORBIDDEN: [char; 7] = ['[', ']', ':', '*', '?', '/', '\\'];

pub struct Book {
    workbook: Workbook,
    /// Names in use, lower-cased: Excel compares names without case.
    names: Vec<String>,
}

impl std::fmt::Debug for Book {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Book")
            .field("sheets", &self.names)
            .finish_non_exhaustive()
    }
}

impl Book {
    /// Temporary files are made in `dir`, which the caller removes.
    pub fn new(dir: &Path) -> Result<Self, EngineError> {
        let mut workbook = Workbook::new();
        workbook.set_tempdir(dir).map_err(unwritable)?;
        Ok(Self {
            workbook,
            names: Vec::new(),
        })
    }

    /// A sheet named after `title`, made valid and unique. It joins the
    /// workbook only through `add`, so a card that fails leaves no trace.
    pub fn sheet(&mut self, title: &str) -> Result<Sheet, EngineError> {
        let name = self.free_name(title);
        let worksheet = self
            .workbook
            .new_worksheet_with_constant_memory()
            .map_err(unwritable)?;
        Sheet::new(worksheet, name)
    }

    pub fn add(&mut self, sheet: Sheet) {
        self.names.push(sheet.name().to_lowercase());
        self.workbook.push_worksheet(sheet.into_worksheet());
    }

    /// Writes the xlsx file. The temporary files are already in the folder
    /// given to `new`; the caller removes it with them.
    pub fn save(&mut self, path: &Path) -> Result<(), EngineError> {
        self.workbook.save(path).map_err(unwritable)
    }

    fn free_name(&self, title: &str) -> String {
        let base = clean_name(title);
        let taken = |name: &str| self.names.contains(&name.to_lowercase());
        if !taken(&base) {
            return base;
        }
        (2..)
            .map(|n| {
                let suffix = format!(" ({n})");
                format!("{}{suffix}", fit(&base, NAME_MAX_UNITS - suffix.len()))
            })
            .find(|name| !taken(name))
            .unwrap_or(base)
    }
}

/// `title` with the characters Excel refuses in a name replaced by a dash,
/// cut to 31 units, and never empty.
fn clean_name(title: &str) -> String {
    let replaced: String = title
        .chars()
        .map(|c| {
            if NAME_FORBIDDEN.contains(&c) || c.is_control() {
                '-'
            } else {
                c
            }
        })
        .collect();
    // An apostrophe at either end, and "History", are refused as well.
    let trimmed = fit(replaced.trim(), NAME_MAX_UNITS);
    let trimmed = trimmed.trim_matches('\'').trim();
    if trimmed.is_empty() || trimmed.eq_ignore_ascii_case("history") {
        return "Sheet".to_owned();
    }
    trimmed.to_owned()
}

/// The longest start of `text` of at most `units` UTF-16 units.
fn fit(text: &str, units: usize) -> &str {
    let mut used = 0;
    for (index, ch) in text.char_indices() {
        used += ch.len_utf16();
        if used > units {
            return text.get(..index).unwrap_or_default();
        }
    }
    text
}
