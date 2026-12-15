//! One stage as one `SELECT`.

use super::Translated;
use super::definition::{self, Parts};
use super::ident::quote;
use super::scope::{Base, ImplicitJoin, OutCol, Scope};
use super::select::{self, Column};
use super::summary;
use crate::mbql::ast::{AggKind, Join, OrderTarget, Stage, Strategy};
use crate::mbql::catalog::Catalog;
use crate::mbql::params::Param;
use crate::mbql::refusal::Refusal;

/// `params` are the dashboard filters mapped to this stage.
pub(super) fn build(
    catalog: &Catalog,
    stage: &Stage,
    mut base: Base,
    params: &[&Param],
) -> Result<Translated, Refusal> {
    avoid_join_aliases(&mut base, &stage.joins);
    let from = from_clause(&base)?;
    let mut scope = Scope {
        catalog,
        base,
        joins: &stage.joins,
        expressions: &stage.expressions,
        implicit: Vec::new(),
        depth: 0,
    };
    let (columns, groups, summaries) =
        if stage.aggregations.is_empty() && stage.breakouts.is_empty() {
            (select::rows(&mut scope, stage)?, Vec::new(), Vec::new())
        } else {
            let summary = summary::of(&mut scope, stage)?;
            (summary.columns, summary.groups, summary.summaries)
        };
    let joins = explicit_joins(&mut scope)?;
    let mut wheres = Vec::with_capacity(stage.filters.len());
    for filter in &stage.filters {
        wheres.push(scope.filter(filter)?);
    }
    let mut blocks = Vec::with_capacity(params.len());
    let mut variables = Vec::new();
    let mut by_param = Vec::with_capacity(params.len());
    for param in params {
        let (text, vars) = scope.param_blocks(param)?;
        blocks.push(text);
        by_param.push((*param, variables.len()..variables.len() + vars.len()));
        variables.extend(vars);
    }
    let orders = order_by(&mut scope, stage, &groups, &summaries)?;
    let mut lines = vec![select_line(&columns)?, from];
    lines.extend(joins);
    lines.extend(scope.implicit.iter().map(implicit_line));
    // After the SQL's own joins are written, so that nothing the definition
    // looks at again can add one.
    let parts = Parts {
        stage,
        names: columns.iter().map(|c| c.out.name.clone()).collect(),
        params: &by_param,
        variables: &variables,
    };
    let definition = definition::of(&mut scope, &parts);
    lines.extend(where_line(&wheres, &blocks));
    lines.extend(closing_lines(&groups, &orders, stage.limit));
    Ok(Translated {
        sql: lines.join("\n"),
        columns: Some(columns.into_iter().map(|c| c.out).collect::<Vec<OutCol>>()),
        breakouts: stage.breakouts.len(),
        aggregations: stage.aggregations.len(),
        non_additive_alias: non_additive_alias(parts),
        variables,
        definition,
    })
}

fn non_additive_alias(mut parts: Parts<'_>) -> Option<String> {
    let [measure] = parts.stage.aggregations.as_slice() else {
        return None;
    };
    // Summaries follow the breakouts. Reuse the name after select::unique
    // has resolved any collision with a breakout.
    match measure.kind {
        AggKind::Avg | AggKind::Distinct | AggKind::Min | AggKind::Max => parts.names.pop(),
        AggKind::Sum | AggKind::Count => None,
    }
}

/// `GROUP BY`, `ORDER BY` and `LIMIT`, each only when the stage has it.
fn closing_lines(groups: &[String], orders: &[String], limit: Option<u64>) -> Vec<String> {
    let mut lines = Vec::new();
    if !groups.is_empty() {
        lines.push(format!("GROUP BY {}", groups.join(", ")));
    }
    if !orders.is_empty() {
        lines.push(format!("ORDER BY {}", orders.join(", ")));
    }
    if let Some(rows) = limit {
        lines.push(format!("LIMIT {rows}"));
    }
    lines
}

/// `WHERE` with the stage's conditions, then the dashboard filters' blocks.
fn where_line(wheres: &[String], blocks: &[String]) -> Option<String> {
    if wheres.is_empty() && blocks.is_empty() {
        return None;
    }
    // A block starts with `AND`, so it needs a condition before it.
    let first = if wheres.is_empty() {
        "1 = 1".to_owned()
    } else {
        wheres.join(" AND ")
    };
    let optional: String = blocks.iter().map(|b| format!(" {b}")).collect();
    Some(format!("WHERE {first}{optional}"))
}

