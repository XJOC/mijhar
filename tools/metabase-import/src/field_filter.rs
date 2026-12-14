//! Rewrites Metabase Field Filters into mijhar's template: each use of a
//! Field Filter's `{{tag}}` becomes a condition on the real column
//! (`condition.rs`), and the card's variables become what that condition
//! uses. The engine needs no change.

mod column;
mod condition;

use std::borrow::Cow;
use std::collections::BTreeMap;

use crate::classify::{self, CardVariable, Skip};
use crate::sql_scan;
use crate::tags::{Dimension, Tag};

pub(crate) use self::condition::{Conversion, Widget};

/// Why a Field Filter was not rewritten. Rendered in Arabic by `report.rs`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum FieldFilterSkip {
    Destination(&'static str),
    /// A widget other than the three the owner's Metabase uses; holds it.
    Widget(String),
    /// An export from before the script kept `widget-type`.
    NoWidget,
    /// Named by column instead of field id, so `fields.json` lacks it.
    NamedColumn,
    /// The field is not in `fields.json`, or the export has no such file.
    NoField,
    /// A backtick in the table, alias or column name, which cannot be quoted.
    Backtick,
    /// The question reads the table under more than one name, and the
    /// variable does not say which one the filter means.
    SeveralNames,
    /// The variable's alias option is not a column name.
    BadAlias,
    /// A variable the rewrite would add is already a tag of the card.
    NameTaken(String),
}

/// A card's SQL after the rewrite, with every variable it now has.
#[derive(Debug)]
pub(crate) struct Rewritten<'a> {
    pub(crate) sql: Cow<'a, str>,
    pub(crate) variables: Vec<CardVariable>,
    pub(crate) field_filters: usize,
    /// One of them was used inside a Metabase block `[[ ... ]]`.
    pub(crate) in_block: bool,
    /// One of them names its column by an alias instead of the real table.
    pub(crate) aliased: bool,
}

/// Every variable of `tags` in name order, with each Field Filter's
/// `{{tag}}` replaced in `sql`. Uses inside strings and comments stay.
pub(crate) fn rewrite<'a>(
    sql: &'a str,
    tags: &BTreeMap<String, Tag>,
) -> Result<Rewritten<'a>, Skip> {
    let mut variables = Vec::new();
    let mut conversions = Vec::new();
    // Plain tags whose variable takes another name than the tag.
    let mut renamed: Vec<&str> = Vec::new();
    let mut aliased = false;
    for (name, tag) in tags {
        let made = if tag.kind != "dimension" {
            if classify::is_link_param(name) {
                renamed.push(name);
            }
            vec![classify::variable(name, tag)?]
        } else {
            let (conversion, by_alias) = conversion(sql, name, tag).map_err(Skip::FieldFilter)?;
            aliased |= by_alias;
            let made = conversion.variables(classify::label(name, tag));
            conversions.push(conversion);
            made
        };
        for variable in made {
            if variable.name != *name && tags.contains_key(&variable.name) {
                return Err(Skip::FieldFilter(FieldFilterSkip::NameTaken(variable.name)));
            }
            variables.push(variable);
        }
    }
    let (sql, in_block) = if conversions.is_empty() && renamed.is_empty() {
        (Cow::Borrowed(sql), false)
    } else {
        let (spliced, in_block) = splice(sql, &conversions, &renamed);
        (Cow::Owned(spliced), in_block)
    };
    Ok(Rewritten {
        sql,
        variables,
        field_filters: conversions.len(),
        in_block,
        aliased,
    })
}

/// The conversion, and whether it names its column by an alias.
fn conversion<'t>(
    sql: &str,
    name: &'t str,
    tag: &Tag,
) -> Result<(Conversion<'t>, bool), FieldFilterSkip> {
    let widget = match tag.widget_type.as_deref() {
        Some("date/range") => Widget::Range,
        Some("date/month-year") => Widget::Month,
        Some("string/=") => Widget::Text,
        Some(other) => return Err(FieldFilterSkip::Widget(other.to_owned())),
        None => return Err(FieldFilterSkip::NoWidget),
    };
    let (source, column) = match (tag.dimension(), &tag.column) {
        (Dimension::Name, _) => return Err(FieldFilterSkip::NamedColumn),
        (_, None) => return Err(FieldFilterSkip::NoField),
        (_, Some(source)) => (source, column::reference(sql, tag, source)?),
    };
    let conversion = Conversion::new(name, widget, column.text).with_source(source.clone());
    Ok((conversion, column.aliased))
}

