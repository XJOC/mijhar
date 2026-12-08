//! What the rewritten condition calls a Field Filter's column. Metabase
//! names it by its real table, which MySQL refuses once the question gave
//! that table an alias, so the alias is used where there is one.

use super::FieldFilterSkip;
use crate::sql_scan;
use crate::tags::{Column, Tag};

/// A column as the condition writes it.
pub(super) struct Reference {
    pub(super) text: String,
    /// Named by an alias instead of the real table.
    pub(super) aliased: bool,
}

/// The alias saved on the variable comes first, written as it is. Without
/// one, the table goes by the single name the question reads it under.
pub(super) fn reference(
    sql: &str,
    tag: &Tag,
    column: &Column,
) -> Result<Reference, FieldFilterSkip> {
    let given = tag.alias.as_deref().map(str::trim).unwrap_or_default();
    if !given.is_empty() {
        if !is_column_name(given) {
            return Err(FieldFilterSkip::BadAlias);
        }
        return Ok(Reference {
            text: given.to_owned(),
            aliased: true,
        });
    }
    let mut names = sql_scan::table_aliases(sql, &column.table);
    names.sort_unstable();
    names.dedup();
    let (qualifier, aliased) = match names.as_slice() {
        [] | [None] => (column.table.as_str(), false),
        [Some(alias)] => (*alias, true),
        _ => return Err(FieldFilterSkip::SeveralNames),
    };
    if qualifier.contains('`') || column.name.contains('`') {
        return Err(FieldFilterSkip::Backtick);
    }
    Ok(Reference {
        text: format!("`{qualifier}`.`{}`", column.name),
        aliased,
    })
}

/// One name or two with a dot between them, and nothing else: the text
/// goes into the SQL unchanged.
fn is_column_name(text: &str) -> bool {
    let mut parts = text.split('.');
    let (first, second, rest) = (parts.next(), parts.next(), parts.next());
    rest.is_none() && first.is_some_and(is_name) && second.is_none_or(is_name)
}

