//! Measures how many Metabase SQL questions `template.rs` and `sqlparser`
//! reject. Shared by the `metabase_risk` example and its fixture test.

use std::collections::BTreeMap;
use std::error::Error;
use std::fmt;
use std::fs;
use std::path::Path;

use bi_engine::template::{self, VarKind, Variable};
use serde::Deserialize;
use serde_json::Value;
use sqlparser::dialect::MySqlDialect;
use sqlparser::parser::Parser;

use crate::census::{Census, Field, FieldFilters};

/// The guard will use this code for SQL `sqlparser` cannot read.
const SQL_UNSUPPORTED: &str = "sql_unsupported";

#[derive(Deserialize)]
struct Card {
    id: Option<i64>,
    dataset_query: Option<DatasetQuery>,
}

/// Both shapes Metabase has used: the older one keeps the SQL in
/// `native.query`; MBQL 5 keeps it in `stages[0].native`.
#[derive(Deserialize)]
struct DatasetQuery {
    #[serde(rename = "type")]
    kind: Option<String>,
    native: Option<Native>,
    #[serde(default)]
    stages: Vec<Stage>,
}

#[derive(Deserialize)]
struct Native {
    query: Option<String>,
    #[serde(rename = "template-tags", default)]
    tags: BTreeMap<String, Tag>,
}

#[derive(Deserialize)]
struct Stage {
    #[serde(rename = "lib/type")]
    kind: Option<String>,
    native: Option<String>,
    #[serde(rename = "template-tags", default)]
    tags: BTreeMap<String, Tag>,
}

/// What a card's `dataset_query` holds, by the rule
/// `tools/metabase-import/src/classify.rs` uses to find a question's SQL.
enum Shape<'a> {
    Sql(&'a str, &'a BTreeMap<String, Tag>),
    SqlWithStages,
    Gui,
    Unrecognized,
}

#[derive(Deserialize)]
pub(crate) struct Tag {
    #[serde(rename = "type")]
    pub(crate) kind: String,
    #[serde(rename = "widget-type")]
    pub(crate) widget_type: Option<String>,
    /// The column a Field Filter filters by. Its shape differs between
    /// Metabase versions, so `census.rs` reads it.
    pub(crate) dimension: Option<Value>,
}

#[derive(Deserialize)]
struct Dashboard {
    #[serde(default)]
    parameters: Vec<Parameter>,
    // Older Metabase versions call the same list `ordered_cards`.
    #[serde(default, alias = "ordered_cards")]
    dashcards: Vec<DashCard>,
}

#[derive(Deserialize)]
struct Parameter {
    id: String,
}

#[derive(Deserialize)]
struct DashCard {
    card_id: Option<i64>,
    #[serde(default)]
    parameter_mappings: Vec<Mapping>,
}

#[derive(Deserialize)]
struct Mapping {
    parameter_id: String,
    target: Option<Value>,
}

#[derive(Debug, Default, PartialEq)]
pub(crate) struct Report {
    pub(crate) cards: usize,
    pub(crate) sql: usize,
    /// SQL with query builder stages on top. Counted apart from `sql`
    /// because the import moves only the SQL, so the numbers would change.
    pub(crate) sql_with_stages: usize,
    pub(crate) gui: usize,
    pub(crate) unrecognized: usize,
    pub(crate) rejected: BTreeMap<&'static str, usize>,
    pub(crate) field_filters: FieldFilters,
    pub(crate) dashboards: usize,
    pub(crate) dashboard_filters: usize,
    pub(crate) mapped_filters: usize,
}

/// Reads `cards.json`, `dashboards/*.json` and `fields.json` as written by
/// `scripts/metabase-export.sh`. Exports made before `fields.json` existed
/// still work: the report says the file is missing.
pub(crate) fn analyze(dir: &Path) -> Result<Report, Box<dyn Error>> {
    let mut report = Report::default();
    let fields_path = dir.join("fields.json");
    let fields: Option<Vec<Field>> = if fields_path.exists() {
        Some(read_json(&fields_path)?)
    } else {
        None
    };
    let mut census = Census::new(fields);
    let cards: Vec<Card> = read_json(&dir.join("cards.json"))?;
    for card in &cards {
        count_card(card, &mut report, &mut census);
    }
    for entry in fs::read_dir(dir.join("dashboards"))? {
        let path = entry?.path();
        if path.extension().is_some_and(|ext| ext == "json") {
            count_dashboard(&read_json(&path)?, &mut report, &mut census);
        }
    }
    report.field_filters = census.finish();
    Ok(report)
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<T, Box<dyn Error>> {
    let text = fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?)
}

