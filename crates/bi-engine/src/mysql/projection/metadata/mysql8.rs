pub(super) const TABLE: &str = "SELECT TABLE_SCHEMA,TABLE_NAME,TABLE_TYPE,ENGINE
    FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=? LIMIT 2";

// MySQL has no IS_GENERATED. A default expression does not generate a column.
pub(super) const COLUMNS: &str =
    "SELECT TABLE_SCHEMA,TABLE_NAME,CAST(ORDINAL_POSITION AS UNSIGNED),
    COLUMN_NAME,DATA_TYPE,COLUMN_TYPE,IS_NULLABLE,COLUMN_KEY,EXTRA,GENERATION_EXPRESSION
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=?
    ORDER BY ORDINAL_POSITION LIMIT 20001";

pub(super) fn ordinary(extra: &str, expression: Option<&str>) -> bool {
    expression == Some("") && matches!(extra, "" | "auto_increment" | "DEFAULT_GENERATED")
}