/// The stage's own order, then each breakout it does not already order by,
/// ascending: Metabase sorts a grouped result by its breakouts.
fn order_by(
    scope: &mut Scope<'_>,
    stage: &Stage,
    groups: &[String],
    summaries: &[(Option<String>, String)],
) -> Result<Vec<String>, Refusal> {
    let mut texts = Vec::new();
    let mut orders = Vec::new();
    for order in &stage.order_by {
        let text = match &order.target {
            OrderTarget::Expr(expr) => scope.expr(expr)?.text,
            OrderTarget::Aggregation(uuid) => summaries
                .iter()
                .find(|(id, _)| id.as_deref() == Some(uuid))
                .map(|(_, sql)| sql.clone())
                .ok_or(Refusal::Cannot(
                    "an order on a summary the stage does not have",
                ))?,
        };
        let direction = if order.descending { " DESC" } else { "" };
        orders.push(format!("{text}{direction}"));
        texts.push(text);
    }
    for group in groups {
        if !texts.contains(group) {
            orders.push(group.clone());
        }
    }
    Ok(orders)
}

fn select_line(columns: &[Column]) -> Result<String, Refusal> {
    let lines = columns
        .iter()
        .map(Column::line)
        .collect::<Result<Vec<_>, _>>()?;
    Ok(format!("SELECT {}", lines.join(", ")))
}

/// A join may be named like the table the stage reads (a table joined to
/// itself). The base table then gets an alias no join uses, and every column
/// of it is written through that alias.
fn avoid_join_aliases(base: &mut Base, joins: &[Join]) {
    let Base::Table { name, alias, .. } = base else {
        return;
    };
    if !joins.iter().any(|j| j.alias.eq_ignore_ascii_case(name)) {
        return;
    }
    let mut candidate = format!("{name} (base)");
    while joins
        .iter()
        .any(|j| j.alias.eq_ignore_ascii_case(&candidate))
    {
        candidate.push('_');
    }
    *alias = candidate;
}

fn from_clause(base: &Base) -> Result<String, Refusal> {
    match base {
        Base::Table { name, alias, .. } if name == alias => Ok(format!("FROM {}", quote(name)?)),
        Base::Table { name, alias, .. } => {
            Ok(format!("FROM {} AS {}", quote(name)?, quote(alias)?))
        }
        Base::Inline { sql, alias, .. } => Ok(format!("FROM (\n{sql}\n) AS {}", quote(alias)?)),
    }
}

fn implicit_line(join: &ImplicitJoin) -> String {
    format!(
        "LEFT JOIN {} AS {} ON {} = {}",
        join.table, join.alias, join.left, join.right
    )
}

/// The stage's own joins, in the order it declares them.
fn explicit_joins(scope: &mut Scope<'_>) -> Result<Vec<String>, Refusal> {
    let joins = scope.joins;
    let mut lines = Vec::with_capacity(joins.len());
    for (index, join) in joins.iter().enumerate() {
        lines.push(join_line(scope, join, index)?);
    }
    Ok(lines)
}

