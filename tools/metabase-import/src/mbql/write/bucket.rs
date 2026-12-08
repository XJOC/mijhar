//! A date grouped by day, month, quarter or year, as the first day of the
//! period (a `DATE`). The same text serves `SELECT`, `GROUP BY` and
//! `ORDER BY`.

use crate::mbql::ast::Unit;

pub(super) fn of(column: &str, unit: Unit) -> String {
    match unit {
        Unit::Day => format!("DATE({column})"),
        Unit::Month => format!("CAST(DATE_FORMAT({column}, '%Y-%m-01') AS DATE)"),
        Unit::Quarter => {
            format!("MAKEDATE(YEAR({column}), 1) + INTERVAL (QUARTER({column}) - 1) QUARTER")
        }
        Unit::Year => format!("MAKEDATE(YEAR({column}), 1)"),
    }
}