fn is_name(part: &str) -> bool {
    let plain = |s: &str| {
        s.chars()
            .all(|c| c.is_alphanumeric() || c == '_' || c == '$')
    };
    let quoted = part
        .strip_prefix('`')
        .and_then(|rest| rest.strip_suffix('`'));
    match quoted {
        Some(inner) => !inner.is_empty() && !inner.contains('`'),
        None => !part.is_empty() && plain(part),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::condition::tests::run;
    use super::super::tests::{created, on, skip, tags};
    use super::super::*;
    use crate::tags::Column;

    /// A value for every variable the three widgets make.
    const FILLED: [(&str, &[&str]); 3] = [
        ("created", &["2024-02-10"]),
        ("created_from", &["2024-01-01"]),
        ("created_to", &["2024-01-31"]),
    ];

    /// The rewritten SQL of a date range on `orders.created_at`, after the
    /// engine's template and guard took it filled and empty.
    fn range(sql: &str) -> String {
        accepted(sql, &created("date/range"))
    }

    fn accepted(sql: &str, tags: &BTreeMap<String, Tag>) -> String {
        let out = rewrite(sql, tags).unwrap();
        run(&out.sql, &out.variables, &FILLED);
        run(&out.sql, &out.variables, &[]);
        out.sql.into_owned()
    }

    /// A date range whose variable carries Metabase's alias option.
    fn with_alias(alias: &str) -> BTreeMap<String, Tag> {
        widget_with_alias("date/range", alias)
    }

    fn widget_with_alias(widget: &str, alias: &str) -> BTreeMap<String, Tag> {
        let created = json!({"created": {"type": "dimension", "display-name": "Created",
            "widget-type": widget, "dimension": ["field", 31, null], "alias": alias}});
        on(tags(created), "created", "created_at")
    }

    const BY_ALIAS: &str = "`o`.`created_at` >= {{created_from}}";
    const BY_TABLE: &str = "`orders`.`created_at` >= {{created_from}}";

    #[test]
    fn each_shape_of_a_table_alias_names_the_column() {
        for from in [
            "orders o",
            "orders AS o",
            "orders as o",
            "`orders` `o`",
            "`orders` AS `o`",
            "shop.orders o",
            "`shop`.`orders` AS o",
            "orders\n  o",
            "ORDERS o",
        ] {
            let sql = format!("SELECT COUNT(*) FROM {from} WHERE {{{{created}}}}");
            let out = range(&sql);
            assert!(out.contains(BY_ALIAS), "{out}");
            assert!(!out.contains("`orders`.`created_at`"), "{out}");
        }
    }

    #[test]
    fn an_alias_in_a_join_or_a_list_names_the_column() {
        for sql in [
            "SELECT 1 FROM customers c JOIN orders o ON o.customer_id = c.id WHERE {{created}}",
            "SELECT 1 FROM customers c LEFT JOIN orders AS o ON o.customer_id = c.id \
             WHERE {{created}}",
            "SELECT 1 FROM customers c, orders o WHERE o.customer_id = c.id AND {{created}}",
            "SELECT 1 FROM (SELECT id FROM orders o WHERE {{created}}) t",
        ] {
            let out = range(sql);
            assert!(out.contains(BY_ALIAS), "{out}");
        }
    }

    #[test]
    fn a_keyword_after_the_table_is_no_alias() {
        for sql in [
            "SELECT 1 FROM orders WHERE {{created}}",
            "SELECT 1 FROM orders JOIN customers c ON c.id = orders.customer_id WHERE {{created}}",
            "SELECT 1 FROM orders LEFT JOIN customers c ON c.id = orders.customer_id \
             WHERE {{created}}",
            "SELECT 1 FROM orders INNER JOIN customers c USING (customer_id) WHERE {{created}}",
            "SELECT 1 FROM orders CROSS JOIN customers c WHERE {{created}}",
            "SELECT 1 FROM customers c JOIN orders ON orders.customer_id = c.id WHERE {{created}}",
            "SELECT 1 FROM customers c JOIN orders USING (customer_id) WHERE {{created}}",
            "SELECT id FROM orders GROUP BY id HAVING {{created}}",
            "SELECT id FROM t WHERE {{created}} AND id IN (SELECT id FROM orders ORDER BY id)",
            "SELECT id FROM t WHERE {{created}} AND id IN (SELECT id FROM orders LIMIT 5)",
            "SELECT id FROM t WHERE {{created}} UNION SELECT id FROM orders UNION SELECT 1",
            "SELECT id FROM t WHERE {{created}} AND id IN (SELECT id FROM orders)",
            "SELECT id FROM orders [[WHERE {{created}}]]",
        ] {
            let out = range(sql);
            assert!(out.contains(BY_TABLE), "{out}");
        }
    }

    #[test]
    fn a_table_the_query_does_not_name_keeps_its_own_name() {
        let out = range("SELECT 1 FROM recent_orders o WHERE {{created}}");
        assert!(out.contains(BY_TABLE), "{out}");
    }

    #[test]
    fn a_table_in_a_string_or_a_comment_is_not_counted() {
        let sql = "SELECT 'FROM orders x' AS note FROM orders o -- FROM orders y\n\
                   WHERE {{created}} /* JOIN orders z */ # FROM orders w";
        let out = range(sql);
        assert!(out.contains(BY_ALIAS), "{out}");

        let out = range("SELECT 'FROM orders o' AS note FROM orders WHERE {{created}}");
        assert!(out.contains(BY_TABLE), "{out}");
    }

    #[test]
    fn from_inside_a_function_reads_no_table() {
        let sql = "SELECT EXTRACT(YEAR FROM orders) AS y, TRIM(LEADING '0' FROM orders) \
                   FROM orders o WHERE {{created}}";
        let out = range(sql);
        assert!(out.contains(BY_ALIAS), "{out}");
    }

    #[test]
    fn the_same_alias_twice_is_one_name() {
        let sql = "SELECT 1 FROM orders o WHERE {{created}} \
                   UNION SELECT 2 FROM orders o WHERE {{created}}";
        let out = range(sql);
        assert_eq!(out.matches(BY_ALIAS).count(), 2, "{out}");
    }

    #[test]
    fn a_table_read_under_two_names_is_refused() {
        for sql in [
            "SELECT 1 FROM orders a JOIN orders b ON b.parent_id = a.id WHERE {{created}}",
            "SELECT 1 FROM orders WHERE {{created}} UNION SELECT 2 FROM orders o",
            "SELECT 1 FROM orders a WHERE 1=1 [[AND {{created}}]] UNION SELECT 2 FROM orders b",
        ] {
            let reason = skip(sql, &created("date/range"));
            assert_eq!(reason, FieldFilterSkip::SeveralNames, "{sql}");
        }
    }

    #[test]
    fn the_alias_of_the_export_is_written_as_it_is() {
        let twice = "SELECT 1 FROM orders a JOIN orders b ON b.parent_id = a.id WHERE {{created}}";
        let out = accepted(twice, &with_alias("b.created_at"));
        assert!(out.contains("b.created_at >= {{created_from}}"), "{out}");
        assert!(out.contains("b.created_at < {{created_to}}"), "{out}");

        // It wins over the alias the query gives the table.
        let once = "SELECT 1 FROM orders o WHERE {{created}}";
        for (alias, written) in [
            ("x.created_at", "x.created_at >="),
            ("`o`.`created_at`", "`o`.`created_at` >="),
            ("created_at", "(1 = 1 [[AND created_at >="),
            ("  o.created_at ", "[[AND o.created_at >="),
        ] {
            let out = rewrite(once, &with_alias(alias)).unwrap();
            assert!(out.sql.contains(written), "{}", out.sql);
            assert!(!out.sql.contains("orders`."), "{}", out.sql);
        }

        // A blank one is no alias.
        let out = accepted(once, &with_alias(" "));
        assert!(out.contains(BY_ALIAS), "{out}");
    }

    #[test]
    fn an_export_alias_that_is_not_a_name_is_refused() {
        let sql = "SELECT 1 FROM orders o WHERE {{created}}";
        for alias in [
            "a.b.created_at",
            "o.",
            ".created_at",
            "DATE(o.created_at)",
            "o.created_at OR 1 = 1",
            "o.created_at -- x",
            "`o`.`created`at`",
            "{{created_from}}",
            "'o'",
        ] {
            let reason = skip(sql, &with_alias(alias));
            assert_eq!(reason, FieldFilterSkip::BadAlias, "{alias}");
        }
    }

    #[test]
    fn a_rewrite_says_whether_it_used_an_alias() {
        let aliased = |sql: &str, tags: &BTreeMap<String, Tag>| rewrite(sql, tags).unwrap().aliased;
        let range = created("date/range");
        assert!(aliased("SELECT 1 FROM orders o WHERE {{created}}", &range));
        assert!(!aliased("SELECT 1 FROM orders WHERE {{created}}", &range));
        assert!(!aliased("SELECT 1 FROM other o WHERE {{created}}", &range));
        let given = with_alias("orders.created_at");
        assert!(aliased("SELECT 1 FROM orders WHERE {{created}}", &given));
        let plain = tags(json!({"min": {"type": "number"}}));
        assert!(!aliased("SELECT {{min}} FROM orders o", &plain));
    }

    #[test]
    fn a_backtick_in_a_name_is_refused() {
        let sql = "SELECT 1 FROM orders WHERE {{created}}";
        let column = on(created("date/range"), "created", "created`at");
        assert_eq!(skip(sql, &column), FieldFilterSkip::Backtick);

        let mut table = created("date/range");
        let tag = table.get_mut("created").unwrap();
        tag.column = Some(Column {
            table: "ord`ers".to_owned(),
            name: "created_at".to_owned(),
        });
        assert_eq!(skip(sql, &table), FieldFilterSkip::Backtick);

        let alias = "SELECT 1 FROM orders `o``x` WHERE {{created}}";
        assert_eq!(
            skip(alias, &created("date/range")),
            FieldFilterSkip::Backtick
        );
    }

    #[test]
    fn an_alias_is_used_inside_and_outside_a_block_for_each_widget() {
        for widget in ["date/range", "date/month-year", "string/="] {
            for sql in [
                "SELECT COUNT(*) FROM orders AS o WHERE {{created}}",
                "SELECT COUNT(*) FROM orders AS o WHERE 1=1 [[AND {{created}}]]",
            ] {
                let out = accepted(sql, &created(widget));
                assert!(out.contains("`o`.`created_at`"), "{widget}: {out}");
                assert!(!out.contains("`orders`."), "{widget}: {out}");

                let out = accepted(sql, &widget_with_alias(widget, "o.created_at"));
                assert!(out.contains("o.created_at "), "{widget}: {out}");
                assert!(!out.contains('`'), "{widget}: {out}");
            }
        }
    }
}
