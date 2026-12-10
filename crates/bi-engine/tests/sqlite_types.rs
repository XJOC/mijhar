//! Every kind of value a SQLite file holds, read through the whole engine
//! path: the template, the guard, the read and the writer.

#[cfg(test)]
mod sqlite_support;

use bi_engine::executor::{Format, Query, Status, execute_sheet};
use bi_engine::limits::QueryLimiter;
use bi_engine::source::Sources;
use bi_engine::xlsx::Book;
use serde_json::{Value, json};
use sqlite_support::{body, json_of, run, sales};

#[tokio::test]
async fn every_storage_class_and_declared_type_end_to_end() {
    let value = json_of(&run("SELECT * FROM types ORDER BY id", Format::Json).await);
    assert_eq!(
        value["columns"],
        json!([
            "id",
            "c_int",
            "c_real",
            "c_text",
            "c_blob",
            "c_null",
            "c_date",
            "c_datetime",
            "c_ts",
            "c_bool",
            "c_tiny",
            "c_any",
            "c_dec",
            "c_sized"
        ])
    );
    assert_eq!(
        value["rows"][0],
        json!([
            1,
            // Past 2^53 an integer is its digits as text, so the page shows
            // what the file holds.
            "-9223372036854775807",
            3.5,
            "مرحبا بالعالم",
            "\\x00deadbeef",
            null,
            "2024-02-29",
            "2024-05-06T07:08:09",
            "2024-05-06T07:08:09.5",
            true,
            1,
            "free",
            12.5,
            // `datetime(3)` is a type `sqlx` does not name: stored text.
            "2024-05-06 07:08:09"
        ])
    );
    // A NULL of every type is a JSON null.
    let nulls = value["rows"][1].as_array().unwrap();
    assert_eq!(nulls[0], 2);
    assert!(nulls[1..].iter().all(Value::is_null), "{nulls:?}");
}

#[tokio::test]
async fn a_value_that_is_not_what_its_column_declares_is_written_as_stored() {
    let value = json_of(
        &run(
            "SELECT * FROM types WHERE id IN (3, 4) ORDER BY id",
            Format::Json,
        )
        .await,
    );
    assert_eq!(
        value["rows"][0],
        json!([
            3,
            "9223372036854775807",
            // `9e999` is infinity, which JSON cannot hold.
            null,
            // Bytes that are not UTF-8 are read with a replacement character.
            "\u{fffd}a",
            // An empty blob is an empty hex string.
            "\\x",
            "x",
            // Not a date, a zone suffix, a day that does not exist, and a
            // boolean that is neither 0 nor 1.
            "not a date",
            "2024-05-06T07:08:09Z",
            "2024-02-30 07:08:09",
            2,
            0,
            7,
            0.1,
            "2024-05-06 07:08:09"
        ])
    );
    assert_eq!(
        value["rows"][1],
        json!([
            4,
            "9007199254740993",
            null,
            "",
            "\\xff",
            null,
            // A date column holding a date and a time keeps both.
            "2024-05-06 07:08:09",
            // No seconds is still a time.
            "2024-05-06T07:08",
            null,
            false,
            5,
            "\\x0a",
            1,
            null
        ])
    );
}

#[tokio::test]
async fn csv_spells_a_time_with_a_space_and_a_boolean_as_a_word() {
    let sql = "SELECT c_datetime, c_ts, c_date, c_bool, c_blob FROM types WHERE id = 1";
    let execution = run(sql, Format::Csv).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    let text = body(&execution);
    assert!(
        text.contains("2024-05-06 07:08:09,2024-05-06 07:08:09.5,2024-02-29,"),
        "{text}"
    );
    assert!(text.contains("\\x00deadbeef"), "{text}");
}

#[tokio::test]
async fn a_computed_column_has_no_declared_type_and_keeps_its_storage() {
    let sql = "SELECT 1 + 1 AS i, 1.5 * 2 AS r, 'a' || 'b' AS t, x'0102' AS b, NULL AS n, \
               date('2024-02-29') AS d, datetime('2024-05-06 07:08:09') AS dt, \
               typeof(c_bool) AS ty, c_bool FROM types WHERE id = 1";
    let value = json_of(&run(sql, Format::Json).await);
    assert_eq!(
        value["rows"][0],
        json!([
            2,
            3,
            "ab",
            "\\x0102",
            null,
            "2024-02-29",
            "2024-05-06 07:08:09",
            "integer",
            true
        ])
    );
}

#[tokio::test]
async fn a_boolean_survives_a_view_and_a_subquery_only_where_sqlite_carries_its_type() {
    // A view column that is a table column keeps the declared type.
    let value = json_of(&run("SELECT paid FROM orders ORDER BY id LIMIT 2", Format::Json).await);
    assert_eq!(value["rows"], json!([[true], [false]]));
    // An expression has none, so the 0 or 1 is a number.
    let value = json_of(
        &run(
            "SELECT paid + 0 AS paid FROM orders ORDER BY id LIMIT 2",
            Format::Json,
        )
        .await,
    );
    assert_eq!(value["rows"], json!([[1], [0]]));
}

#[tokio::test]
async fn numbers_arrive_exact_or_as_digits() {
    let sql = "SELECT 9007199254740991 AS safe, 9007199254740992 AS past, \
               -9223372036854775808 AS min, 0.1 + 0.2 AS sum, 1e300 AS big, 9e999 AS inf";
    let value = json_of(&run(sql, Format::Json).await);
    assert_eq!(
        value["rows"][0],
        json!([
            9_007_199_254_740_991_i64,
            "9007199254740992",
            "-9223372036854775808",
            0.300_000_000_000_000_04,
            1e300,
            null
        ])
    );
}

#[tokio::test]
async fn text_that_looks_like_a_template_or_a_marker_is_text() {
    // Nothing here is a variable or a bind marker: the quotes keep them out.
    let sql = "SELECT '{{x}}' AS a, '[[ ]]' AS b, '?' AS c, \"it's\" AS d FROM customers LIMIT 1";
    let execution = run(sql, Format::Json).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    let value = json_of(&execution);
    assert_eq!(value["rows"][0][0], "{{x}}");
    assert_eq!(value["rows"][0][1], "[[ ]]");
}

#[tokio::test]
async fn an_excel_sheet_takes_the_same_cells() {
    let dir = tempfile::tempdir().unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    let mut sheet = book.sheet("types").unwrap();
    let query = Query {
        sql: "SELECT * FROM types ORDER BY id",
        vars: &[],
        format: Format::Json,
    };
    let limiter = QueryLimiter::new(4);
    let execution = execute_sheet(&Sources::new(), &limiter, &sales(1), &query, &mut sheet).await;
    assert_eq!(execution.status, Status::Ok, "{:?}", execution.error);
    assert_eq!(execution.rows, 4);
    book.add(sheet);
    let file = dir.path().join("types.xlsx");
    book.save(&file).unwrap();
    // A workbook is a zip archive.
    assert!(std::fs::read(&file).unwrap().starts_with(b"PK"));
}
