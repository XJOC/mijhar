pub(super) const TABLE: &str = "SELECT TABLE_SCHEMA,TABLE_NAME,TABLE_TYPE,ENGINE
    FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND TEMPORARY='N' LIMIT 2";

// MariaDB reports its JSON alias as longtext and exposes IS_GENERATED separately.
pub(super) const COLUMNS: &str = "SELECT TABLE_SCHEMA,TABLE_NAME,CAST(ORDINAL_POSITION AS UNSIGNED),
    COLUMN_NAME,DATA_TYPE,COLUMN_TYPE,IS_NULLABLE,COLUMN_KEY,EXTRA,GENERATION_EXPRESSION,IS_GENERATED
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=?
    ORDER BY ORDINAL_POSITION LIMIT 20001";

pub(super) fn ordinary(extra: &str, expression: Option<&str>, generated: Option<&str>) -> bool {
    generated == Some("NEVER")
        && expression.is_none_or(str::is_empty)
        && matches!(extra, "" | "auto_increment")
}