fn shape(query: Option<&DatasetQuery>) -> Shape<'_> {
    let Some(query) = query else {
        return Shape::Unrecognized;
    };
    if let [first, rest @ ..] = query.stages.as_slice() {
        return match first.kind.as_deref() {
            Some("mbql.stage/native") if !rest.is_empty() => Shape::SqlWithStages,
            Some("mbql.stage/native") => first
                .native
                .as_deref()
                .map_or(Shape::Unrecognized, |sql| Shape::Sql(sql, &first.tags)),
            Some("mbql.stage/mbql") => Shape::Gui,
            _ => Shape::Unrecognized,
        };
    }
    match query.kind.as_deref() {
        Some("native") => query
            .native
            .as_ref()
            .and_then(|n| n.query.as_deref().map(|sql| Shape::Sql(sql, &n.tags)))
            .unwrap_or(Shape::Unrecognized),
        Some("query") => Shape::Gui,
        _ => Shape::Unrecognized,
    }
}

fn count_card(card: &Card, report: &mut Report, census: &mut Census) {
    report.cards += 1;
    let (sql, tags) = match shape(card.dataset_query.as_ref()) {
        Shape::Sql(sql, tags) => (sql, tags),
        Shape::SqlWithStages => {
            report.sql_with_stages += 1;
            return;
        }
        Shape::Gui => {
            report.gui += 1;
            return;
        }
        Shape::Unrecognized => {
            report.unrecognized += 1;
            return;
        }
    };
    report.sql += 1;
    census.add_question(card.id, tags);
    if let Some(code) = rejection(sql, tags) {
        *report.rejected.entry(code).or_default() += 1;
    }
}

/// Runs the question with every supported variable filled, so optional
/// blocks stay in and `sqlparser` sees the largest form of the SQL. Field
/// Filters, snippets and card references stay undefined on purpose: the
/// template does not support them.
fn rejection(sql: &str, tags: &BTreeMap<String, Tag>) -> Option<&'static str> {
    let text = ["x".to_owned()];
    let number = ["1".to_owned()];
    let date = ["2024-01-01".to_owned()];
    let vars: Vec<Variable<'_>> = tags
        .iter()
        .filter_map(|(name, tag)| {
            let (kind, values) = match tag.kind.as_str() {
                "text" => (VarKind::Text, &text),
                "number" => (VarKind::Number, &number),
                "date" => (VarKind::Date, &date),
                _ => return None,
            };
            Some(Variable {
                name,
                kind,
                multiple: false,
                values,
            })
        })
        .collect();
    match template::render(sql, &vars) {
        Err(e) => Some(e.code()),
        Ok(out) => Parser::parse_sql(&MySqlDialect {}, &out.sql)
            .err()
            .map(|_| SQL_UNSUPPORTED),
    }
}

fn count_dashboard(dashboard: &Dashboard, report: &mut Report, census: &mut Census) {
    for card in &dashboard.dashcards {
        for mapping in &card.parameter_mappings {
            census.add_mapping(card.card_id, mapping.target.as_ref());
        }
    }
    report.dashboards += 1;
    report.dashboard_filters += dashboard.parameters.len();
    report.mapped_filters += dashboard
        .parameters
        .iter()
        .filter(|p| {
            dashboard
                .dashcards
                .iter()
                .flat_map(|c| &c.parameter_mappings)
                .any(|m| m.parameter_id == p.id)
        })
        .count();
}

fn percent(part: usize, total: usize) -> f64 {
    if total == 0 {
        0.0
    } else {
        part as f64 * 100.0 / total as f64
    }
}

impl fmt::Display for Report {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let rejected: usize = self.rejected.values().sum();
        writeln!(f, "cards: {}", self.cards)?;
        writeln!(f, "  sql questions: {}", self.sql)?;
        writeln!(f, "  sql with later stages: {}", self.sql_with_stages)?;
        writeln!(f, "  gui questions: {}", self.gui)?;
        writeln!(f, "  unrecognized: {}", self.unrecognized)?;
        writeln!(
            f,
            "sql rejected: {rejected} of {} ({:.1}%)",
            self.sql,
            percent(rejected, self.sql)
        )?;
        for (code, count) in &self.rejected {
            writeln!(f, "  {code}: {count} ({:.1}%)", percent(*count, self.sql))?;
        }
        write!(f, "{}", self.field_filters)?;
        writeln!(f, "dashboards: {}", self.dashboards)?;
        write!(
            f,
            "dashboard filters: {} ({} mapped to cards)",
            self.dashboard_filters, self.mapped_filters
        )
    }
}
