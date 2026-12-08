//! One stage as one `SELECT`.

use super::Translated;
use super::ident::quote;
use super::scope::{Base, ImplicitJoin, OutCol, Scope};
use super::select::{self, Column};
use crate::mbql::ast::{Join, OrderTarget, Stage, Strategy};
use crate::mbql::catalog::Catalog;
use crate::mbql::refusal::Refusal;

pub(super) fn build(catalog: &Catalog, stage: &Stage, base: Base) -> Result<Translated, Refusal> {
    let from = from_clause(&base)?;
    let mut scope = Scope {
        catalog,
        base,
        joins: &stage.joins,
        expressions: &stage.expressions,
        implicit: Vec::new(),
        depth: 0,
    };
    if !stage.aggregations.is_empty() || !stage.breakouts.is_empty() {
        return Err(Refusal::Cannot("a summary"));
    }
    let columns = select::rows(&mut scope, stage)?;
    let joins = explicit_joins(&mut scope)?;
    let mut wheres = Vec::with_capacity(stage.filters.len());
    for filter in &stage.filters {
        wheres.push(scope.filter(filter)?);
    }
    let mut orders = Vec::with_capacity(stage.order_by.len());
    for order in &stage.order_by {
        let OrderTarget::Expr(expr) = &order.target else {
            return Err(Refusal::Cannot(
                "ordering by a summary that the stage does not have",
            ));
        };
        let direction = if order.descending { " DESC" } else { "" };
        orders.push(format!("{}{direction}", scope.expr(expr)?.text));
    }
    let mut lines = vec![select_line(&columns)?, from];
    lines.extend(joins);
    lines.extend(scope.implicit.iter().map(implicit_line));
    if !wheres.is_empty() {
        lines.push(format!("WHERE {}", wheres.join(" AND ")));
    }
    if !orders.is_empty() {
        lines.push(format!("ORDER BY {}", orders.join(", ")));
    }
    if let Some(rows) = stage.limit {
        lines.push(format!("LIMIT {rows}"));
    }
    Ok(Translated {
        sql: lines.join("\n"),
        columns: Some(columns.into_iter().map(|c| c.out).collect::<Vec<OutCol>>()),
    })
}

fn select_line(columns: &[Column]) -> Result<String, Refusal> {
    let lines = columns
        .iter()
        .map(Column::line)
        .collect::<Result<Vec<_>, _>>()?;
    Ok(format!("SELECT {}", lines.join(", ")))
}

fn from_clause(base: &Base) -> Result<String, Refusal> {
    match base {
        Base::Table { name, .. } => Ok(format!("FROM {}", quote(name)?)),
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
    let table = scope
        .catalog
        .table(join.table)
        .ok_or(Refusal::UnknownTable(join.table))?;
    let taken = scope
        .joins
        .iter()
        .take(index)
        .any(|j| j.alias == join.alias);
    let is_base =
        matches!(&scope.base, Base::Table { name, .. } if name.eq_ignore_ascii_case(&join.alias));
    if taken || is_base {
        return Err(Refusal::Cannot("a join alias that repeats another name"));
    }
    let seen = scope.implicit.len();
    let mut on = Vec::with_capacity(join.conditions.len());
    for (left, right) in &join.conditions {
        let (left, right) = (scope.field(left)?, scope.field(right)?);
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
