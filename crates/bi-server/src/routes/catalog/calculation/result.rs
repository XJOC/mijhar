use bi_engine::limits::Output;
use bi_store::decimal::Decimal;

use crate::error::AppError;
use crate::query::scan::{self, Cell, Handlers};

#[derive(Default)]
pub(crate) struct Amounts {
    pub(crate) before: Option<String>,
    pub(crate) after: Option<String>,
    pub(crate) delta: Option<String>,
}

pub(super) fn read(output: &Output, paired: bool) -> Result<Amounts, AppError> {
    if output.truncated || output.rows > 1 {
        return Err(AppError::Conflict);
    }
    let expected: &[&str] = if paired {
        &["before_net_sales", "net_sales"]
    } else {
        &["net_sales"]
    };
    let mut columns_seen = false;
    let mut row = None;
    let handlers = Handlers {
        on_columns: |names: Vec<String>| {
            if columns_seen || names != expected {
                return Err(());
            }
            columns_seen = true;
            Ok(())
        },
        on_row: |cells: Vec<Cell>| {
            if row.is_some() || cells.len() != expected.len() {
                return Err(());
            }
            row = Some(amounts(&cells)?);
            Ok(())
        },
    };
    let cut = scan::scan(&output.chunks, handlers);
    if cut != Some(false) || !columns_seen || u64::from(row.is_some()) != output.rows {
        return Err(AppError::Conflict);
    }
    Ok(row.unwrap_or_default())
}

fn amounts(cells: &[Cell]) -> Result<Amounts, ()> {
    // MySQL and MariaDB return SUM over exact inputs as DECIMAL. The engine
    // writes that as text. A JSON float could already have lost digits.
    let (before, after) = match cells {
        [Cell::Text(after)] => (None, after),
        [Cell::Text(before), Cell::Text(after)] => (Some(before), after),
        _ => return Err(()),
    };
    let proposed = Decimal::parse(after).ok_or(())?;
    let delta = if let Some(current) = before {
        let current = Decimal::parse(current).ok_or(())?;
        Some(proposed.plus(&current.negated()).to_string())
    } else {
        None
    };
    Ok(Amounts {
        before: before.cloned(),
        after: Some(after.clone()),
        delta,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn output(rows: &str, count: u64) -> Output {
        let json = format!(
            r#"{{"columns":["before_net_sales","net_sales"],"rows":{rows},"truncated":false}}"#
        );
        Output {
            rows: count,
            truncated: false,
            chunks: json.as_bytes().chunks(7).map(<[u8]>::to_vec).collect(),
        }
    }

    #[test]
    fn delta_is_exact_across_chunk_boundaries_and_beyond_javascript_precision() {
        let row = output(r#"[["9007199254740993.01","9007199254740992.999"]]"#, 1);
        let amounts = read(&row, true).unwrap();
        assert_eq!(amounts.before.as_deref(), Some("9007199254740993.01"));
        assert_eq!(amounts.after.as_deref(), Some("9007199254740992.999"));
        assert_eq!(amounts.delta.as_deref(), Some("-0.011"));
        let row = output(r#"[["-0.20","0.00"]]"#, 1);
        let amounts = read(&row, true).unwrap();
        assert_eq!(amounts.after.as_deref(), Some("0.00"));
        assert_eq!(amounts.delta.as_deref(), Some("0.2"));
    }

    #[test]
    fn an_empty_scope_is_distinct_from_incomplete_or_untrustworthy_results() {
        let empty = read(&output("[]", 0), true).unwrap();
        assert_eq!((empty.before, empty.after, empty.delta), (None, None, None));
        for rows in [
            r#"[["1",null]]"#,
            r#"[[null,"1"]]"#,
            r#"[["1"]]"#,
            r#"[["1",true]]"#,
            r#"[["1","2e3"]]"#,
            r#"[["1","2"],["2","3"]]"#,
        ] {
            assert!(read(&output(rows, 1), true).is_err());
        }
        let mut cut = output("[]", 0);
        cut.truncated = true;
        assert!(read(&cut, true).is_err());
        assert!(read(&output("[]", 1), true).is_err());
        assert!(read(&output("[]", 0), false).is_err());
    }

    #[test]
    fn first_publication_and_card_reads_have_no_comparison_column() {
        let mut output = Output {
            chunks: vec![br#"{"columns":["net_sales"],"rows":[["0"]],"truncated":false}"#.to_vec()],
            rows: 1,
            truncated: false,
        };
        let amounts = read(&output, false).unwrap();
        assert_eq!(amounts.after.as_deref(), Some("0"));
        assert_eq!((amounts.before, amounts.delta), (None, None));
        assert!(read(&output, true).is_err());
        let null = br#"{"columns":["net_sales"],"rows":[[null]],"truncated":false}"#;
        output.chunks = vec![null.to_vec()];
        assert!(read(&output, false).is_err());
    }
}
