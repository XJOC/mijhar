//! Decides whether one Metabase card can become a mijhar widget, and why not
//! when it cannot.

use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap};

use bi_engine::source::SourceKind;
use bi_engine::template::{self, VarKind, Variable};
use bi_engine::{EngineError, guard};
use bi_store::json_fields::FilterKind;

use crate::builder::Output;
use crate::collections::LeftOut;
use crate::export::{Card, DatasetQuery};
use crate::field_filter::{self, FieldFilterSkip};
use crate::mbql::Refusal;
use crate::tags::{Column, Tag};

/// The mijhar project a Metabase database is mapped to with `--map`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Target {
    pub(crate) project_id: i64,
    pub(crate) slug: String,
    pub(crate) db_name: String,
    pub(crate) kind: SourceKind,
}

impl Target {
    pub(crate) const fn mysql(project_id: i64, slug: String, db_name: String) -> Self {
        Self {
            project_id,
            slug,
            db_name,
            kind: SourceKind::MySql,
        }
    }

    /// Both the builder and Field Filter translators emit MySQL syntax.
    pub(crate) fn unsupported_translation_target(&self) -> Option<&'static str> {
        match self.kind {
            SourceKind::MySql => None,
            SourceKind::Postgres => Some("PostgreSQL"),
            SourceKind::Sqlite => Some("SQLite"),
        }
    }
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
    /// A Field Filter that could not be rewritten.
    FieldFilter(FieldFilterSkip),
    Snippet,
    /// `{{#12}}`: the SQL of another question.
    CardReference,
    /// A template tag type this tool does not know, such as `temporal-unit`.
    UnsupportedVariable(String),
    /// `LIKE '%{{x}}%'`: the engine does not replace a variable inside quotes.
    VariableInString,
    /// The card's database has no `--map`; holds the Metabase database id.
    UnmappedDatabase(Option<i64>),
    /// `template::render_for` or `guard::check_for` refused it; holds the engine code.
    Rejected(&'static str),
    /// Its collection is not moved, and no moved dashboard holds it.
    LeftOut(LeftOut),
    /// It moves, but fails the checks of a saved question.
    Content,
    /// A dashboard points at a card the export does not contain.
    MissingCard,
    /// A question built in the query builder that the translator refused.
    Builder(Refusal),
}

/// Which end of a date range Field Filter a variable holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum RangeEnd {
    From,
    To,
}

/// One SQL variable of a card.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CardVariable {
    pub(crate) name: String,
    pub(crate) kind: FilterKind,
    pub(crate) label: String,
    /// Takes a list of values: `IN ({{name}})` from a text Field Filter.
    pub(crate) multiple: bool,
    /// The Metabase tag a dashboard filter maps; a date range Field Filter
    /// becomes two variables with one tag.
    pub(crate) tag: String,
    /// Added after the filter's label, so the two ends of a range differ.
    pub(crate) label_suffix: &'static str,
    /// Set on the two variables a date range Field Filter makes, so the
    /// dashboard can pair them as one period.
    pub(crate) range_end: Option<RangeEnd>,
    /// The real column a text Field Filter compares: where a list of its
    /// values can be read from. `None` for every other variable.
    pub(crate) column: Option<Column>,
    /// The dashboard filter a builder question's mapping gave this variable;
    /// `None` for the variables of a SQL question, whose tags name theirs.
    pub(crate) parameter: Option<String>,
}

impl CardVariable {
    /// A variable that is its own Metabase tag, as a plain SQL variable is.
    pub(crate) fn plain(name: &str, kind: FilterKind, label: String) -> Self {
        CardVariable {
            name: name.to_owned(),
            kind,
            label,
            multiple: false,
            tag: name.to_owned(),
            label_suffix: "",
            range_end: None,
            column: None,
            parameter: None,
        }
    }
}

/// A card that passed every check.
#[derive(Debug)]
pub(crate) struct NativeCard<'a> {
    pub(crate) card: &'a Card,
    /// Owned only when Field Filters were rewritten into it.
    pub(crate) sql: Cow<'a, str>,
    pub(crate) variables: Vec<CardVariable>,
    /// How many Field Filters were rewritten.
    pub(crate) field_filters: usize,
    /// One of them was used inside a Metabase block `[[ ... ]]`.
    pub(crate) field_filter_in_block: bool,
    /// One of them names its column by an alias instead of the real table.
    pub(crate) field_filter_aliased: bool,
    /// The Metabase database the card reads, which `target` maps.
    pub(crate) database: i64,
    pub(crate) target: &'a Target,
    /// Set when the SQL was translated from a question built in the query
    /// builder; says which columns it returns.
    pub(crate) builder: Option<Output>,
    /// The saved question the widget places, when it places one: mijhar's
    /// id, or a negative placeholder until the question is written.
    pub(crate) question: Option<i64>,
}