fn join_line(scope: &mut Scope<'_>, join: &Join, index: usize) -> Result<String, Refusal> {
    let table = super::live_table(scope.catalog, join.table)?;
    let taken = scope
        .joins
        .iter()
        .take(index)
        .any(|j| j.alias == join.alias);
    if taken {
        return Err(Refusal::Cannot("a join alias that repeats another name"));
    }
    let seen = scope.implicit.len();
    let mut on = Vec::with_capacity(join.conditions.len());
    for (left, right) in &join.conditions {
        let (left, right) = (scope.expr(left)?, scope.expr(right)?);
        on.push(format!("{} = {}", left.text, right.text));
    }
    if on.is_empty() {
        return Err(Refusal::shape("joins", "at least one condition"));
    }
    if scope.implicit.len() != seen {
        return Err(Refusal::Cannot("an implicit join inside a join condition"));
    }
    let kind = match join.strategy {
        Strategy::Inner => "INNER",
        Strategy::Left => "LEFT",
    };
    Ok(format!(
        "{kind} JOIN {} AS {} ON {}",
        quote(table)?,
        quote(&join.alias)?,
        on.join(" AND ")
    ))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::testing::{fld, refusal, run, sql};
    use crate::mbql::refusal::Refusal;

    #[test]
    fn a_table_with_fields_order_and_limit() {
        let stage = json!({
            "source-table": 10, "fields": [fld(1), fld(2), fld(4)],
            "filters": [["is-null", {}, fld(6)], [">", {}, fld(2), 10]],
            "order-by": [["desc", {}, fld(2)], ["asc", {}, fld(1)]],
            "limit": 25
        });
        let expected = "SELECT `orders`.`id` AS `id`, `orders`.`total` AS `total`, \
                        `orders`.`created_at` AS `created_at`\n\
                        FROM `orders`\n\
                        WHERE `orders`.`note` IS NULL AND `orders`.`total` > 10\n\
                        ORDER BY `orders`.`total` DESC, `orders`.`id`\n\
                        LIMIT 25";
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn the_result_lists_its_column_names_and_kinds() {
        let stage = json!({"source-table": 10, "fields": [fld(1), fld(3)]});
        let columns = run(vec![stage]).unwrap().columns.unwrap();
        let names: Vec<_> = columns.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, ["id", "status"]);
    }

    #[test]
    fn a_table_with_a_space_in_its_name_is_quoted() {
        let stage = json!({"source-table": 12, "fields": [fld(31)]});
        assert_eq!(
            sql(stage),
            "SELECT `order items`.`qty` AS `qty`\nFROM `order items`"
        );
    }

    #[test]
    fn two_columns_with_one_name_get_a_number() {
        let stage = json!({"source-table": 10, "fields": [fld(1), fld(1), fld(1)]});
        let columns = run(vec![stage]).unwrap().columns.unwrap();
        let names: Vec<_> = columns.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, ["id", "id_2", "id_3"]);
    }

    #[test]
    fn an_expression_in_fields_is_named_as_the_question_names_it() {
        let stage = json!({
            "source-table": 10,
            "expressions": [["coalesce", {"lib/expression-name": "Safe note"}, fld(6), "none"]],
            "fields": [fld(1), ["expression", {"base-type": "type/Text"}, "Safe note"]]
        });
        let expected = "SELECT `orders`.`id` AS `id`, \
                        COALESCE(`orders`.`note`, 'none') AS `Safe note`\nFROM `orders`";
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn a_fields_list_on_a_stage_that_summarises_is_ignored() {
        let summary = json!({"source-table": 10, "breakout": [fld(3)],
            "aggregation": [["count", {"lib/uuid": "c"}]]});
        let mut listed = summary.clone();
        listed["fields"] = json!([fld(1), fld(2)]);
        assert_eq!(sql(listed), sql(summary));
    }

    #[test]
    fn a_table_without_a_fields_list_is_not_translated() {
        let err = refusal(json!({"source-table": 10}));
        assert!(
            matches!(err, Refusal::Cannot(why) if why.contains("fields list")),
            "{err:?}"
        );
    }

    #[test]
    fn unknown_tables_columns_and_names_are_refused() {
        assert_eq!(
            refusal(json!({"source-table": 77, "fields": []})),
            Refusal::UnknownTable(77)
        );
        let stage = json!({"source-table": 10, "fields": [fld(1000)]});
        assert_eq!(refusal(stage), Refusal::UnknownField(1000));
        let other_table = json!({"source-table": 10, "fields": [fld(21)]});
        assert!(matches!(refusal(other_table), Refusal::Cannot(_)));
        let backtick = json!({"source-table": 10, "fields": [fld(99)]});
        assert_eq!(refusal(backtick), Refusal::Backtick("bad`name".to_owned()));
        let unknown_expression = json!({"source-table": 10,
            "fields": [["expression", {}, "Nope"]]});
        assert_eq!(
            refusal(unknown_expression),
            Refusal::UnknownColumn("Nope".to_owned())
        );
    }
}

#[cfg(test)]
mod summary_tests {
    use serde_json::{Value, json};

    use super::super::testing::{fld, refusal, run, sql};
    use crate::mbql::refusal::Refusal;

    fn count(uuid: &str) -> Value {
        json!(["count", {"lib/uuid": uuid}])
    }

    fn agg(name: &str, field: i64, uuid: &str) -> Value {
        json!([name, {"lib/uuid": uuid}, fld(field)])
    }

    fn by_unit(field: i64, unit: &str) -> Value {
        let mut f = fld(field);
        f[1]["temporal-unit"] = json!(unit);
        f
    }

