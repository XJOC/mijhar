use bi_engine::executor::{Execution, Status};
use bi_engine::explorer::Page;
use serde_json::{Value, json};

pub(super) fn first() -> Value {
    json!([
        1,
        i32::MIN,
        "18446744073709551615",
        "-1234567890123456.7891",
        3.5,
        true,
        "abc",
        "مرحبا بالعالم",
        "2024-02-29",
        "2024-05-06T07:08:09",
        "2024-05-06T07:08:09",
        r#"{"a": [1, "ب"]}"#,
        165
    ])
}

pub(super) fn nulls() -> Value {
    json!([
        2, null, null, null, null, null, null, null, null, null, null, null, null
    ])
}

const CSV_HEADER: &str = "\u{feff}id,c_int,c_ubig,c_dec,c_double,c_bool,c_varchar,c_text,c_date,c_datetime,c_ts,c_json,c_bit\r\n";
pub(super) const CSV_FIRST: &str = concat!(
    "1,-2147483648,18446744073709551615,-1234567890123456.7891,3.5,true,abc,مرحبا بالعالم,",
    "2024-02-29,2024-05-06 07:08:09,2024-05-06 07:08:09,",
    r#""{""a"": [1, ""ب""]}",165"#,
    "\r\n",
);
pub(super) const CSV_NULL: &str = "2,,,,,,,,,,,,\r\n";

pub(super) fn body(execution: &Execution, rows: u64, truncated: bool) -> String {
    let expected = if truncated {
        Status::Truncated
    } else {
        Status::Ok
    };
    assert_eq!(execution.status, expected, "{:?}", execution.error);
    assert!(execution.error.is_none());
    assert_eq!(execution.rows, rows);
    let output = execution.output.as_ref().unwrap();
    assert_eq!(output.rows, rows);
    assert_eq!(output.truncated, truncated);
    String::from_utf8(output.chunks.concat()).unwrap()
}

pub(super) fn assert_json(page: &Page, columns: &[&str], rows: Value, more: bool, truncated: bool) {
    assert_eq!(page.has_next, more);
    let count = rows.as_array().unwrap().len() as u64;
    let text = body(&page.execution, count, truncated);
    let actual: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(
        actual,
        json!({"columns": columns, "rows": rows, "truncated": truncated})
    );
}

pub(super) fn assert_csv(csv: &Execution, rows: &[&str], truncated: bool) {
    assert_eq!(
        body(csv, rows.len() as u64, truncated),
        format!("{CSV_HEADER}{}", rows.concat())
    );
}
