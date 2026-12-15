//! Writes the SQL of a read question: one `SELECT` per stage, each stage
//! reading the one before as a subquery.

mod bucket;
mod civil;
mod coltype;
mod cond;
mod definition;
mod expr;
mod ident;
mod interval;
// Two attributes, not `all(...)`: clippy only lets a test module unwrap when
// the attribute is exactly `cfg(test)`.
#[cfg(feature = "live-db")]
#[cfg(test)]
mod live;
mod param;
mod scope;
mod select;
mod stage;
mod summary;
#[cfg(test)]
mod testing;

pub(crate) use self::definition::Unfit;
use self::scope::Base;
pub(crate) use self::scope::OutCol;
use super::ast::{Query, Source};
use super::catalog::Catalog;
use super::refusal::Refusal;
use super::source::{self, Definition};
use super::{Context, Param};
use crate::classify::CardVariable;
use crate::export::Card;
use bi_store::builder::BuilderDef;

/// A question may be built on a question that is built on a question; past
/// this many it is refused, so a loop cannot run away.
const MAX_LEVELS: usize = 3;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Translated {
    pub(crate) sql: String,
    /// `None` when the result's columns are not known, as for a source that
    /// is a SQL question.
    pub(crate) columns: Option<Vec<OutCol>>,
    /// How many of the first columns are breakouts; the summaries follow.
    pub(crate) breakouts: usize,
    pub(crate) aggregations: usize,
    /// The final stage's sole measure, if adding its cells would give invalid totals.
    pub(crate) non_additive_alias: Option<String>,
    /// The variables of the dashboard filters mapped to the question.
    pub(crate) variables: Vec<CardVariable>,
    /// The question as the builder writes it, or why it does not fit. The
    /// SQL above is what the card runs either way.
    pub(crate) definition: Result<BuilderDef, Unfit>,
}

/// `level` counts the questions from the top one (1) down to this one.
pub(super) fn translate_card(
    ctx: &Context<'_>,
    card: &Card,
    level: usize,
    params: &[Param],
) -> Result<Translated, Refusal> {
    if level > MAX_LEVELS {
        return Err(Refusal::Cannot(
            "questions built on questions more than 3 deep",
        ));
    }
    match source::of(card)? {
        Definition::Builder(query) => translate_query(ctx, &query, card.database_id, level, params),
        Definition::Sql(sql) => Ok(Translated {
            sql: sql
                .trim()
                .trim_end_matches([';', ' ', '\n', '\t', '\r'])
                .to_owned(),
            columns: None,
            breakouts: 0,
            aggregations: 0,
            non_additive_alias: None,
            variables: Vec::new(),
            definition: Err(Unfit::Shape("a SQL question")),
        }),
    }
}

/// The name of a table a question reads. Metabase renames a table it
/// archives, and the database no longer has it under either name.
fn live_table(catalog: &Catalog, id: i64) -> Result<&str, Refusal> {
    let name = catalog.table(id).ok_or(Refusal::UnknownTable(id))?;
    if name.contains("__mbarchiv__") {
        return Err(Refusal::Cannot("a table Metabase archived"));
    }
    Ok(name)
}