    #[test]
    fn a_count_by_a_column_is_ordered_by_that_column() {
        let stage = json!({"source-table": 10, "aggregation": [count("a")], "breakout": [fld(3)]});
        let expected = "SELECT `orders`.`status` AS `status`, COUNT(*) AS `count`\n\
                        FROM `orders`\n\
                        GROUP BY `orders`.`status`\n\
                        ORDER BY `orders`.`status`";
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn every_summary_takes_the_name_metabase_gives_it() {
        let aggregations = [
            agg("sum", 2, "a"),
            agg("avg", 2, "b"),
            agg("min", 2, "c"),
            agg("max", 2, "d"),
            agg("distinct", 8, "e"),
            count("f"),
        ];
        let stage = json!({"source-table": 10, "aggregation": aggregations});
        let expected = "SELECT SUM(`orders`.`total`) AS `sum`, AVG(`orders`.`total`) AS `avg`, \
                        MIN(`orders`.`total`) AS `min`, MAX(`orders`.`total`) AS `max`, \
                        COUNT(DISTINCT `orders`.`customer_id`) AS `count`, COUNT(*) AS `count_2`\n\
                        FROM `orders`";
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn two_summaries_with_one_name_are_numbered() {
        let aggregations = [agg("sum", 2, "a"), agg("sum", 1, "b"), agg("sum", 31, "c")];
        let stage = json!({"source-table": 10, "aggregation": aggregations[..2]});
        let columns = run(vec![stage]).unwrap().columns.unwrap();
        let names: Vec<_> = columns.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, ["sum", "sum_2"]);
        let stage = json!({"source-table": 10, "aggregation": [agg("sum", 2, "a"), agg("sum", 1, "b"), agg("sum", 2, "c")]});
        let columns = run(vec![stage]).unwrap().columns.unwrap();
        let names: Vec<_> = columns.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, ["sum", "sum_2", "sum_3"]);
    }

    #[test]
    fn every_date_unit_returns_the_first_day_of_the_period() {
        let units = [
            ("day", "DATE(`orders`.`created_at`)"),
            (
                "month",
                "CAST(DATE_FORMAT(`orders`.`created_at`, '%Y-%m-01') AS DATE)",
            ),
            (
                "quarter",
                "MAKEDATE(YEAR(`orders`.`created_at`), 1) + INTERVAL (QUARTER(`orders`.`created_at`) - 1) QUARTER",
            ),
            ("year", "MAKEDATE(YEAR(`orders`.`created_at`), 1)"),
        ];
        for (unit, bucket) in units {
            let stage = json!({"source-table": 10, "aggregation": [count("a")], "breakout": [by_unit(4, unit)]});
            let expected = format!(
                "SELECT {bucket} AS `created_at`, COUNT(*) AS `count`\nFROM `orders`\n\
                 GROUP BY {bucket}\nORDER BY {bucket}"
            );
            assert_eq!(sql(stage), expected, "{unit}");
        }
    }

    #[test]
    fn breakouts_come_first_and_the_same_column_twice_is_numbered() {
        let stage = json!({"source-table": 10, "aggregation": [count("a")],
            "breakout": [by_unit(4, "month"), fld(3), by_unit(4, "year")]});
        let result = run(vec![stage]).unwrap();
        let names: Vec<_> = result
            .columns
            .unwrap()
            .iter()
            .map(|c| c.name.clone())
            .collect();
        assert_eq!(names, ["created_at", "status", "created_at_2", "count"]);
        assert!(result.sql.contains("\nORDER BY CAST(DATE_FORMAT(`orders`.`created_at`, '%Y-%m-01') AS DATE), `orders`.`status`, MAKEDATE("));
    }

    #[test]
    fn an_explicit_order_comes_first_and_breakouts_not_in_it_follow() {
        let stage = json!({"source-table": 10, "aggregation": [count("a")], "breakout": [fld(3), fld(9)],
            "order-by": [["desc", {}, ["aggregation", {"lib/source-name": "count"}, "a"]]]});
        let sql = sql(stage);
        assert!(
            sql.ends_with("\nORDER BY COUNT(*) DESC, `orders`.`status`, `orders`.`kind`"),
            "{sql}"
        );
        let by_breakout = json!({"source-table": 10, "aggregation": [count("a")], "breakout": [fld(3), fld(9)],
            "order-by": [["desc", {}, fld(9)]]});
        let sql = super::super::testing::sql(by_breakout);
        assert!(
            sql.ends_with("\nORDER BY `orders`.`kind` DESC, `orders`.`status`"),
            "{sql}"
        );
    }

