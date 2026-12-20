//! Read only one row at a time. Even a match on the first row cannot prove
//! membership until the shape and the cut flag of the whole list are known.

use std::cell::Cell;
use std::collections::HashSet;

use bi_engine::limits::Limits;
use bi_store::filter_defaults::MAX_DEFAULT_VALUES;

use crate::error::AppError;
use crate::query::scan::{self, Cell as Value, Handlers};
use crate::routes::input::{not_blank, require};

pub(super) type Columns<'a> = (&'a str, Option<&'a str>);

pub(super) fn inspect<B: AsRef<[u8]>>(
    chunks: &[B],
    limits: Limits,
    linked: Option<Columns<'_>>,
    wanted: &[String],
    cut: bool,
) -> Result<(), AppError> {
    require(chunks.iter().map(|c| c.as_ref().len()).sum::<usize>() <= limits.max_bytes)?;
    require(wanted.len() <= MAX_DEFAULT_VALUES && (!cut || wanted.is_empty()))?;
    let mut missing: HashSet<&str> = wanted.iter().map(String::as_str).collect();
    let width = Cell::new(0);
    let mut rows = 0;
    let result = scan::scan(
        chunks,
        Handlers {
            on_columns: |names: Vec<String>| {
                if width.get() != 0 || !matches!(names.len(), 1 | 2) {
                    return Err(());
                }
                if let Some((key, label)) = linked
                    && (names[0] != key || names.get(1).map(String::as_str) != label)
                {
                    return Err(());
                }
                width.set(names.len());
                Ok(())
            },
            on_row: |row: Vec<Value>| {
                rows += 1;
                if rows > limits.max_rows || row.len() != width.get() {
                    return Err(());
                }
                if linked.is_some()
                    && row
                        .iter()
                        .any(|v| !matches!(v, Value::Text(_) | Value::Null))
                {
                    return Err(());
                }
                let key = match row.first().ok_or(())? {
                    Value::Null => return Ok(()),
                    Value::Text(s) | Value::Number(s) => s.as_str(),
                    Value::Bool(true) => "1",
                    Value::Bool(false) => "0",
                };
                if not_blank(key) {
                    missing.remove(key);
                }
                Ok(())
            },
        },
    );
    require(result == Some(cut) && width.get() != 0 && missing.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: Limits = Limits {
        max_rows: 1000,
        max_bytes: 256 * 1024,
    };

    #[test]
    fn labels_blank_keys_and_cut_or_malformed_results_are_not_evidence() {
        let columns = Some(("key", Some("label")));
        let read = |body: &str, value: &str| {
            let chunks: Vec<_> = body.as_bytes().chunks(7).collect();
            inspect(&chunks, PAGE, columns, &[value.into()], false)
        };
        let body = r#"{"columns":["key","label"],"rows":[[null,"a"],[" ","b"],["shared","الميناء"],["shared","old"]],"truncated":false}"#;
        read(body, "shared").unwrap();
        for key in [" ", "old", "الميناء", "share", "Shared", "a"] {
            assert!(read(body, key).is_err());
        }
        for bad in [
            body.replace("false", "true"),
            body.replace("\"label\"", "\"label\",\"third\""),
            body.replace("\"old\"", "42"),
            body.replace(",\"old\"", ""),
            body.replace("\"key\"", "\"other\""),
            body.replace("false}", "false"),
        ] {
            assert!(read(&bad, "shared").is_err());
        }
    }

    #[test]
    fn independent_values_follow_the_clients_scalar_conversion_and_source_limits() {
        let body = [r#"{"columns":["all"],"rows":[[true],[false],[12]],"truncated":false}"#];
        let keys = ["1", "0", "12"].map(String::from);
        inspect(&body, PAGE, None, &keys, false).unwrap();
        for tight in [
            Limits {
                max_rows: 2,
                ..PAGE
            },
            Limits {
                max_bytes: 32,
                ..PAGE
            },
        ] {
            assert!(inspect(&body, tight, None, &keys, false).is_err());
        }
    }
}
