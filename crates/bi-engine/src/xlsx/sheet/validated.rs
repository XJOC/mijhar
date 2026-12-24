//! A validated result is useful only as a whole. Keep the ordinary
//! worksheet's conversions and disk backing, but fail on any cut.

use super::{Sheet, cut_to_cell};
use crate::EngineError;
use crate::limits::{Cell, Limits, Output};

pub struct ValidatedRows<'s>(&'s mut Sheet);

impl Sheet {
    /// Write a single checked result, with no partial sheet on success.
    /// The caller adds the sheet to its workbook only after this returns Ok.
    pub fn write_validated<'c>(
        &mut self,
        limits: Limits,
        columns: impl IntoIterator<Item = &'c str>,
        write: impl FnOnce(&mut ValidatedRows<'_>) -> Result<(), EngineError>,
    ) -> Result<Output, EngineError> {
        self.begin(limits, columns)?;
        write(&mut ValidatedRows(self))?;
        if self.truncated {
            return Err(EngineError::OutputTooSmall);
        }
        Ok(self.finish())
    }
}

impl ValidatedRows<'_> {
    /// Borrow the current row only. A shortened dimension could collapse
    /// two distinct members into the same Excel label.
    pub fn row<'c>(&mut self, cells: impl IntoIterator<Item = Cell<'c>>) -> bool {
        let sheet = &mut *self.0;
        if !sheet.begin_row() {
            return false;
        }
        for cell in cells {
            if let Cell::Text(text) = cell
                && cut_to_cell(text).len() != text.len()
            {
                sheet.overflow = true;
                break;
            }
            sheet.cell(cell);
        }
        sheet.end_row()
    }
}

#[cfg(test)]
mod tests {
    use crate::EngineError;
    use crate::limits::{Cell, Limits};
    use crate::xlsx::{Book, unzip};

    const LIMITS: Limits = Limits {
        max_rows: 2,
        max_bytes: 512,
    };

    #[test]
    fn checked_cells_keep_their_types_and_precision_in_the_saved_workbook() {
        let dir = tempfile::tempdir_in(".").unwrap();
        let mut book = Book::new(dir.path()).unwrap();
        let mut sheet = book.sheet("Orders").unwrap();
        let columns = ["__level", "__all", "city", "channel", "total"];
        let output = sheet
            .write_validated(LIMITS, columns, |rows| {
                assert!(rows.row([
                    Cell::Decimal("0"),
                    Cell::Decimal("1"),
                    Cell::Null,
                    Cell::Null,
                    Cell::Decimal("-1234567890123456.78"),
                ]));
                assert!(rows.row([
                    Cell::Decimal("1"),
                    Cell::Decimal("0"),
                    Cell::Text("=1+1"),
                    Cell::Text("001"),
                    Cell::Decimal("-12.50"),
                ]));
                Ok(())
            })
            .unwrap();
        assert_eq!(output.rows, 2);
        assert!(!output.truncated);
        assert!(output.chunks.is_empty());
        book.add(sheet);
        let file = dir.path().join("orders.xlsx");
        book.save(&file).unwrap();
        let xml = unzip::part(&std::fs::read(file).unwrap(), "xl/worksheets/sheet1.xml");
        assert!(xml.contains("<t>__level</t>"));
        assert!(xml.contains("<t>__all</t>"));
        assert!(xml.contains("<t>-1234567890123456.78</t>"));
        assert!(xml.contains(r#"<c r="E3"><v>-12.5</v></c>"#));
        assert!(xml.contains("<t>001</t>") && xml.contains("<t>=1+1</t>"));
        assert!(!xml.contains("<f>"));
        assert!(!xml.contains(r#"r="C2""#));
    }

    #[test]
    fn even_a_final_row_over_the_limit_fails_the_sheet() {
        let dir = tempfile::tempdir_in(".").unwrap();
        let mut book = Book::new(dir.path()).unwrap();
        for (max_rows, max_bytes) in [(1, 3), (2, 2)] {
            let mut sheet = book.sheet("Limited").unwrap();
            let limits = Limits {
                max_rows,
                max_bytes,
            };
            let output = sheet.write_validated(limits, ["a"], |rows| {
                assert!(rows.row([Cell::Int(1)]));
                assert!(!rows.row([Cell::Int(2)]));
                Ok(())
            });
            assert!(matches!(output, Err(EngineError::OutputTooSmall)));
            assert_eq!(sheet.bytes(), 2);
        }
    }

    #[test]
    fn a_member_name_cannot_be_silently_shortened_to_another_name() {
        let dir = tempfile::tempdir_in(".").unwrap();
        let mut book = Book::new(dir.path()).unwrap();
        let mut sheet = book.sheet("Names").unwrap();
        let limits = Limits {
            max_bytes: 100_000,
            ..LIMITS
        };
        let name = "🌐".repeat(16_383) + "a";
        let longer = format!("{name}b");
        let output = sheet.write_validated(limits, ["city"], |rows| {
            assert!(rows.row([Cell::Text(&name)]));
            assert!(!rows.row([Cell::Text(&longer)]));
            Ok(())
        });
        assert!(matches!(output, Err(EngineError::OutputTooSmall)));
    }
}