    #[test]
    fn an_order_on_a_summary_repeats_its_expression() {
        let stage = json!({"source-table": 10, "aggregation": [agg("sum", 2, "s"), count("c")],
            "breakout": [fld(3)], "limit": 5,
            "order-by": [["desc", {}, ["aggregation", {}, "s"]]]});
        let expected = "SELECT `orders`.`status` AS `status`, SUM(`orders`.`total`) AS `sum`, COUNT(*) AS `count`\n\
                        FROM `orders`\nGROUP BY `orders`.`status`\n\
                        ORDER BY SUM(`orders`.`total`) DESC, `orders`.`status`\nLIMIT 5";
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn filters_apply_before_the_grouping() {
        let stage = json!({"source-table": 10, "aggregation": [agg("sum", 2, "s")],
            "filters": [["!=", {}, fld(3), "void"]]});
        let expected = "SELECT SUM(`orders`.`total`) AS `sum`\nFROM `orders`\n\
                        WHERE (`orders`.`status` <> 'void' OR `orders`.`status` IS NULL)";
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn expressions_group_summarise_and_order() {
        let size = json!(["case", {"lib/expression-name": "Size"},
            [[[">", {}, fld(2), 100], "big"]], "small"]);
        let stage = json!({"source-table": 10, "expressions": [size],
            "aggregation": [count("a")],
            "breakout": [["expression", {"base-type": "type/Text"}, "Size"]]});
        let case = "CASE WHEN `orders`.`total` > 100 THEN 'big' ELSE 'small' END";
        let expected = format!(
            "SELECT {case} AS `Size`, COUNT(*) AS `count`\nFROM `orders`\nGROUP BY {case}\nORDER BY {case}"
        );
        assert_eq!(sql(stage), expected);

        let double = json!(["*", {"lib/expression-name": "Double"}, fld(2), 2]);
        let stage = json!({"source-table": 10, "expressions": [double],
            "aggregation": [["sum", {"lib/uuid": "s"}, ["expression", {}, "Double"]]]});
        assert_eq!(
            sql(stage),
            "SELECT SUM((`orders`.`total` * 2)) AS `sum`\nFROM `orders`"
        );
    }

    #[test]
    fn datetime_diff_now_and_coalesce_calculate() {
        let age = json!(["datetime-diff", {"lib/expression-name": "Age"}, by_unit_none(4), ["now", {}], "year"]);
        let stage = json!({"source-table": 10, "expressions": [age],
            "aggregation": [["max", {"lib/uuid": "m"}, ["expression", {}, "Age"]]]});
        assert_eq!(
            sql(stage),
            "SELECT MAX(TIMESTAMPDIFF(YEAR, `orders`.`created_at`, NOW())) AS `max`\nFROM `orders`"
        );
    }

    fn by_unit_none(field: i64) -> Value {
        fld(field)
    }

    #[test]
    fn summaries_the_rules_do_not_cover_are_refused() {
        let text_sum = json!({"source-table": 10, "aggregation": [agg("sum", 3, "a")]});
        assert!(matches!(refusal(text_sum), Refusal::Type { .. }));
        let unknown = json!({"source-table": 10, "aggregation": [count("a")],
            "order-by": [["asc", {}, ["aggregation", {}, "zzz"]]]});
        assert!(matches!(refusal(unknown), Refusal::Cannot(_)));
        let text_diff =
            json!(["datetime-diff", {"lib/expression-name": "x"}, fld(3), ["now", {}], "year"]);
        let stage = json!({"source-table": 10, "expressions": [text_diff], "fields": [["expression", {}, "x"]]});
        assert!(matches!(refusal(stage), Refusal::Type { .. }));
        let text_math = json!(["+", {"lib/expression-name": "x"}, fld(3), 1]);
        let stage = json!({"source-table": 10, "expressions": [text_math], "fields": [["expression", {}, "x"]]});
        assert!(matches!(refusal(stage), Refusal::Type { .. }));
        let metric = json!({"source-table": 10, "aggregation": [["metric", {"lib/uuid": "m"}, 5]]});
        assert_eq!(refusal(metric), Refusal::Unsupported("metric".to_owned()));
        let binned = json!(["field", {"binning": {"strategy": "default"}}, 2]);
        let binning =
            json!({"source-table": 10, "aggregation": [count("a")], "breakout": [binned]});
        assert_eq!(refusal(binning), Refusal::Unsupported("binning".to_owned()));
        let week = json!({"source-table": 10, "aggregation": [count("a")], "breakout": [by_unit(4, "week")]});
        assert_eq!(refusal(week), Refusal::Unsupported("week".to_owned()));
    }
}
