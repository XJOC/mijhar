//! Decides whether one Metabase card can become a mijhar widget, and why not
//! when it cannot.

use std::collections::{BTreeMap, HashMap};

use bi_engine::template::{self, VarKind, Variable};
use bi_engine::{EngineError, guard};
use bi_store::json_fields::FilterKind;

use crate::export::{Card, DatasetQuery};
use crate::tags::Tag;

/// The mijhar project a Metabase database is mapped to with `--map`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Target {
    pub(crate) project_id: i64,
    pub(crate) slug: String,
    pub(crate) db_name: String,
}

/// Metabase database id to the project its questions move into.
pub(crate) type Targets = HashMap<i64, Target>;

/// Why a card is not moved. Rendered in Arabic by `report.rs`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Skip {
    /// Built with the query builder: there is no SQL to move.
    GuiQuestion,
    /// Neither `dataset_query` shape this tool knows.
    Unrecognized,
    FieldFilter,
    Snippet,
    /// `{{#12}}`: the SQL of another question.
    CardReference,
    /// A template tag type this tool does not know, such as `temporal-unit`.
    UnsupportedVariable(String),
    /// `LIKE '%{{x}}%'`: the engine does not replace a variable inside quotes.
    VariableInString,
    /// The card's database has no `--map`; holds the Metabase database id.
    UnmappedDatabase(Option<i64>),
    /// `template::render` or `guard::check` refused it; holds the engine code.
    Rejected(&'static str),
    /// On no exported dashboard, so there is nowhere to put it.
    NoDashboard,
    /// A dashboard points at a card the export does not contain.
    MissingCard,
}

/// One SQL variable of a card.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CardVariable {
    pub(crate) name: String,
    pub(crate) kind: FilterKind,
    pub(crate) label: String,
}

/// A card that passed every check.
#[derive(Debug)]
pub(crate) struct NativeCard<'a> {
    pub(crate) card: &'a Card,
    pub(crate) sql: &'a str,
    pub(crate) variables: Vec<CardVariable>,
    pub(crate) target: &'a Target,
}

pub(crate) fn classify<'a>(card: &'a Card, targets: &'a Targets) -> Result<NativeCard<'a>, Skip> {
    let query = card.dataset_query.as_ref().ok_or(Skip::Unrecognized)?;
    let (sql, tags) = native(query)?;
    let variables = variables(tags)?;
    let database = card.database_id.or(query.database);
    let target = database
        .and_then(|id| targets.get(&id))
        .ok_or(Skip::UnmappedDatabase(database))?;
    check_sql(sql, &variables, &target.db_name)?;
    Ok(NativeCard {
        card,
        sql,
        variables,
        target,
    })
}

fn native(query: &DatasetQuery) -> Result<(&str, &BTreeMap<String, Tag>), Skip> {
    // A question saved on top of SQL in the query builder has more stages;
    // its numbers come from those builder stages, not from the SQL alone.
    match query.stages.as_slice() {
        [] => {}
        [stage] if stage.kind.as_deref() == Some("mbql.stage/native") => {
            let sql = stage.native.as_deref().ok_or(Skip::Unrecognized)?;
            return Ok((sql, &stage.tags));
        }
        [stage, ..] if stage.kind.as_deref() == Some("mbql.stage/native") => {
            return Err(Skip::GuiQuestion);
        }
        [stage, ..] if stage.kind.as_deref() == Some("mbql.stage/mbql") => {
            return Err(Skip::GuiQuestion);
        }
        _ => return Err(Skip::Unrecognized),
    }
    match query.kind.as_deref() {
        Some("native") => query
            .native
            .as_ref()
            .and_then(|n| n.query.as_deref().map(|sql| (sql, &n.tags)))
            .ok_or(Skip::Unrecognized),
        Some("query") => Err(Skip::GuiQuestion),
        _ => Err(Skip::Unrecognized),
    }
}

fn variables(tags: &BTreeMap<String, Tag>) -> Result<Vec<CardVariable>, Skip> {
    tags.iter()
        .map(|(name, tag)| {
            let kind = match tag.kind.as_str() {
                "text" => FilterKind::Text,
                "number" => FilterKind::Number,
                "date" => FilterKind::Date,
                "dimension" => return Err(Skip::FieldFilter),
                "snippet" => return Err(Skip::Snippet),
                "card" => return Err(Skip::CardReference),
                other => return Err(Skip::UnsupportedVariable(other.to_owned())),
            };
            Ok(CardVariable {
                name: name.clone(),
                kind,
                label: tag.display_name.clone().unwrap_or_else(|| name.clone()),
            })
        })
        .collect()
}

