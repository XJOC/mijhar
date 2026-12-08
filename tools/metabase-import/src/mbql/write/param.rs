//! A dashboard filter on a column, as optional blocks for the `WHERE` of
//! its stage. A column reached through a foreign key is tested inside
//! `IN (SELECT ...)`, so a stage the filter leaves empty has no extra join.

use super::coltype::ColType;
use super::ident::quote;
use super::scope::Scope;
use crate::classify::CardVariable;
use crate::field_filter::{Conversion, Widget};
use crate::mbql::ast::FieldTarget;
use crate::mbql::params::{Param, ParamKind};
use crate::mbql::refusal::Refusal;
use crate::tags::Column;
use bi_store::json_fields::FilterKind;

impl Scope<'_> {
    /// The blocks to append to the `WHERE` and the variables they use.
    pub(super) fn param_blocks(
        &mut self,
        param: &Param,
    ) -> Result<(String, Vec<CardVariable>), Refusal> {
        let field = &param.field;
        if field.unit.is_some() {
            return Err(Refusal::Cannot(
                "a dashboard filter on a date grouped by a unit",
            ));
        }
        let (column, ty) = match (&field.via, &field.target) {
            (None, _) => {
                let sql = self.field(field)?;
                (sql.text, sql.ty)
            }
            (Some(_), FieldTarget::Name(_)) => {
                return Err(Refusal::Cannot("a named column through a foreign key"));
            }
            (Some(via), FieldTarget::Id(id)) => {
                let info = self.catalog.field(*id).ok_or(Refusal::UnknownField(*id))?;
                let key = self.foreign_key(via, info)?;
                let hint = field.base_type.as_deref().or(info.base_type.as_deref());
                let ty = hint.map_or(ColType::Other, ColType::of);
                let inside = format!("{}.{}", key.table, quote(&info.name)?);
                let outer = format!("{}.{}", key.table, key.key);
                let from = key.from;
                let table = key.table;
                return self.blocks_through(param, ty, &inside, |c| {
                    format!("{from} IN (SELECT {outer} FROM {table} WHERE {c})")
                });
            }
        };
        self.blocks_through(param, ty, &column, |c| c.to_owned())
    }

    /// The real column a filter compares, where a list of its values can be
    /// read from; a column named by a stage's output has none.
    fn values_column(&self, param: &Param) -> Option<Column> {
        let FieldTarget::Id(id) = param.field.target else {
            return None;
        };
        let info = self.catalog.field(id)?;
        Some(Column {
            table: info.table_name.clone()?,
            name: info.name.clone(),
        })
    }

    /// `wrap` turns each comparison into the condition the stage needs.
    fn blocks_through(
        &self,
        param: &Param,
        ty: ColType,
        column: &str,
        wrap: impl Fn(&str) -> String,
    ) -> Result<(String, Vec<CardVariable>), Refusal> {
        let (widget, fits) = match param.kind {
            ParamKind::Range => (Widget::Range, ty.is_temporal()),
            ParamKind::Month => (Widget::Month, ty.is_temporal()),
            ParamKind::Text => (Widget::Text, matches!(ty, ColType::Text | ColType::Number)),
        };
        if !fits {
            return Err(Refusal::type_error(
                "dashboard filter",
                "the column's type does not fit the filter",
            ));
        }
        let conversion = Conversion::new(&param.name, widget, column.to_owned());
        let blocks: Vec<String> = conversion
            .comparisons()
            .iter()
            .map(|c| format!("[[AND {}]]", wrap(c)))
            .collect();
        let variables = conversion
            .variables(param.label.clone())
            .into_iter()
            .map(|v| CardVariable {
                parameter: Some(param.id.clone()),
                column: self
                    .values_column(param)
                    .filter(|_| v.kind == FilterKind::Text),
                ..v
            })
            .collect();
        Ok((blocks.join(" "), variables))
    }
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::FilterKind;
    use serde_json::{Value, json};

    use super::super::testing::{fld, param, run_params, target};
    use crate::mbql::params::ParamKind;
    use crate::mbql::refusal::Refusal;

    fn ids() -> Value {
        json!({"source-table": 10, "fields": [fld(1)]})
    }

    fn sql(stage: Value, params: &[crate::mbql::Param]) -> String {
        run_params(vec![stage], params).unwrap().sql
    }

    const HEAD: &str = "SELECT `orders`.`id` AS `id`\nFROM `orders`\n";

    #[test]
    fn a_date_range_becomes_two_optional_blocks() {
        let p = param(
            "created",
            ParamKind::Range,
            target(4, json!({"base-type": "type/DateTime"}), 0),
        );
        let result = run_params(vec![ids()], &[p]).unwrap();
        let expected = format!(
            "{HEAD}WHERE 1 = 1 [[AND `orders`.`created_at` >= {{{{created_from}}}}]] \
             [[AND `orders`.`created_at` < {{{{created_to}}}} + INTERVAL 1 DAY]]"
        );
        assert_eq!(result.sql, expected);
        let names: Vec<_> = result.variables.iter().map(|v| v.name.as_str()).collect();
        assert_eq!(names, ["created_from", "created_to"]);
        assert!(result.variables.iter().all(|v| v.kind == FilterKind::Date
            && v.parameter.as_deref() == Some("id-created")
            && v.tag == "created"));
        assert_eq!(result.variables[0].label, "Label created");
    }

    #[test]
    fn a_month_and_a_list_become_one_block_each() {
        let month = param("m", ParamKind::Month, target(4, json!({}), 0));
        let start = "DATE_FORMAT({{m}}, '%Y-%m-01')";
        let expected = format!(
            "{HEAD}WHERE 1 = 1 [[AND `orders`.`created_at` >= {start} AND \
             `orders`.`created_at` < {start} + INTERVAL 1 MONTH]]"
        );
        assert_eq!(sql(ids(), &[month]), expected);

        let status = param(
            "status",
            ParamKind::Text,
            target(3, json!({"base-type": "type/Text"}), 0),
        );
        let result = run_params(vec![ids()], &[status]).unwrap();
        assert_eq!(
            result.sql,
            format!("{HEAD}WHERE 1 = 1 [[AND `orders`.`status` IN ({{{{status}}}})]]")
        );
        assert!(result.variables[0].multiple);
        assert_eq!(result.variables[0].kind, FilterKind::Text);
        // A list of the filter's values can be read from this column.
        let column = result.variables[0].column.clone().unwrap();
        assert_eq!(
            (column.table.as_str(), column.name.as_str()),
            ("orders", "status")
        );
    }

    #[test]
    fn the_blocks_follow_the_questions_own_conditions() {
        let stage = json!({"source-table": 10, "fields": [fld(1)],
            "filters": [["is-null", {}, fld(6)]]});
        let status = param("status", ParamKind::Text, target(3, json!({}), 0));
        let expected = format!(
            "{HEAD}WHERE `orders`.`note` IS NULL [[AND `orders`.`status` IN ({{{{status}}}})]]"
        );
        assert_eq!(sql(stage, &[status]), expected);
    }

    #[test]
    fn a_column_through_a_foreign_key_is_tested_inside_a_subquery() {
        let region = param(
            "region",
            ParamKind::Text,
            target(22, json!({"base-type": "type/Text", "source-field": 8}), 0),
        );
        let expected = format!(
            "{HEAD}WHERE 1 = 1 [[AND `orders`.`customer_id` IN (SELECT `customers`.`id` \
             FROM `customers` WHERE `customers`.`region` IN ({{{{region}}}}))]]"
        );
        assert_eq!(sql(ids(), &[region]), expected);
        let joined = param(
            "joined",
            ParamKind::Range,
            target(23, json!({"base-type": "type/Date", "source-field": 8}), 0),
        );
        let result = run_params(vec![ids()], &[joined]).unwrap();
        assert!(
            result.sql.contains(
                "[[AND `orders`.`customer_id` IN (SELECT `customers`.`id` FROM `customers` \
             WHERE `customers`.`joined_on` >= {{joined_from}})]] [[AND `orders`.`customer_id` IN"
            ),
            "{}",
            result.sql
        );
    }

    #[test]
    fn a_filter_on_a_joined_column_and_on_a_later_stage() {
        let join = json!({"alias": "C", "strategy": "left-join", "fields": "none",
            "conditions": [["=", {}, fld(8), super::super::testing::joined(20, "C")]],
            "stages": [{"lib/type": "mbql.stage/mbql", "source-table": 11}]});
        let stage = json!({"source-table": 10, "joins": [join], "fields": [fld(1)]});
        let region = param(
            "region",
            ParamKind::Text,
            target(22, json!({"base-type": "type/Text", "join-alias": "C"}), 0),
        );
        assert!(
            sql(stage, &[region]).ends_with("WHERE 1 = 1 [[AND `C`.`region` IN ({{region}})]]")
        );

        let mut by_day = fld(4);
        by_day[1]["temporal-unit"] = json!("day");
        let first = json!({"source-table": 10, "aggregation": [["count", {"lib/uuid": "c"}]],
            "breakout": [by_day]});
        let second = json!({"fields": [["field", {"base-type": "type/Date"}, "created_at"]]});
        let day = param(
            "day",
            ParamKind::Month,
            json!(["dimension", ["field", "created_at", {"base-type": "type/Date"}], {"stage-number": 1}]),
        );
        let result = run_params(vec![first, second], &[day]).unwrap();
        assert!(
            result.sql.contains(
                ") AS `stage 1`\nWHERE 1 = 1 [[AND `stage 1`.`created_at` >= DATE_FORMAT"
            )
        );
        assert_eq!(result.variables.len(), 1);
    }

    #[test]
    fn filters_that_do_not_fit_are_refused() {
        let grouped = param(
            "g",
            ParamKind::Range,
            target(4, json!({"temporal-unit": "month"}), 0),
        );
        assert!(matches!(
            run_params(vec![ids()], &[grouped]),
            Err(Refusal::Cannot(_))
        ));
        let wrong_type = param("w", ParamKind::Range, target(3, json!({}), 0));
        assert!(matches!(
            run_params(vec![ids()], &[wrong_type]),
            Err(Refusal::Type { .. })
        ));
        let text_on_date = param("t", ParamKind::Text, target(4, json!({}), 0));
        assert!(matches!(
            run_params(vec![ids()], &[text_on_date]),
            Err(Refusal::Type { .. })
        ));
        let no_stage = param("s", ParamKind::Text, target(3, json!({}), 3));
        assert!(matches!(
            run_params(vec![ids()], &[no_stage]),
            Err(Refusal::Cannot(_))
        ));
        let no_target = param(
            "k",
            ParamKind::Text,
            target(32, json!({"source-field": 33}), 0),
        );
        let stage = json!({"source-table": 12, "fields": [fld(31)]});
        assert_eq!(
            run_params(vec![stage], &[no_target]).unwrap_err(),
            Refusal::NoForeignKeyTarget(33)
        );
        let unknown = param("u", ParamKind::Text, target(5000, json!({}), 0));
        assert_eq!(
            run_params(vec![ids()], &[unknown]).unwrap_err(),
            Refusal::UnknownField(5000)
        );
        let by_name_on_table = param(
            "n",
            ParamKind::Text,
            json!(["dimension", ["field", "status", {"base-type": "type/Text"}], {"stage-number": 0}]),
        );
        assert!(matches!(
            run_params(vec![ids()], &[by_name_on_table]),
            Err(Refusal::Cannot(_))
        ));
    }

    #[test]
    fn the_filter_types_the_rules_know() {
        assert_eq!(ParamKind::of(Some("date/range")).unwrap(), ParamKind::Range);
        assert_eq!(
            ParamKind::of(Some("date/month-year")).unwrap(),
            ParamKind::Month
        );
        assert_eq!(ParamKind::of(Some("string/=")).unwrap(), ParamKind::Text);
        assert_eq!(ParamKind::of(Some("category")).unwrap(), ParamKind::Text);
        assert_eq!(
            ParamKind::of(Some("number/=")),
            Err(Refusal::Unsupported(
                "dashboard filter type number/=".to_owned()
            ))
        );
        assert!(ParamKind::of(None).is_err());
    }
}