fn translate_query(
    ctx: &Context<'_>,
    query: &Query,
    database: Option<i64>,
    level: usize,
    params: &[Param],
) -> Result<Translated, Refusal> {
    if params.iter().any(|p| p.stage >= query.stages.len()) {
        return Err(Refusal::Cannot(
            "a filter mapped to a stage the question does not have",
        ));
    }
    let mut previous: Option<Translated> = None;
    let mut variables = Vec::new();
    for (index, stage) in query.stages.iter().enumerate() {
        let base = match (&stage.source, previous.take()) {
            (Source::Table(id), None) => {
                let name = live_table(ctx.catalog, *id)?.to_owned();
                Base::Table {
                    id: *id,
                    alias: name.clone(),
                    name,
                }
            }
            (Source::Card(id), None) => card_base(ctx, *id, database, level)?,
            (Source::Previous, Some(before)) => Base::Inline {
                sql: before.sql,
                alias: format!("stage {index}"),
                columns: before.columns,
            },
            _ => return Err(Refusal::shape("stage", "a source that fits its place")),
        };
        let here: Vec<&Param> = params.iter().filter(|p| p.stage == index).collect();
        let mut built = stage::build(ctx.catalog, stage, base, &here)?;
        variables.append(&mut built.variables);
        previous = Some(built);
    }
    let mut last = previous.ok_or_else(|| Refusal::shape("stages", "at least one stage"))?;
    last.variables = variables;
    if query.stages.len() > 1 {
        last.definition = Err(Unfit::Shape("a question with more than one stage"));
    }
    Ok(last)
}