/// Renders with a sample value for every variable, so optional blocks stay
/// in and the guard sees the largest form of the SQL.
fn check_sql(sql: &str, variables: &[CardVariable], db_name: &str) -> Result<(), Skip> {
    let text = ["x".to_owned()];
    let number = ["1".to_owned()];
    let date = ["2024-01-01".to_owned()];
    let vars: Vec<Variable<'_>> = variables
        .iter()
        .map(|v| {
            let (kind, values) = match v.kind {
                FilterKind::Text => (VarKind::Text, &text),
                FilterKind::Number => (VarKind::Number, &number),
                FilterKind::Date => (VarKind::Date, &date),
            };
            Variable {
                name: &v.name,
                kind,
                multiple: false,
                values,
            }
        })
        .collect();
    let rendered = template::render(sql, &vars).map_err(|e| match e {
        EngineError::TemplateVariableInString => Skip::VariableInString,
        other => Skip::Rejected(other.code()),
    })?;
    guard::check(&rendered.sql, db_name).map_err(|e| Skip::Rejected(e.code()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn targets() -> Targets {
        let shop = Target {
            project_id: 1,
            slug: "shop".to_owned(),
            db_name: "shop".to_owned(),
        };
        HashMap::from([(2, shop)])
    }

    fn card(fixture: &str) -> Card {
        let path = format!(
            "{}/tests/fixtures/cards/{fixture}",
            env!("CARGO_MANIFEST_DIR")
        );
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    fn outcome(fixture: &str) -> Result<Vec<CardVariable>, Skip> {
        let targets = targets();
        let card = card(fixture);
        classify(&card, &targets).map(|native| native.variables)
    }

    #[test]
    fn a_sql_question_moves_with_its_variables() {
        let variables = outcome("native.json").unwrap();
        let names: Vec<&str> = variables.iter().map(|v| v.name.as_str()).collect();
        assert_eq!(names, ["since", "status"]);
        assert_eq!(variables[0].kind, FilterKind::Date);
        assert_eq!(variables[1].label, "Order status");
    }

    #[test]
    fn the_mbql5_shape_reads_like_the_older_one() {
        let variables = outcome("native_mbql5.json").unwrap();
        assert_eq!(variables[0].name, "min");
        assert_eq!(variables[0].kind, FilterKind::Number);
    }

    #[test]
    fn query_builder_questions_do_not_move() {
        assert_eq!(outcome("gui.json"), Err(Skip::GuiQuestion));
        assert_eq!(outcome("gui_mbql5.json"), Err(Skip::GuiQuestion));
        assert_eq!(outcome("gui_on_sql.json"), Err(Skip::GuiQuestion));
    }

    #[test]
    fn field_filters_snippets_and_card_references_do_not_move() {
        assert_eq!(outcome("field_filter.json"), Err(Skip::FieldFilter));
        assert_eq!(outcome("snippet.json"), Err(Skip::Snippet));
        assert_eq!(outcome("card_reference.json"), Err(Skip::CardReference));
    }

    #[test]
    fn an_unknown_variable_type_does_not_move() {
        let expected = Skip::UnsupportedVariable("temporal-unit".to_owned());
        assert_eq!(outcome("temporal_unit.json"), Err(expected));
    }

    #[test]
    fn an_unmapped_database_does_not_move() {
        assert_eq!(
            outcome("other_database.json"),
            Err(Skip::UnmappedDatabase(Some(9)))
        );
    }

    #[test]
    fn sql_the_guard_refuses_does_not_move() {
        assert_eq!(
            outcome("delete.json"),
            Err(Skip::Rejected("sql_not_select"))
        );
        assert_eq!(
            outcome("foreign_database.json"),
            Err(Skip::Rejected("sql_foreign_database"))
        );
    }

    #[test]
    fn a_template_error_does_not_move() {
        assert_eq!(
            outcome("nested_block.json"),
            Err(Skip::Rejected("template_nested_block"))
        );
    }

    #[test]
    fn a_variable_inside_a_string_does_not_move() {
        assert_eq!(
            outcome("variable_in_string.json"),
            Err(Skip::VariableInString)
        );
    }

    #[test]
    fn an_unknown_shape_does_not_move() {
        assert_eq!(outcome("unrecognized.json"), Err(Skip::Unrecognized));
    }
}
