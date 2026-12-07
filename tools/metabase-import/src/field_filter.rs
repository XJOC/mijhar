//! Rewrites Metabase Field Filters into mijhar's template: each use of a
//! Field Filter's `{{tag}}` becomes a condition on the real column
//! (`condition.rs`), and the card's variables become what that condition
//! uses. The engine needs no change.

mod condition;

use std::borrow::Cow;
use std::collections::BTreeMap;

use crate::classify::{self, CardVariable, Skip};
use crate::sql_scan;
use crate::tags::{Dimension, Tag};

use self::condition::{Conversion, Widget};

/// Why a Field Filter was not rewritten. Rendered in Arabic by `report.rs`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum FieldFilterSkip {
    /// A widget other than the three the owner's Metabase uses; holds it.
    Widget(String),
    /// An export from before the script kept `widget-type`.
    NoWidget,
    /// Named by column instead of field id, so `fields.json` lacks it.
    NamedColumn,
    /// The field is not in `fields.json`, or the export has no such file.
    NoField,
    /// A backtick in the table or column name, which cannot be quoted.
    Backtick,
    /// Used inside `[[ ... ]]`: the rewrite holds blocks of its own, and the
    /// template refuses a block inside a block.
    InsideBlock,
    /// A variable the rewrite would add is already a tag of the card.
    NameTaken(String),
}

/// A card's SQL after the rewrite, with every variable it now has.
#[derive(Debug)]
pub(crate) struct Rewritten<'a> {
    pub(crate) sql: Cow<'a, str>,
    pub(crate) variables: Vec<CardVariable>,
    pub(crate) field_filters: usize,
}

/// Every variable of `tags` in name order, with each Field Filter's
/// `{{tag}}` replaced in `sql`. Uses inside strings and comments stay.
pub(crate) fn rewrite<'a>(
    sql: &'a str,
    tags: &BTreeMap<String, Tag>,
) -> Result<Rewritten<'a>, Skip> {
    let mut variables = Vec::new();
    let mut conversions = Vec::new();
    for (name, tag) in tags {
        if tag.kind != "dimension" {
            variables.push(classify::variable(name, tag)?);
            continue;
        }
        let conversion = conversion(name, tag).map_err(Skip::FieldFilter)?;
        for variable in conversion.variables(classify::label(name, tag)) {
            if variable.name != *name && tags.contains_key(&variable.name) {
                return Err(Skip::FieldFilter(FieldFilterSkip::NameTaken(variable.name)));
            }
            variables.push(variable);
        }
        conversions.push(conversion);
    }
    let sql = match conversions.as_slice() {
        [] => Cow::Borrowed(sql),
        some => Cow::Owned(splice(sql, some).map_err(Skip::FieldFilter)?),
    };
    Ok(Rewritten {
        sql,
        variables,
        field_filters: conversions.len(),
    })
}

fn conversion<'t>(name: &'t str, tag: &Tag) -> Result<Conversion<'t>, FieldFilterSkip> {
    let widget = match tag.widget_type.as_deref() {
        Some("date/range") => Widget::Range,
        Some("date/month-year") => Widget::Month,
        Some("string/=") => Widget::Text,
        Some(other) => return Err(FieldFilterSkip::Widget(other.to_owned())),
        None => return Err(FieldFilterSkip::NoWidget),
    };
    match (tag.dimension(), &tag.column) {
        (Dimension::Name, _) => Err(FieldFilterSkip::NamedColumn),
        (_, None) => Err(FieldFilterSkip::NoField),
        (_, Some(column)) => Conversion::new(name, widget, column),
    }
}

fn splice(sql: &str, conversions: &[Conversion<'_>]) -> Result<String, FieldFilterSkip> {
    let mut out = String::with_capacity(sql.len() * 2);
    let mut copied = 0;
    for found in sql_scan::tag_uses(sql) {
        let Some(conversion) = conversions.iter().find(|c| c.tag == found.name) else {
            continue;
        };
        if found.in_block {
            return Err(FieldFilterSkip::InsideBlock);
        }
        out.push_str(sql.get(copied..found.range.start).unwrap_or_default());
        out.push_str(&conversion.condition());
        copied = found.range.end;
    }
    out.push_str(sql.get(copied..).unwrap_or_default());
    Ok(out)
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::condition::tests::run;
    use super::*;
    use crate::tags::Column;

    fn tags(value: Value) -> BTreeMap<String, Tag> {
        serde_json::from_value(value).unwrap()
    }

    /// Gives a tag its column, as `tags::attach` does.
    fn on(mut tags: BTreeMap<String, Tag>, name: &str, column: &str) -> BTreeMap<String, Tag> {
        let tag = tags.get_mut(name).unwrap();
        tag.column = Some(Column {
            table: "orders".to_owned(),
            name: column.to_owned(),
        });
        tags
    }

    fn created(widget: &str) -> BTreeMap<String, Tag> {
        let created = json!({"created": {"type": "dimension", "display-name": "Created",
            "widget-type": widget, "dimension": ["field", 31, null]}});
        on(tags(created), "created", "created_at")
    }

    fn rewritten<'a>(sql: &'a str, tags: &BTreeMap<String, Tag>) -> Rewritten<'a> {
        rewrite(sql, tags).unwrap()
    }

    fn skip(sql: &str, tags: &BTreeMap<String, Tag>) -> FieldFilterSkip {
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
        let inside = FieldFilterSkip::InsideBlock;
        assert_eq!(skip(block, &created("string/=")), inside);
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
