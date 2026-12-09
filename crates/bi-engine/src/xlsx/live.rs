//! Cells as the databases give them, through the whole query path into a
//! sheet. `just test-db` runs these with MIJHAR_TEST_URL on the reader user.

use std::time::Duration;

use super::Book;
use super::unzip::part;
use crate::executor::{Format, Query, Status, execute_sheet};
use crate::limits::{Limits, QueryLimiter};
use crate::source::{Connection, ProjectSource, SourceKind, Sources};

fn project(kind: SourceKind, db_name: &str) -> ProjectSource {
    ProjectSource {
        id: 1,
        kind,
        connection: Connection::EnvUrl("MIJHAR_TEST_URL".to_owned()),
        db_name: db_name.to_owned(),
        max_connections: 1,
        limits: Limits {
            max_rows: 5000,
            max_bytes: 1 << 20,
        },
        query_timeout: Duration::from_secs(10),
    }
}

/// The XML of the one sheet a query makes, and how the read ended.
async fn sheet_of(project: &ProjectSource, sql: &str) -> (String, Status) {
    let dir = tempfile::tempdir().unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    let mut sheet = book.sheet("Data").unwrap();
    let query = Query {
        sql,
        vars: &[],
        format: Format::Csv,
    };
    let execution = execute_sheet(
        &Sources::new(),
        &QueryLimiter::new(4),
        project,
        &query,
        &mut sheet,
    )
    .await;
    assert!(execution.error.is_none(), "{:?}", execution.error);
    book.add(sheet);
    let path = dir.path().join("out.xlsx");
    book.save(&path).unwrap();
    let bytes = std::fs::read(path).unwrap();
    (part(&bytes, "xl/worksheets/sheet1.xml"), execution.status)
}

#[cfg(feature = "live-db")]
mod mysql {
    use super::*;

    fn mysql() -> ProjectSource {
        project(SourceKind::MySql, "mijhar_test")
    }

    #[tokio::test]
    async fn every_common_type_becomes_the_cell_it_should() {
        let (xml, status) = sheet_of(&mysql(), "SELECT * FROM types ORDER BY id").await;
        assert_eq!(status, Status::Ok);
        let expected = [
            r#"<c r="A2"><v>1</v></c>"#,
            r#"<c r="B2"><v>-2147483648</v></c>"#,
            // BIGINT UNSIGNED and DECIMAL past 15 digits keep every digit.
            r#"<c r="C2" t="inlineStr"><is><t>18446744073709551615</t></is></c>"#,
            r#"<c r="D2" t="inlineStr"><is><t>-1234567890123456.7891</t></is></c>"#,
            r#"<c r="E2"><v>3.5</v></c>"#,
            r#"<c r="F2" t="b"><v>1</v></c>"#,
            r#"<c r="G2" t="inlineStr"><is><t>abc</t></is></c>"#,
            r#"<c r="H2" t="inlineStr"><is><t>مرحبا بالعالم</t></is></c>"#,
            // 2024-02-29, 2024-05-06 07:08:09 twice (DATETIME and TIMESTAMP).
            r#"<c r="I2" s="2"><v>45351</v></c>"#,
            r#"<c r="J2" s="3"><v>45418.2973"#,
            r#"<c r="K2" s="3"><v>45418.2973"#,
            r#"<c r="L2" t="inlineStr"><is><t>{"a": [1, "ب"]}</t></is></c>"#,
            r#"<c r="M2"><v>165</v></c>"#,
        ];
        for cell in expected {
            assert!(xml.contains(cell), "{cell} in {xml}");
        }
        // The second row is NULL but for its key: empty cells are not written.
        assert!(xml.contains(r#"<c r="A3"><v>2</v></c>"#));
        for column in ["B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M"] {
            assert!(
                !xml.contains(&format!(r#"r="{column}3""#)),
                "{column}3 in {xml}"
            );
        }
    }

    #[tokio::test]
    async fn a_cut_read_is_a_whole_sheet_marked_cut() {
        let mut limited = mysql();
        limited.limits.max_rows = 10;
        let (xml, status) = sheet_of(&limited, "SELECT n FROM numbers ORDER BY n").await;
        assert_eq!(status, Status::Truncated);
        assert!(xml.contains(r#"<c r="A11"><v>10</v></c>"#));
        assert!(!xml.contains(r#"r="A12""#));
    }
}

#[cfg(feature = "live-postgres")]
mod postgres {
    use super::*;

    #[tokio::test]
    async fn dates_numbers_and_text_become_cells() {
        let project = project(SourceKind::Postgres, "shop");
        let (xml, status) = sheet_of(&project, "SELECT * FROM types ORDER BY id").await;
        assert_eq!(status, Status::Ok);
        for cell in [
            // numeric(20,4) keeps its digits as text; bigint past 15 digits too.
            r#"<t>-1234567890123456.7891</t>"#,
            r#"<t>9223372036854775807</t>"#,
            // date and timestamp are date cells.
            r#"s="2"><v>45351</v>"#,
            r#"s="3"><v>45418.2973"#,
            // timestamptz carries a zone, which a date cell cannot, so it is text.
            r#"<t>2024-05-06 04:08:09+00</t>"#,
            r#"t="b"><v>1</v>"#,
            r#"<t>مرحبا بالعالم</t>"#,
        ] {
            assert!(xml.contains(cell), "{cell} in {xml}");
        }
    }
}