/// Another question as the stage's source: its SQL in parentheses.
fn card_base(
    ctx: &Context<'_>,
    id: i64,
    database: Option<i64>,
    level: usize,
) -> Result<Base, Refusal> {
    let card = ctx.card(id).ok_or(Refusal::Cannot(
        "a source question the export does not hold",
    ))?;
    if card.database_id != database {
        return Err(Refusal::Cannot("a source question from another database"));
    }
    let inner = translate_card(ctx, card, level + 1, &[])?;
    Ok(Base::Inline {
        sql: inner.sql,
        alias: format!("question {id}"),
        columns: inner.columns,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::testing::{TOP, card, fld, joined, native, run, run_with, sql, translate_cards};
    use crate::mbql::refusal::Refusal;

    fn by_name(name: &str, base: &str) -> Value {
        json!(["field", {"base-type": base}, name])
    }

    fn count() -> Value {
        json!(["count", {"lib/uuid": "c"}])
    }

    fn join(alias: &str, table: i64, left: Value, right: Value, strategy: &str) -> Value {
        json!({"alias": alias, "strategy": strategy, "fields": "all",
               "conditions": [["=", {}, left, right]],
               "stages": [{"lib/type": "mbql.stage/mbql", "source-table": table}]})
    }

    fn two_joins() -> Value {
        json!({
            "source-table": 10,
            "joins": [
                join("Customers", 11, fld(8), joined(20, "Customers"), "left-join"),
                join("Items", 12, joined(30, "Items"), fld(1), "inner-join"),
            ],
            "aggregation": [["sum", {"lib/uuid": "s"}, joined(31, "Items")]],
            "breakout": [joined(22, "Customers")],
            "filters": [["!=", {}, joined(22, "Customers"), "x"]]
        })
    }

    #[test]
    fn two_joins_a_grouping_and_a_condition_on_joined_columns() {
        let expected = "SELECT `Customers`.`region` AS `Customers__region`, SUM(`Items`.`qty`) AS `sum`\n\
            FROM `orders`\n\
            LEFT JOIN `customers` AS `Customers` ON `orders`.`customer_id` = `Customers`.`id`\n\
            INNER JOIN `order items` AS `Items` ON `Items`.`order_id` = `orders`.`id`\n\
            WHERE (`Customers`.`region` <> 'x' OR `Customers`.`region` IS NULL)\n\
            GROUP BY `Customers`.`region`\nORDER BY `Customers`.`region`";
        assert_eq!(sql(two_joins()), expected);
    }

    fn listed_with_join(fields: &str, stage_fields: Value) -> Value {
        let mut j = join(
            "Customers",
            11,
            fld(8),
            joined(20, "Customers"),
            "left-join",
        );
        j["fields"] = json!(fields);
        json!({"source-table": 10, "joins": [j],
               "expressions": [["*", {"lib/expression-name": "Double"}, fld(2), 2]],
               "fields": stage_fields})
    }

    const LISTED_FROM: &str = "\nFROM `orders`\n\
        LEFT JOIN `customers` AS `Customers` ON `orders`.`customer_id` = `Customers`.`id`";

    #[test]
    fn a_join_that_adds_no_columns_leaves_the_listed_ones_alone() {
        let stage = listed_with_join("none", json!([fld(1), joined(21, "Customers")]));
        let expected = format!(
            "SELECT `orders`.`id` AS `id`, `Customers`.`name` AS `Customers__name`{LISTED_FROM}"
        );
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn a_stages_fields_come_first_then_what_the_join_adds_that_they_do_not_list() {
        let stage = listed_with_join(
            "all",
            json!([
                fld(1),
                ["expression", {}, "Double"],
                joined(21, "Customers")
            ]),
        );
        let expected = format!(
            "SELECT `orders`.`id` AS `id`, (`orders`.`total` * 2) AS `Double`, \
            `Customers`.`name` AS `Customers__name`, `Customers`.`id` AS `Customers__id`, \
            `Customers`.`region` AS `Customers__region`, \
            `Customers`.`joined_on` AS `Customers__joined_on`{LISTED_FROM}"
        );
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn a_join_that_lists_columns_adds_them_after_the_stages_fields() {
        let mut stage = listed_with_join("all", json!([fld(1)]));
        stage["joins"][0]["fields"] = json!([joined(22, "Customers"), joined(21, "Customers")]);
        let expected = format!(
            "SELECT `orders`.`id` AS `id`, `Customers`.`region` AS `Customers__region`, \
            `Customers`.`name` AS `Customers__name`{LISTED_FROM}"
        );
        assert_eq!(sql(stage), expected);
    }

    /// Question 2000 lists the orders' id and customer; the question under
    /// test joins customers to its rows.
    fn rows_joined_to_customers(fields: Option<&str>) -> crate::mbql::Translated {
        let source = card(
            2000,
            vec![json!({"source-table": 10, "fields": [fld(1), fld(8)]})],
        );
        let key = by_name("customer_id", "type/Integer");
        let mut j = join("Customers", 11, key, joined(20, "Customers"), "left-join");
        match fields {
            Some(word) => j["fields"] = json!(word),
            None => {
                j.as_object_mut().unwrap().remove("fields");
            }
        }
        let outer = json!({"source-card": 2000, "joins": [j]});
        run_with(vec![outer], vec![source]).unwrap()
    }

    #[test]
    fn a_join_adds_its_tables_visible_columns_named_after_the_join() {
        let expected = "SELECT `question 2000`.`id` AS `id`, `question 2000`.`customer_id` AS `customer_id`, \
            `Customers`.`id` AS `Customers__id`, `Customers`.`name` AS `Customers__name`, \
            `Customers`.`region` AS `Customers__region`, `Customers`.`joined_on` AS `Customers__joined_on`";
        for fields in [Some("all"), None] {
            let translated = rows_joined_to_customers(fields);
            assert!(translated.sql.starts_with(expected), "{}", translated.sql);
            let names: Vec<_> = translated
                .columns
                .unwrap()
                .into_iter()
                .map(|c| c.name)
                .collect();
            assert_eq!(names.len(), 6);
            assert_eq!(names[2], "Customers__id");
        }
        let none = rows_joined_to_customers(Some("none"));
        assert!(!none.sql.contains("Customers__"), "{}", none.sql);
    }

    #[test]
    fn without_fields_the_expressions_come_before_what_a_join_adds() {
        let source = card(
            2000,
            vec![json!({"source-table": 10, "fields": [fld(1), fld(8)]})],
        );
        let key = by_name("customer_id", "type/Integer");
        let id = by_name("id", "type/Integer");
        let mut j = join("Customers", 11, key, joined(20, "Customers"), "left-join");
        j["fields"] = json!([joined(21, "Customers")]);
        let outer = json!({"source-card": 2000, "joins": [j],
            "expressions": [["+", {"lib/expression-name": "Next"}, id, 1]]});
        let sql = run_with(vec![outer], vec![source]).unwrap().sql;
        let order: Vec<_> = ["`id`", "`customer_id`", "`Next`", "`Customers__name`"]
            .iter()
            .map(|n| sql.find(&format!("AS {n}")).unwrap())
            .collect();
        assert!(order.windows(2).all(|w| w[0] < w[1]), "{sql}");
    }

    #[test]
    fn a_question_built_on_another_finds_a_joined_column_by_the_joins_name() {
        let mut j = join(
            "Customers",
            11,
            fld(8),
            joined(20, "Customers"),
            "left-join",
        );
        j["fields"] = json!("none");
        let source = card(
            2000,
            vec![json!({"source-table": 10, "joins": [j],
                        "fields": [fld(1), joined(21, "Customers")]})],
        );
        let outer = json!({"source-card": 2000,
                           "fields": [["field", {"base-type": "type/Text"}, "Customers__name"]]});
        let sql = run_with(vec![outer], vec![source]).unwrap().sql;
        assert!(sql.contains("`Customers__name`"), "{sql}");
    }

    #[test]
    fn a_column_through_a_foreign_key_joins_its_table_once() {
        let mut name = fld(21);
        name[1]["source-field"] = json!(8);
        let mut region = fld(22);
        region[1]["source-field"] = json!(8);
        let stage = json!({"source-table": 10, "aggregation": [count()], "breakout": [name],
                           "filters": [["=", {}, region, "north"]]});
        let alias = "`customers via customer_id`";
        let expected = format!(
            "SELECT {alias}.`name` AS `name`, COUNT(*) AS `count`\nFROM `orders`\n\
             LEFT JOIN `customers` AS {alias} ON `orders`.`customer_id` = {alias}.`id`\n\
             WHERE {alias}.`region` = 'north'\nGROUP BY {alias}.`name`\nORDER BY {alias}.`name`"
        );
        assert_eq!(sql(stage), expected);
    }

    #[test]
    fn a_foreign_key_without_a_target_in_the_export_is_refused() {
        let mut other = fld(32);
        other[1]["source-field"] = json!(33);
        let stage = json!({"source-table": 12, "fields": [other]});
        assert_eq!(
            run(vec![stage]).unwrap_err(),
            Refusal::NoForeignKeyTarget(33)
        );
        let mut unknown = fld(21);
        unknown[1]["source-field"] = json!(5000);
        let stage = json!({"source-table": 10, "fields": [unknown]});
        assert_eq!(run(vec![stage]).unwrap_err(), Refusal::UnknownField(5000));
        let mut wrong_table = fld(32);
        wrong_table[1]["source-field"] = json!(8);
        let stage = json!({"source-table": 10, "fields": [wrong_table]});
        assert!(matches!(run(vec![stage]), Err(Refusal::Cannot(_))));
    }

    #[test]
    fn a_join_alias_equal_to_the_base_table_gives_the_base_table_another_alias() {
        let stage = json!({"source-table": 10, "aggregation": [count()],
            "joins": [join("Orders", 10, fld(1), joined(1, "Orders"), "left-join")],
            "breakout": [joined(2, "Orders")]});
        let expected = "SELECT `Orders`.`total` AS `Orders__total`, COUNT(*) AS `count`\n\
            FROM `orders` AS `orders (base)`\n\
            LEFT JOIN `orders` AS `Orders` ON `orders (base)`.`id` = `Orders`.`id`\n\
            GROUP BY `Orders`.`total`\nORDER BY `Orders`.`total`";
        assert_eq!(sql(stage), expected);
        let twice = json!({"source-table": 10, "aggregation": [count()], "joins": [
            join("Orders", 10, fld(1), joined(1, "Orders"), "left-join"),
            join("Orders", 10, fld(1), joined(1, "Orders"), "left-join")]});
        assert!(matches!(run(vec![twice]), Err(Refusal::Cannot(_))));
    }

    #[test]
    fn a_text_constant_on_either_side_of_a_join_condition_is_written_as_text() {
        let text = |value: &str| {
            json!(["value", {"lib/uuid": "v", "base-type": "type/Text",
            "effective-type": "type/Text"}, value])
        };
        let stage = |left: Value, right: Value| {
            json!({"source-table": 10, "aggregation": [count()],
                "joins": [join("C", 11, left, right, "inner-join")]})
        };
        let on = |text: String| {
            format!(
                "SELECT COUNT(*) AS `count`\nFROM `orders`\n\
                 INNER JOIN `customers` AS `C` ON {text}"
            )
        };
        assert_eq!(
            sql(stage(text("it's"), joined(22, "C"))),
            on("'it''s' = `C`.`region`".to_owned())
        );
        assert_eq!(
            sql(stage(joined(22, "C"), text("gold"))),
            on("`C`.`region` = 'gold'".to_owned())
        );
        let numeric = json!(["value", {"base-type": "type/Integer"}, 3]);
        assert!(run(vec![stage(numeric, joined(22, "C"))]).is_err());
        assert!(run(vec![stage(text("a"), text("b"))]).is_err());
    }

    #[test]
    fn a_key_unfolded_from_a_json_column_is_read_with_json_extract() {
        let stage = json!({"source-table": 14, "aggregation": [count()],
            "breakout": [fld(52)], "filters": [["=", {}, fld(51), "it's"]]});
        let expected = "SELECT JSON_UNQUOTE(JSON_EXTRACT(`docs`.`doc`, '$.\"b\".\"c\"')) AS `doc \u{2192} b \u{2192} c`, \
            COUNT(*) AS `count`\nFROM `docs`\n\
            WHERE JSON_UNQUOTE(JSON_EXTRACT(`docs`.`doc`, '$.\"a\"')) = 'it''s'\n\
            GROUP BY JSON_UNQUOTE(JSON_EXTRACT(`docs`.`doc`, '$.\"b\".\"c\"'))\n\
            ORDER BY JSON_UNQUOTE(JSON_EXTRACT(`docs`.`doc`, '$.\"b\".\"c\"'))";
        assert_eq!(sql(stage), expected);
        let number = json!({"source-table": 14, "aggregation": [count()], "breakout": [fld(53)]});
        assert!(matches!(
            run(vec![number]),
            Err(Refusal::Cannot(why)) if why.contains("a column inside a JSON value")
        ));
    }

    #[test]
    fn a_table_metabase_archived_is_refused_as_source_and_as_join() {
        let archived = |stage: Value| {
            matches!(run(vec![stage]),
                Err(Refusal::Cannot(why)) if why.contains("a table Metabase archived"))
        };
        assert!(archived(
            json!({"source-table": 15, "aggregation": [count()]})
        ));
        let joined_table = json!({"source-table": 10, "aggregation": [count()],
            "joins": [join("C", 15, fld(8), joined(20, "C"), "left-join")]});
        assert!(archived(joined_table));
    }

    #[test]
    fn join_names_that_clash_or_do_not_exist_are_refused() {
        let twice = json!({"source-table": 10, "aggregation": [count()], "joins": [
            join("C", 11, fld(8), joined(20, "C"), "left-join"),
            join("C", 11, fld(8), joined(20, "C"), "left-join")]});
        assert!(matches!(run(vec![twice]), Err(Refusal::Cannot(_))));
        let no_table = json!({"source-table": 10, "aggregation": [count()],
            "joins": [join("C", 77, fld(8), joined(20, "C"), "left-join")]});
        assert_eq!(run(vec![no_table]).unwrap_err(), Refusal::UnknownTable(77));
        let no_alias = json!({"source-table": 10, "aggregation": [count()],
            "breakout": [joined(22, "Nobody")]});
        assert!(matches!(run(vec![no_alias]), Err(Refusal::Cannot(_))));
        let wrong_table = json!({"source-table": 10, "aggregation": [count()],
            "joins": [join("C", 11, fld(8), joined(20, "C"), "left-join")],
            "breakout": [joined(32, "C")]});
        assert!(matches!(run(vec![wrong_table]), Err(Refusal::Cannot(_))));
    }

    fn by_status() -> Value {
        card(
            1,
            vec![json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]})],
        )
    }

    #[test]
    fn a_question_on_a_question_reads_it_as_a_subquery() {
        let stage = json!({"source-card": 1,
            "filters": [[">", {}, by_name("count", "type/Integer"), 5]]});
        let expected = "SELECT `question 1`.`status` AS `status`, `question 1`.`count` AS `count`\n\
            FROM (\n\
            SELECT `orders`.`status` AS `status`, COUNT(*) AS `count`\n\
            FROM `orders`\nGROUP BY `orders`.`status`\nORDER BY `orders`.`status`\n\
            ) AS `question 1`\n\
            WHERE `question 1`.`count` > 5";
        let translated = run_with(vec![stage], vec![by_status()]).unwrap();
        assert_eq!(translated.sql, expected);
        let names: Vec<_> = translated
            .columns
            .unwrap()
            .iter()
            .map(|c| c.name.clone())
            .collect();
        assert_eq!(names, ["status", "count"]);
    }

    #[test]
    fn three_levels_translate_and_four_are_refused() {
        let on = |id: i64, source: i64| {
            card(
                id,
                vec![json!({"source-card": source,
            "filters": [[">", {}, by_name("count", "type/Integer"), 1]]})],
            )
        };
        let cards = vec![by_status(), on(2, 1), on(3, 2), on(4, 3)];
        let three = translate_cards(cards.clone(), 3).unwrap();
        assert_eq!(three.sql.matches("FROM (").count(), 2);
        let err = translate_cards(cards, 4).unwrap_err();
        assert!(
            matches!(err, Refusal::Cannot(why) if why.contains("3 deep")),
            "{err:?}"
        );
        let loops = vec![card(1, vec![json!({"source-card": 1})])];
        assert!(translate_cards(loops, 1).is_err());
    }

    #[test]
    fn a_sql_question_without_variables_is_used_as_it_is() {
        let source = native(5, "SELECT id, total\nFROM orders -- all\n;", json!({}));
        let stage = json!({"source-card": 5, "aggregation": [["sum", {"lib/uuid": "s"},
            by_name("total", "type/Decimal")]], "breakout": [by_name("id", "type/Integer")]});
        let translated = run_with(vec![stage], vec![source]).unwrap();
        let expected = "SELECT `question 5`.`id` AS `id`, SUM(`question 5`.`total`) AS `sum`\n\
            FROM (\nSELECT id, total\nFROM orders -- all\n) AS `question 5`\n\
            GROUP BY `question 5`.`id`\nORDER BY `question 5`.`id`";
        assert_eq!(translated.sql, expected);
    }

    #[test]
    fn a_sql_question_with_variables_is_refused() {
        let tags = json!({"d": {"type": "date", "name": "d"}});
        let with_tag = native(5, "SELECT 1 WHERE d = {{d}}", tags);
        let in_text = native(6, "SELECT 1 [[WHERE 1 = 1]]", json!({}));
        for source in [with_tag, in_text] {
            let id = source["id"].as_i64().unwrap();
            let stage = json!({"source-card": id, "aggregation": [count()]});
            let err = run_with(vec![stage], vec![source]).unwrap_err();
            assert!(
                matches!(err, Refusal::Cannot(why) if why.contains("variables")),
                "{err:?}"
            );
        }
        let stage = json!({"source-card": 99, "aggregation": [count()]});
        assert!(matches!(run(vec![stage]), Err(Refusal::Cannot(_))));
    }

    #[test]
    fn a_source_from_another_database_or_the_old_shape_is_refused() {
        let mut other = by_status();
        other["database_id"] = json!(3);
        let stage = json!({"source-card": 1, "aggregation": [count()]});
        assert!(matches!(
            run_with(vec![stage.clone()], vec![other]),
            Err(Refusal::Cannot(_))
        ));
        let old = json!({"id": 1, "name": "old", "database_id": 2,
            "dataset_query": {"type": "query", "database": 2, "query": {"source-table": 10}}});
        assert_eq!(
            run_with(vec![stage], vec![old]).unwrap_err(),
            Refusal::LegacyQuery
        );
    }

    #[test]
    fn a_second_stage_filters_on_the_result_of_a_summary() {
        let first = json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]});
        let second = json!({"filters": [[">", {}, by_name("count", "type/Integer"), 3]],
            "aggregation": [count()]});
        let expected = "SELECT COUNT(*) AS `count`\nFROM (\n\
            SELECT `orders`.`status` AS `status`, COUNT(*) AS `count`\n\
            FROM `orders`\nGROUP BY `orders`.`status`\nORDER BY `orders`.`status`\n\
            ) AS `stage 1`\nWHERE `stage 1`.`count` > 3";
        assert_eq!(run(vec![first, second]).unwrap().sql, expected);
    }

    #[test]
    fn a_second_stage_without_a_summary_lists_the_columns_before_it() {
        let first = json!({"source-table": 10, "aggregation": [count()], "breakout": [fld(3)]});
        let second = json!({"filters": [["is-null", {}, by_name("status", "type/Text")]],
            "order-by": [["desc", {}, by_name("count", "type/Integer")]], "limit": 3});
        let translated = run(vec![first, second]).unwrap();
        assert!(translated.sql.starts_with(
            "SELECT `stage 1`.`status` AS `status`, `stage 1`.`count` AS `count`\nFROM (\n"
        ));
        assert!(translated.sql.ends_with(
            ") AS `stage 1`\nWHERE `stage 1`.`status` IS NULL\nORDER BY `stage 1`.`count` DESC\nLIMIT 3"
        ));
    }

    #[test]
    fn a_second_stage_can_group_a_date_it_inherits() {
        let mut day = fld(4);
        day[1]["temporal-unit"] = json!("day");
        let first = json!({"source-table": 10, "aggregation": [count()], "breakout": [day]});
        let mut month = by_name("created_at", "type/Date");
        month[1]["temporal-unit"] = json!("month");
        let second = json!({"aggregation": [["sum", {"lib/uuid": "s"}, by_name("count", "type/Integer")]],
            "breakout": [month]});
        let translated = run(vec![first, second]).unwrap();
        let bucket = "CAST(DATE_FORMAT(`stage 1`.`created_at`, '%Y-%m-01') AS DATE)";
        assert!(
            translated.sql.ends_with(&format!(
                ") AS `stage 1`\nGROUP BY {bucket}\nORDER BY {bucket}"
            )),
            "{}",
            translated.sql
        );
        let names: Vec<_> = translated
            .columns
            .unwrap()
            .iter()
            .map(|c| c.name.clone())
            .collect();
        assert_eq!(names, ["created_at", "sum"]);
    }

    #[test]
    fn a_name_the_source_does_not_have_and_a_table_column_by_name_are_refused() {
        let stage = json!({"source-card": 1, "aggregation": [count()],
            "breakout": [by_name("nope", "type/Text")]});
        let err = run_with(vec![stage], vec![by_status()]).unwrap_err();
        assert_eq!(err, Refusal::UnknownColumn("nope".to_owned()));
        let on_table = json!({"source-table": 10, "aggregation": [count()],
            "breakout": [by_name("status", "type/Text")]});
        assert!(matches!(run(vec![on_table]), Err(Refusal::Cannot(_))));
        assert_eq!(TOP, 1000);
    }
}