/// The rewritten SQL, and whether any Field Filter sat inside a block.
fn splice(sql: &str, conversions: &[Conversion<'_>], renamed: &[&str]) -> (String, bool) {
    let mut out = String::with_capacity(sql.len() * 2);
    let mut copied = 0;
    let mut in_block = false;
    for found in sql_scan::tag_uses(sql) {
        let replacement = match conversions.iter().find(|c| c.tag == found.name) {
            Some(conversion) if found.in_block => {
                in_block = true;
                conversion.bare()
            }
            Some(conversion) => conversion.condition(),
            None if renamed.contains(&found.name) => {
                condition::use_of(&classify::filter_name(found.name))
            }
            None => continue,
        };
        out.push_str(sql.get(copied..found.range.start).unwrap_or_default());
        out.push_str(&replacement);
        copied = found.range.end;
    }
    out.push_str(sql.get(copied..).unwrap_or_default());
    (out, in_block)
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::condition::tests::run;
    use super::*;
    use crate::tags::Column;

    pub(super) fn tags(value: Value) -> BTreeMap<String, Tag> {
        serde_json::from_value(value).unwrap()
    }

    /// Gives a tag its column, as `tags::attach` does.
    pub(super) fn on(
        mut tags: BTreeMap<String, Tag>,
        name: &str,
        column: &str,
    ) -> BTreeMap<String, Tag> {
        let tag = tags.get_mut(name).unwrap();
        tag.column = Some(Column {
            table: "orders".to_owned(),
            name: column.to_owned(),
        });
        tags
    }

    pub(super) fn created(widget: &str) -> BTreeMap<String, Tag> {
        let created = json!({"created": {"type": "dimension", "display-name": "Created",
            "widget-type": widget, "dimension": ["field", 31, null]}});
        on(tags(created), "created", "created_at")
    }

    pub(super) fn rewritten<'a>(sql: &'a str, tags: &BTreeMap<String, Tag>) -> Rewritten<'a> {
        rewrite(sql, tags).unwrap()
    }

    pub(super) fn skip(sql: &str, tags: &BTreeMap<String, Tag>) -> FieldFilterSkip {
        match rewrite(sql, tags) {
            Err(Skip::FieldFilter(reason)) => reason,
            other => panic!("expected a Field Filter skip, got {other:?}"),
        }
    }

    const WHERE: &str = "SELECT COUNT(*) FROM orders WHERE {{created}}";

    #[test]
    fn each_widget_takes_its_own_condition() {
        let range = rewritten(WHERE, &created("date/range"));
        assert!(
            range.sql.contains(">= {{created_from}}]] [[AND"),
            "{}",
            range.sql
        );
        let month = rewritten(WHERE, &created("date/month-year"));
        assert!(month.sql.contains("+ INTERVAL 1 MONTH]])"), "{}", month.sql);
        let text = rewritten(WHERE, &created("string/="));
        assert!(text.sql.ends_with("IN ({{created}})]])"), "{}", text.sql);
        assert_eq!(range.variables[0].label, "Created");
        assert_eq!(range.field_filters, 1);
    }

    #[test]
    fn two_field_filters_and_a_plain_variable_keep_name_order() {
        let mut tags = created("date/range");
        tags.extend(self::tags(json!({
            "min": {"type": "number", "display-name": "Minimum"},
            "status": {"type": "dimension", "widget-type": "string/=",
                       "dimension": ["field", 32, null]}
        })));
        let tags = on(tags, "status", "status");
        let sql = "SELECT id FROM orders WHERE {{status}} AND total > {{min}} AND {{created}}";
        let out = rewritten(sql, &tags);
        let names: Vec<_> = out.variables.iter().map(|v| v.name.as_str()).collect();
        assert_eq!(names, ["created_from", "created_to", "min", "status"]);
        assert_eq!(out.field_filters, 2);
        let joined = "IN ({{status}})]]) AND total > {{min}} AND (1 = 1 [[AND";
        assert!(out.sql.contains(joined), "{}", out.sql);
        run(
            &out.sql,
            &out.variables,
            &[("min", &["5"]), ("status", &["paid"])],
        );
    }

    #[test]
    fn every_use_is_rewritten_but_those_in_strings_and_comments() {
        let sql = "SELECT '{{created}}' FROM orders WHERE {{created}} -- {{created}}\n\
                   UNION SELECT 'x' FROM orders WHERE {{ created }}";
        let out = rewritten(sql, &created("date/range"));
        assert_eq!(out.sql.matches("(1 = 1 [[AND").count(), 2);
        let start = "SELECT '{{created}}' FROM orders WHERE (1 = 1";
        assert!(out.sql.starts_with(start), "{}", out.sql);
        assert!(out.sql.contains("]]) -- {{created}}\n"), "{}", out.sql);
        run(
            &out.sql,
            &out.variables,
            &[("created_from", &["2024-01-01"])],
        );
    }

    #[test]
    fn a_card_without_field_filters_keeps_its_text() {
        let tags = tags(json!({"min": {"type": "number"}}));
        let out = rewritten("SELECT {{min}}", &tags);
        assert!(matches!(out.sql, Cow::Borrowed("SELECT {{min}}")));
        assert_eq!(out.field_filters, 0);
    }

    #[test]
    fn unsupported_field_filters_are_skipped_with_a_reason() {
        let widget = FieldFilterSkip::Widget("date/all-options".to_owned());
        assert_eq!(skip(WHERE, &created("date/all-options")), widget);

        let old = json!({"created": {"type": "dimension", "dimension": ["field", 31, null]}});
        let old = on(tags(old), "created", "created_at");
        assert_eq!(skip(WHERE, &old), FieldFilterSkip::NoWidget);

        let mut unknown = created("date/range");
        unknown.get_mut("created").unwrap().column = None;
        assert_eq!(skip(WHERE, &unknown), FieldFilterSkip::NoField);

        let named = json!({"created": {"type": "dimension", "widget-type": "date/range",
            "dimension": ["field", "created_at", {"base-type": "type/Date"}]}});
        assert_eq!(skip(WHERE, &tags(named)), FieldFilterSkip::NamedColumn);

        let quoted = on(created("date/range"), "created", "created`at");
        assert_eq!(skip(WHERE, &quoted), FieldFilterSkip::Backtick);

        let block = "SELECT 1 FROM orders WHERE 1 = 1 [[AND {{created}}]]";
        assert_eq!(skip(block, &created("date/all-options")), widget);
        assert_eq!(skip(block, &unknown), FieldFilterSkip::NoField);
    }

    #[test]
    fn a_use_inside_a_block_is_bare_for_each_widget() {
        let sql = "SELECT COUNT(*) FROM orders WHERE 1=1 [[AND {{created}}]]";
        for widget in ["date/range", "date/month-year", "string/="] {
            let out = rewritten(sql, &created(widget));
            assert!(out.in_block, "{widget}");
            assert!(!out.sql.contains("1 = 1"), "{}", out.sql);
            assert_eq!(out.sql.matches("[[").count(), 1, "{}", out.sql);
            let (empty, binds) = run(&out.sql, &out.variables, &[]);
            assert!(empty.ends_with("WHERE 1=1 ") && binds.is_empty(), "{empty}");
        }
        let out = rewritten(WHERE, &created("date/range"));
        assert!(!out.in_block);
    }

    #[test]
    fn two_blocks_each_take_their_own_filter() {
        let mut tags = created("date/month-year");
        tags.extend(self::tags(json!({"status": {"type": "dimension",
            "widget-type": "string/=", "dimension": ["field", 32, null]}})));
        let tags = on(tags, "status", "status");
        let sql = "SELECT id FROM orders WHERE 1=1 [[AND {{created}}]] [[AND {{status}}]]";
        let out = rewritten(sql, &tags);
        assert_eq!(out.field_filters, 2);
        let status = "[[AND (`orders`.`status` IN ({{status}}))]]";
        assert!(out.sql.ends_with(status), "{}", out.sql);

        let (sql, binds) = run(&out.sql, &out.variables, &[("status", &["paid"])]);
        assert!(
            sql.ends_with("WHERE 1=1  AND (`orders`.`status` IN (?))"),
            "{sql}"
        );
        assert_eq!(binds.len(), 1);
        let both: [(&str, &[&str]); 2] = [("created", &["2024-02-10"]), ("status", &["paid"])];
        assert_eq!(run(&out.sql, &out.variables, &both).1.len(), 3);
    }

    #[test]
    fn a_field_filter_and_a_number_share_one_block() {
        let mut tags = created("date/range");
        tags.extend(self::tags(json!({"n": {"type": "number"}})));
        let sql = "SELECT id FROM orders WHERE 1=1 [[AND {{created}} AND total > {{n}}]]";
        let out = rewritten(sql, &tags);
        let ends = "+ INTERVAL 1 DAY) AND total > {{n}}]]";
        assert!(out.sql.ends_with(ends), "{}", out.sql);

        let all: [(&str, &[&str]); 3] = [
            ("created_from", &["2024-01-01"]),
            ("created_to", &["2024-01-31"]),
            ("n", &["5"]),
        ];
        assert_eq!(run(&out.sql, &out.variables, &all).1.len(), 3);
        let (sql, binds) = run(&out.sql, &out.variables, &all[..2]);
        assert!(sql.ends_with("WHERE 1=1 "), "{sql}");
        assert!(binds.is_empty());
    }

    #[test]
    fn one_filter_inside_and_outside_a_block_takes_each_form() {
        let sql = "SELECT id FROM orders WHERE {{created}} UNION \
                   SELECT id FROM orders WHERE 1=1 [[AND {{created}}]]";
        let out = rewritten(sql, &created("string/="));
        let outside = "WHERE (1 = 1 [[AND `orders`.`created_at` IN ({{created}})]]) UNION";
        assert!(out.sql.contains(outside), "{}", out.sql);
        let inside = "1=1 [[AND (`orders`.`created_at` IN ({{created}}))]]";
        assert!(out.sql.ends_with(inside), "{}", out.sql);
        assert!(out.in_block);

        let (sql, binds) = run(&out.sql, &out.variables, &[("created", &["a"])]);
        assert_eq!(sql.matches("IN (?)").count(), 2, "{sql}");
        assert_eq!(binds.len(), 2);
    }

    #[test]
    fn brackets_in_strings_and_comments_open_no_block() {
        let sql = "SELECT '[[' FROM orders -- [[\nWHERE {{created}} /* ]] */";
        let out = rewritten(sql, &created("date/range"));
        assert!(!out.in_block);
        assert!(out.sql.contains("WHERE (1 = 1 [[AND"), "{}", out.sql);
        run(&out.sql, &out.variables, &[]);
    }

    /// A link carries a filter's values under its name, so a tag named like
    /// a parameter of the page is renamed in the SQL and keeps its tag.
    #[test]
    fn a_tag_named_like_a_link_parameter_is_renamed() {
        let tags = tags(json!({"card": {"type": "text"}, "tab": {"type": "number"}}));
        let sql = "SELECT '{{card}}' WHERE 1=1 [[AND kind = {{ card }}]] AND n = {{tab}}";
        let out = rewritten(sql, &tags);
        let expected = "SELECT '{{card}}' WHERE 1=1 [[AND kind = {{filter_card}}]] \
                        AND n = {{filter_tab}}";
        assert_eq!(out.sql, expected);
        let names: Vec<_> = out
            .variables
            .iter()
            .map(|v| (v.name.as_str(), v.tag.as_str()))
            .collect();
        assert_eq!(names, [("filter_card", "card"), ("filter_tab", "tab")]);
    }

    #[test]
    fn a_field_filter_named_like_a_link_parameter_is_renamed() {
        for (widget, filled) in [("date/month-year", "2024-02-10"), ("string/=", "a")] {
            let mut card = created(widget);
            let tag = card.remove("created").unwrap();
            card.insert("card".to_owned(), tag);
            let out = rewritten("SELECT 1 FROM orders WHERE {{card}}", &card);
            assert!(!out.sql.contains("{{card}}"), "{}", out.sql);
            assert_eq!(out.variables[0].name, "filter_card", "{widget}");
            assert_eq!(out.variables[0].tag, "card", "{widget}");
            let (_, binds) = run(&out.sql, &out.variables, &[("filter_card", &[filled])]);
            assert!(!binds.is_empty(), "{widget}");
        }
    }

    #[test]
    fn a_renamed_tag_that_meets_another_skips_the_card() {
        let tags = tags(json!({"card": {"type": "text"}, "filter_card": {"type": "text"}}));
        let sql = "SELECT {{card}}, {{filter_card}}";
        let taken = FieldFilterSkip::NameTaken("filter_card".to_owned());
        assert_eq!(skip(sql, &tags), taken);
    }

    #[test]
    fn a_taken_name_skips_the_card() {
        let mut tags = created("date/range");
        tags.extend(self::tags(json!({"created_to": {"type": "date"}})));
        let sql = "SELECT 1 FROM orders WHERE {{created}} AND day < {{created_to}}";
        let taken = FieldFilterSkip::NameTaken("created_to".to_owned());
        assert_eq!(skip(sql, &tags), taken);
    }

    #[test]
    fn other_tags_keep_their_own_reasons() {
        let tags = tags(json!({"part": {"type": "snippet"}}));
        let err = rewrite("SELECT 1 {{part}}", &tags).unwrap_err();
        assert_eq!(err, Skip::Snippet);
    }
}