pub(crate) fn classify<'a>(card: &'a Card, targets: &'a Targets) -> Result<NativeCard<'a>, Skip> {
    let query = card.dataset_query.as_ref().ok_or(Skip::Unrecognized)?;
    let (sql, tags) = native(query)?;
    let rewritten = field_filter::rewrite(sql, tags)?;
    let (database, target) = mapped_database(card, targets)?;
    if rewritten.field_filters > 0
        && let Some(destination) = target.unsupported_translation_target()
    {
        return Err(Skip::FieldFilter(FieldFilterSkip::Destination(destination)));
    }
    check_sql(&rewritten.sql, &rewritten.variables, target)?;
    Ok(NativeCard {
        card,
        sql: rewritten.sql,
        variables: rewritten.variables,
        field_filters: rewritten.field_filters,
        field_filter_in_block: rewritten.in_block,
        field_filter_aliased: rewritten.aliased,
        database,
        target,
        builder: None,
        question: None,
    })
}

/// The Metabase database the card reads and the project it maps to.
pub(crate) fn mapped_database<'a>(
    card: &Card,
    targets: &'a Targets,
) -> Result<(i64, &'a Target), Skip> {
    let database = card
        .database_id
        .or(card.dataset_query.as_ref().and_then(|query| query.database));
    database
        .and_then(|id| Some((id, targets.get(&id)?)))
        .ok_or(Skip::UnmappedDatabase(database))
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

/// The names a dashboard's address already uses for the open tab and for a
/// card, so no filter may carry them (the server refuses them).
pub(crate) fn is_link_param(name: &str) -> bool {
    matches!(name, "tab" | "card")
}

/// The variable a template tag becomes: itself, unless a link already uses
/// that name.
pub(crate) fn filter_name(tag: &str) -> Cow<'_, str> {
    if is_link_param(tag) {
        Cow::Owned(format!("filter_{tag}"))
    } else {
        Cow::Borrowed(tag)
    }
}

/// A tag other than a Field Filter, which `field_filter` handles.
pub(crate) fn variable(name: &str, tag: &Tag) -> Result<CardVariable, Skip> {
    let kind = match tag.kind.as_str() {
        "text" => FilterKind::Text,
        "number" => FilterKind::Number,
        "date" => FilterKind::Date,
        "snippet" => return Err(Skip::Snippet),
        "card" => return Err(Skip::CardReference),
        other => return Err(Skip::UnsupportedVariable(other.to_owned())),
    };
    Ok(CardVariable {
        tag: name.to_owned(),
        ..CardVariable::plain(&filter_name(name), kind, label(name, tag))
    })
}

pub(crate) fn label(name: &str, tag: &Tag) -> String {
    tag.display_name.clone().unwrap_or_else(|| name.to_owned())
}

/// Renders with a sample value for every variable, and two for a list, so
/// optional blocks stay in and the guard sees the largest form of the SQL.
pub(crate) fn check_sql(
    sql: &str,
    variables: &[CardVariable],
    target: &Target,
) -> Result<(), Skip> {
    let text = ["x".to_owned(), "y".to_owned()];
    let number = ["1".to_owned()];
    let date = ["2024-01-01".to_owned()];
    let vars: Vec<Variable<'_>> = variables
        .iter()
        .map(|v| {
            let (kind, values) = match v.kind {
                FilterKind::Text if v.multiple => (VarKind::Text, &text[..]),
                FilterKind::Text => (VarKind::Text, &text[..1]),
                FilterKind::Number => (VarKind::Number, &number[..]),
                FilterKind::Date => (VarKind::Date, &date[..]),
            };
            Variable {
                name: &v.name,
                kind,
                multiple: v.multiple,
                values,
            }
        })
        .collect();
    let rendered = template::render_for(sql, &vars, target.kind).map_err(|e| match e {
        EngineError::TemplateVariableInString => Skip::VariableInString,
        other => Skip::Rejected(other.code()),
    })?;
    guard::check_for(&rendered.sql, &target.db_name, target.kind)
        .map_err(|e| Skip::Rejected(e.code()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn targets() -> Targets {
        let shop = Target::mysql(1, "shop".to_owned(), "shop".to_owned());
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
        let no_widget = Skip::FieldFilter(FieldFilterSkip::NoWidget);
        assert_eq!(outcome("field_filter.json"), Err(no_widget));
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
