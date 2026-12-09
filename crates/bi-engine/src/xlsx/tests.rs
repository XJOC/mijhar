#[cfg(any(feature = "live-db", feature = "live-postgres"))]
#[path = "live.rs"]
mod live;

use super::unzip::{part, parts};
use super::*;
use crate::limits::{Cell, Limits};

const ROOMY: Limits = Limits {
    max_rows: 1000,
    max_bytes: 1 << 20,
};

/// Saves `book` in a fresh folder and returns the file's bytes, after
/// checking that the folder holds the file and nothing else.
fn saved(mut book: Book, dir: &tempfile::TempDir) -> Vec<u8> {
    let path = dir.path().join("out.xlsx");
    book.save(&path).unwrap();
    drop(book);
    let left: Vec<_> = std::fs::read_dir(dir.path())
        .unwrap()
        .map(|e| e.unwrap().file_name())
        .collect();
    assert_eq!(left, ["out.xlsx"], "no temporary file is left behind");
    std::fs::read(path).unwrap()
}

/// A one-sheet workbook whose rows are `rows`, returned as its sheet XML.
fn sheet_xml(columns: &[&str], rows: &[Vec<Cell<'_>>]) -> String {
    let dir = tempfile::tempdir().unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    let mut sheet = book.sheet("Data").unwrap();
    sheet.begin(ROOMY, columns.iter().copied()).unwrap();
    for row in rows {
        assert!(sheet.begin_row());
        for cell in row {
            sheet.cell(*cell);
        }
        assert!(sheet.end_row());
    }
    sheet.finish();
    book.add(sheet);
    part(&saved(book, &dir), "xl/worksheets/sheet1.xml")
}

#[test]
fn the_file_is_a_zip_of_the_parts_excel_needs() {
    let dir = tempfile::tempdir().unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    let mut sheet = book.sheet("Data").unwrap();
    sheet.begin(ROOMY, ["a"]).unwrap();
    sheet.finish();
    book.add(sheet);
    let bytes = saved(book, &dir);
    assert!(bytes.starts_with(b"PK\x03\x04"));
    let names: Vec<_> = parts(&bytes).into_iter().map(|(n, _)| n).collect();
    for needed in [
        "[Content_Types].xml",
        "xl/workbook.xml",
        "xl/worksheets/sheet1.xml",
    ] {
        assert!(names.iter().any(|n| n == needed), "{needed} in {names:?}");
    }
}

#[test]
fn every_kind_of_value_is_the_cell_it_should_be() {
    let xml = sheet_xml(
        &["i", "u", "d", "f", "t", "b", "n"],
        &[vec![
            Cell::Int(-2_147_483_648),
            Cell::UInt(7),
            Cell::Decimal("12.50"),
            Cell::Float(0.25),
            Cell::Text("مبيعات الرياض"),
            Cell::Bool(true),
            Cell::Null,
        ]],
    );
    assert!(xml.contains(r#"<c r="A2"><v>-2147483648</v></c>"#), "{xml}");
    assert!(xml.contains(r#"<c r="B2"><v>7</v></c>"#));
    assert!(xml.contains(r#"<c r="C2"><v>12.5</v></c>"#));
    assert!(xml.contains(r#"<c r="D2"><v>0.25</v></c>"#));
    assert!(xml.contains("<t>مبيعات الرياض</t>"));
    assert!(xml.contains(r#"<c r="F2" t="b"><v>1</v></c>"#));
    assert!(!xml.contains(r#"r="G2""#), "a NULL is an empty cell");
}

#[test]
fn a_number_past_fifteen_digits_is_text_so_no_digit_is_lost() {
    let xml = sheet_xml(
        &["a", "b", "c", "d", "e"],
        &[vec![
            Cell::UInt(18_446_744_073_709_551_615),
            Cell::Int(-1_234_567_890_123_456),
            Cell::Decimal("-1234567890123456.7891"),
            Cell::Decimal("999999999999999"),
            Cell::Decimal("0.000000000000001"),
        ]],
    );
    assert!(xml.contains("<t>18446744073709551615</t>"));
    assert!(xml.contains("<t>-1234567890123456</t>"));
    assert!(xml.contains("<t>-1234567890123456.7891</t>"));
    // Fifteen digits still fit a double exactly.
    assert!(xml.contains(r#"<c r="D2"><v>999999999999999</v></c>"#));
    assert!(xml.contains(r#"<c r="E2"><v>0.000000000000001</v></c>"#));
}

#[test]
fn text_starting_with_an_equals_sign_stays_text() {
    let xml = sheet_xml(&["a"], &[vec![Cell::Text("=HYPERLINK(\"x\")")]]);
    assert!(xml.contains(r#"t="inlineStr""#));
    assert!(!xml.contains("<f>"), "no formula cell");
}

#[test]
fn dates_are_date_cells_with_their_format() {
    let xml = sheet_xml(
        &["d", "t", "bad"],
        &[vec![
            Cell::Date("2024-02-29"),
            Cell::DateTime("2024-02-29 07:08:09"),
            Cell::Date("0000-00-00"),
        ]],
    );
    // 2024-02-29 is serial 45351; the time of day is a fraction of it.
    assert!(xml.contains("<v>45351</v>"), "{xml}");
    assert!(xml.contains("<v>45351.2973263"), "{xml}");
    assert!(
        xml.contains("<t>0000-00-00</t>"),
        "a date Excel cannot hold stays text"
    );
    let styles = part(
        &{
            let dir = tempfile::tempdir().unwrap();
            let mut book = Book::new(dir.path()).unwrap();
            let mut sheet = book.sheet("Data").unwrap();
            sheet.begin(ROOMY, ["d"]).unwrap();
            assert!(sheet.begin_row());
            sheet.cell(Cell::Date("2024-02-29"));
            sheet.cell(Cell::DateTime("2024-02-29 07:08:09"));
            assert!(sheet.end_row());
            sheet.finish();
            book.add(sheet);
            saved(book, &dir)
        },
        "xl/styles.xml",
    );
    assert!(styles.contains(r#"formatCode="yyyy-mm-dd""#), "{styles}");
    assert!(styles.contains(r#"formatCode="yyyy-mm-dd hh:mm:ss""#));
}

#[test]
fn the_sheet_runs_right_to_left_with_a_bold_frozen_header() {
    let xml = sheet_xml(&["الاسم", "المبلغ"], &[vec![Cell::Text("س"), Cell::Int(1)]]);
    assert!(xml.contains(r#"rightToLeft="1""#), "{xml}");
    assert!(xml.contains(r#"<pane ySplit="1""#));
    assert!(xml.contains(r#"state="frozen""#));
    // The header cells carry the bold style, the data cells do not.
    assert!(xml.contains(r#"<c r="A1" s="1" t="inlineStr">"#), "{xml}");
    assert!(xml.contains(r#"<c r="A2" t="inlineStr">"#));
}

#[test]
fn a_column_is_as_wide_as_its_header_and_first_rows_up_to_forty() {
    let long = "x".repeat(100);
    let xml = sheet_xml(
        &["id", "name", "wide"],
        &[vec![
            Cell::Int(1),
            Cell::Text("a longer name here"),
            Cell::Text(&long),
        ]],
    );
    let widths: Vec<f64> = xml
        .split("<col ")
        .skip(1)
        .map(|c| {
            let at = c.find("width=\"").unwrap() + 7;
            c[at..].split('"').next().unwrap().parse().unwrap()
        })
        .collect();
    assert_eq!(widths.len(), 3);
    assert!(widths[0] < widths[1] && widths[1] < widths[2], "{widths:?}");
    // 40 characters plus the cell padding Excel adds.
    assert!(widths[2] < 42.0, "{widths:?}");
}

fn write_rows(limits: Limits, count: usize) -> (Sheet, Output) {
    let dir = Box::leak(Box::new(tempfile::tempdir().unwrap()));
    let mut book = Book::new(dir.path()).unwrap();
    let mut sheet = book.sheet("Data").unwrap();
    sheet.begin(limits, ["id", "name"]).unwrap();
    for i in 0..count {
        if !sheet.begin_row() {
            break;
        }
        sheet.cell(Cell::Int(i as i64));
        sheet.cell(Cell::Text("صف كامل"));
        if !sheet.end_row() {
            break;
        }
    }
    let output = sheet.finish();
    (sheet, output)
}

use crate::limits::Output;

#[test]
fn rows_over_max_rows_are_cut_and_exactly_max_rows_is_not() {
    let (_, cut) = write_rows(
        Limits {
            max_rows: 3,
            max_bytes: 1 << 20,
        },
        10,
    );
    assert!(cut.truncated);
    assert_eq!(cut.rows, 3);
    let (_, exact) = write_rows(
        Limits {
            max_rows: 3,
            max_bytes: 1 << 20,
        },
        3,
    );
    assert!(!exact.truncated);
    assert_eq!(exact.rows, 3);
}

#[test]
fn a_row_that_does_not_fit_is_dropped_whole() {
    // "id" and "name" take 6 bytes; a row is 1 digit and "صف كامل" (13 bytes).
    let (sheet, cut) = write_rows(
        Limits {
            max_rows: 1000,
            max_bytes: 6 + 14 * 2 + 5,
        },
        100,
    );
    assert!(cut.truncated);
    assert_eq!(cut.rows, 2);
    assert!(sheet.bytes() <= 6 + 14 * 2 + 5);
}

#[test]
fn a_sheet_cut_by_size_says_so_and_one_cut_by_rows_does_not() {
    let (by_rows, _) = write_rows(
        Limits {
            max_rows: 3,
            max_bytes: 1 << 20,
        },
        10,
    );
    assert!(!by_rows.is_full());
    let (by_bytes, _) = write_rows(
        Limits {
            max_rows: 1000,
            max_bytes: 40,
        },
        10,
    );
    assert!(by_bytes.is_full());
}

#[test]
fn column_names_over_the_limit_are_an_error() {
    let dir = tempfile::tempdir().unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    let mut sheet = book.sheet("Data").unwrap();
    let limits = Limits {
        max_rows: 10,
        max_bytes: 10,
    };
    assert_eq!(
        sheet.begin(limits, ["a_long_column_name"]),
        Err(EngineError::OutputTooSmall)
    );
}

#[test]
fn a_text_cell_over_excels_limit_is_cut_not_refused() {
    let big = "ب".repeat(40_000);
    let xml = sheet_xml(&["a"], &[vec![Cell::Text(&big), Cell::Text("after")]]);
    assert!(xml.contains("<t>after</t>"));
    let at = xml.find("<t>ب").unwrap();
    let cell = &xml[at..xml[at..].find("</t>").unwrap() + at];
    assert_eq!(cell.chars().filter(|c| *c == 'ب').count(), 32_767);
}

#[test]
fn sheet_names_are_valid_unique_and_at_most_31_characters() {
    let dir = tempfile::tempdir().unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    let mut name = |title: &str| {
        let sheet = book.sheet(title).unwrap();
        let name = sheet.name().to_owned();
        book.add(sheet);
        name
    };
    assert_eq!(name("Revenue"), "Revenue");
    assert_eq!(name("revenue"), "revenue (2)");
    assert_eq!(name("Revenue"), "Revenue (3)");
    assert_eq!(name("a[b]c:d*e?f/g\\h"), "a-b-c-d-e-f-g-h");
    assert_eq!(name(""), "Sheet");
    assert_eq!(name("'quoted'"), "quoted");
    assert_eq!(name("History"), "Sheet (2)");
    let long = "الإيرادات الشهرية حسب المدينة والمنتج";
    let first = name(long);
    assert!(first.encode_utf16().count() <= 31, "{first}");
    let second = name(long);
    assert!(
        second.encode_utf16().count() <= 31 && second.ends_with(" (2)"),
        "{second}"
    );
    assert_ne!(first, second);
}

#[test]
fn the_overview_is_the_first_sheet_and_the_cards_follow() {
    let dir = tempfile::tempdir().unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    book.start_overview("عن الملف").unwrap();
    let mut sheet = book.sheet("Revenue").unwrap();
    sheet.begin(ROOMY, ["a"]).unwrap();
    sheet.finish();
    book.add(sheet);
    book.write_overview(&Overview {
        title: "مبيعات الشهر".into(),
        facts: vec![("وقت التصدير".into(), "2026-12-09 10:00".into())],
        head: [
            "الورقة".into(),
            "التبويب".into(),
            "الصفوف".into(),
            "ملاحظة".into(),
        ],
        rows: vec![
            OverviewRow {
                sheet: "Revenue".into(),
                tab: "نظرة عامة".into(),
                rows: Some(12),
                note: String::new(),
            },
            OverviewRow {
                sheet: "Broken".into(),
                tab: "-".into(),
                rows: None,
                note: "فشلت".into(),
            },
        ],
        footnote: "بطاقتان لا تُصدَّران".into(),
    })
    .unwrap();
    let bytes = saved(book, &dir);
    let workbook = part(&bytes, "xl/workbook.xml");
    let overview_at = workbook.find("عن الملف").unwrap();
    let revenue_at = workbook.find("Revenue").unwrap();
    assert!(overview_at < revenue_at, "{workbook}");
    let first = part(&bytes, "xl/worksheets/sheet1.xml");
    assert!(first.contains("rightToLeft"));
    let strings = part(&bytes, "xl/sharedStrings.xml");
    for expected in ["مبيعات الشهر", "وقت التصدير", "فشلت", "بطاقتان لا تُصدَّران"]
    {
        assert!(strings.contains(expected), "{expected}");
    }
    assert!(first.contains("<v>12</v>"));
}
