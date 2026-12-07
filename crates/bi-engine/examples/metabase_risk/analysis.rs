//! Measures how many Metabase SQL questions `template.rs` and `sqlparser`
//! reject. Shared by the `metabase_risk` example and its fixture test.

use std::collections::BTreeMap;
use std::error::Error;
use std::fmt;
use std::fs;
use std::path::Path;

use bi_engine::template::{self, VarKind, Variable};
use serde::Deserialize;
use sqlparser::dialect::MySqlDialect;
use sqlparser::parser::Parser;

/// The guard will use this code for SQL `sqlparser` cannot read.
const SQL_UNSUPPORTED: &str = "sql_unsupported";

#[derive(Deserialize)]
struct Card {
    dataset_query: Option<DatasetQuery>,
}

#[derive(Deserialize)]
struct DatasetQuery {
    #[serde(rename = "type")]
    kind: Option<String>,
    native: Option<Native>,
}

#[derive(Deserialize)]
struct Native {
    query: Option<String>,
    #[serde(rename = "template-tags", default)]
    tags: BTreeMap<String, Tag>,
}

#[derive(Deserialize)]
struct Tag {
    #[serde(rename = "type")]
    kind: String,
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
    #[serde(default)]
    parameter_mappings: Vec<Mapping>,
}

#[derive(Deserialize)]
struct Mapping {
    parameter_id: String,
}

#[derive(Debug, Default, PartialEq)]
pub(crate) struct Report {
    pub(crate) cards: usize,
    pub(crate) sql: usize,
    pub(crate) gui: usize,
    pub(crate) unrecognized: usize,
    pub(crate) rejected: BTreeMap<&'static str, usize>,
    pub(crate) field_filter_questions: usize,
    pub(crate) dashboards: usize,
    pub(crate) dashboard_filters: usize,
    pub(crate) mapped_filters: usize,
}

/// Reads `cards.json` and `dashboards/*.json` as written by
/// `scripts/metabase-export.sh`.
pub(crate) fn analyze(dir: &Path) -> Result<Report, Box<dyn Error>> {
    let mut report = Report::default();
    let cards: Vec<Card> = read_json(&dir.join("cards.json"))?;
    for card in &cards {
        count_card(card, &mut report);
    }
    for entry in fs::read_dir(dir.join("dashboards"))? {
        let path = entry?.path();
        if path.extension().is_some_and(|ext| ext == "json") {
            count_dashboard(&read_json(&path)?, &mut report);
        }
    }
    Ok(report)
}

fn read_json<T: for<'de> Deserialize<'de>>(path: &Path) -> Result<T, Box<dyn Error>> {
    let text = fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(serde_json::from_str(&text).map_err(|e| format!("{}: {e}", path.display()))?)
}

fn count_card(card: &Card, report: &mut Report) {
    report.cards += 1;
    let query = card.dataset_query.as_ref();
    let native = query
        .filter(|q| q.kind.as_deref() == Some("native"))
        .and_then(|q| q.native.as_ref())
        .and_then(|n| n.query.as_deref().map(|sql| (sql, &n.tags)));
    let Some((sql, tags)) = native else {
        if query.is_some_and(|q| q.kind.as_deref() == Some("query")) {
            report.gui += 1;
        } else {
            report.unrecognized += 1;
        }
        return;
    };
    report.sql += 1;
    if tags.values().any(|t| t.kind == "dimension") {
        report.field_filter_questions += 1;
    }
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

fn count_dashboard(dashboard: &Dashboard, report: &mut Report) {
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
        writeln!(f, "field filter questions: {}", self.field_filter_questions)?;
        writeln!(f, "dashboards: {}", self.dashboards)?;
        write!(
            f,
            "dashboard filters: {} ({} mapped to cards)",
            self.dashboard_filters, self.mapped_filters
        )
    }
}
