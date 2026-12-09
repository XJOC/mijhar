//! Names, texts, columns and time periods as SQL. The browser's
//! `sqlText.ts` writes the same text, byte for byte.

use super::{Bucket, BuilderDef, ColumnRef, LastUnit};

/// Every name goes between backticks, so there is no list of reserved words.
/// A backtick inside a name is refused by `validate`, so nothing is doubled.
pub(super) fn quote_name(name: &str) -> String {
    format!("`{name}`")
}

/// A text value between quotes, with each quote doubled: the same under either
/// `NO_BACKSLASH_ESCAPES` setting, since `validate` refuses a backslash.
pub(super) fn quote_text(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

/// The expression of a computed column, as the person wrote it.
fn computed_expr<'a>(def: &'a BuilderDef, name: &str) -> &'a str {
    def.computed
        .iter()
        .find(|column| column.name == name)
        .map_or("", |column| column.expr.as_str())
}

/// A column where a whole value is wanted: a computed column goes between
/// parentheses.
pub(super) fn column_sql(def: &BuilderDef, column: &ColumnRef) -> String {
    match column {
        ColumnRef::Computed(computed) => format!("({})", computed_expr(def, &computed.computed)),
        ColumnRef::Table(column) => {
            format!("{}.{}", quote_name(&column.table), quote_name(&column.name))
        }
    }
}

/// A column inside an aggregate function, which already has its own
/// parentheses.
pub(super) fn measure_column_sql(def: &BuilderDef, column: &ColumnRef) -> String {
    match column {
        ColumnRef::Computed(computed) => computed_expr(def, &computed.computed).to_owned(),
        ColumnRef::Table(_) => column_sql(def, column),
    }
}

/// The first day of the period that holds `column`, as a `DATE` (the week
/// starts on Sunday).
pub(super) fn bucket_sql(bucket: Bucket, column: &str) -> String {
    match bucket {
        Bucket::Day => format!("DATE({column})"),
        Bucket::Week => format!("DATE({column}) - INTERVAL (DAYOFWEEK({column}) - 1) DAY"),
        Bucket::Month => format!("CAST(DATE_FORMAT({column}, '%Y-%m-01') AS DATE)"),
        Bucket::Quarter => {
            format!("MAKEDATE(YEAR({column}), 1) + INTERVAL (QUARTER({column}) - 1) QUARTER")
        }
        Bucket::Year => format!("MAKEDATE(YEAR({column}), 1)"),
    }
}

/// The first day of the current day, month, quarter or year, by the
/// database's clock.
pub(super) fn period_start_sql(unit: LastUnit) -> String {
    let bucket = match unit {
        LastUnit::Day => return "CURDATE()".to_owned(),
        LastUnit::Month => Bucket::Month,
        LastUnit::Quarter => Bucket::Quarter,
        LastUnit::Year => Bucket::Year,
    };
    bucket_sql(bucket, "CURDATE()")
}
