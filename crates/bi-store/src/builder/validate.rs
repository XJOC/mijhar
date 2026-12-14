//! `validate`: every limit, refusal and internal reference of the contract.
//! The server asks it before it saves a definition, and so will the import
//! tool. It reports the first fault, and where it is.

use std::collections::HashSet;

use super::{BuilderDef, ColumnRef, SortKey, condition, text};

const MAX_JOINS: usize = 10;
const MAX_COMPUTED: usize = 20;
const MAX_CONDITIONS: usize = 30;
const MAX_MEASURES: usize = 20;
const MAX_BREAKDOWNS: usize = 5;
const MAX_COLUMNS: usize = 200;
const MAX_SORT: usize = 10;
const MAX_LIMIT: u32 = 1_000_000;
const MAX_BYTES: usize = 64 * 1024;

/// Why a definition is refused. The editor words each one; the server only
/// says `invalid_input`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum Rule {
    #[error("unknown version")]
    Version,
    #[error("too many entries")]
    TooMany,
    #[error("definition too large")]
    TooLarge,
    #[error("wrong length")]
    BadLength,
    #[error("text that is not allowed")]
    ForbiddenText,
    #[error("wrong value")]
    BadValue,
    #[error("wrong number of values")]
    BadCount,
    #[error("field does not belong here")]
    NotAllowed,
    #[error("field is missing")]
    Missing,
    #[error("used twice")]
    Duplicate,
    #[error("points at nothing in the definition")]
    UnknownRef,
}

/// The first fault found, and where: a path like `conditions[2].values[0]`,
/// or empty for the definition as a whole.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{path}: {rule}")]
pub struct BuilderIssue {
    pub path: String,
    pub rule: Rule,
}

pub(super) fn issue(path: String, rule: Rule) -> BuilderIssue {
    BuilderIssue { path, rule }
}

/// The result columns of the summary: breakdowns first, then measures.
fn results(def: &BuilderDef) -> impl Iterator<Item = &str> {
    let breakdowns = def.breakdowns.iter().map(|b| b.alias.as_str());
    breakdowns.chain(def.measures.iter().map(|m| m.alias.as_str()))
}

/// Checks the shape, the limits and every reference inside the definition.
/// The schema and the dashboard's filters are not looked at: both change
/// after saving.
pub fn validate(def: &BuilderDef) -> Result<(), BuilderIssue> {
    super::stages::check(def)?;
    if def.version != 1 {
        return Err(issue("version".to_owned(), Rule::Version));
    }
    check_counts(def)?;
    let tables = check_tables(def)?;
    check_computed(def)?;
    let refs = Refs { def, tables };
    refs.check_all()?;
    check_conditions(def)?;
    check_limit(def)?;
    let size = serde_json::to_vec(def).map_or(usize::MAX, |bytes| bytes.len());
    if size > MAX_BYTES {
        return Err(issue(String::new(), Rule::TooLarge));
    }
    Ok(())
}

fn check_counts(def: &BuilderDef) -> Result<(), BuilderIssue> {
    let lists = [
        ("joins", def.joins.len(), MAX_JOINS),
        ("computed", def.computed.len(), MAX_COMPUTED),
        ("conditions", def.conditions.len(), MAX_CONDITIONS),
        ("measures", def.measures.len(), MAX_MEASURES),
        ("breakdowns", def.breakdowns.len(), MAX_BREAKDOWNS),
        ("columns", def.columns.len(), MAX_COLUMNS),
        ("sort", def.sort.len(), MAX_SORT),
    ];
    match lists.iter().find(|(_, len, max)| len > max) {
        Some((key, _, _)) => Err(issue((*key).to_owned(), Rule::TooMany)),
        None => Ok(()),
    }
}

fn named(name: &str, path: String) -> Result<(), BuilderIssue> {
    text::name(name).map_err(|rule| issue(path, rule))
}

/// The tables of the question: the base table, then each join in order. A
/// table is there once, and a join starts from one that came before it.
fn check_tables(def: &BuilderDef) -> Result<HashSet<&str>, BuilderIssue> {
    named(&def.table, "table".to_owned())?;
    let mut seen = HashSet::from([def.table.as_str()]);
    for (index, join) in def.joins.iter().enumerate() {
        let at = format!("joins[{index}]");
        named(&join.table, format!("{at}.table"))?;
        if seen.contains(join.table.as_str()) {
            return Err(issue(format!("{at}.table"), Rule::Duplicate));
        }
        if !seen.contains(join.from.as_str()) {
            return Err(issue(format!("{at}.from"), Rule::UnknownRef));
        }
        named(&join.column, format!("{at}.column"))?;
        named(&join.ref_column, format!("{at}.ref_column"))?;
        if join.and.len() > 9 {
            return Err(issue(format!("{at}.and"), Rule::TooMany));
        }
        let mut pairs = HashSet::from([(&join.column, &join.ref_column, join.comparison)]);
        for (i, pair) in join.and.iter().enumerate() {
            let key = format!("{at}.and[{i}]");
            named(&pair.column, format!("{key}.column"))?;
            named(&pair.ref_column, format!("{key}.ref_column"))?;
            if !pairs.insert((&pair.column, &pair.ref_column, pair.comparison)) {
                return Err(issue(key, Rule::Duplicate));
            }
        }
        seen.insert(join.table.as_str());
    }
    Ok(seen)
}

fn check_computed(def: &BuilderDef) -> Result<(), BuilderIssue> {
    let mut seen = HashSet::new();
    for (index, computed) in def.computed.iter().enumerate() {
        let at = format!("computed[{index}]");
        named(&computed.name, format!("{at}.name"))?;
        if !seen.insert(computed.name.as_str()) {
            return Err(issue(format!("{at}.name"), Rule::Duplicate));
        }
        text::expr(&computed.expr).map_err(|rule| issue(format!("{at}.expr"), rule))?;
    }
    Ok(())
}

fn check_conditions(def: &BuilderDef) -> Result<(), BuilderIssue> {
    for (index, one) in def.conditions.iter().enumerate() {
        condition::check(one, &format!("conditions[{index}]"))?;
    }
    Ok(())
}

fn check_limit(def: &BuilderDef) -> Result<(), BuilderIssue> {
    match def.limit {
        Some(limit) if !(1..=MAX_LIMIT).contains(&limit) => {
            Err(issue("limit".to_owned(), Rule::BadValue))
        }
        _ => Ok(()),
    }
}

/// The references of a definition, checked against its own tables, computed
/// columns and results.
struct Refs<'a> {
    def: &'a BuilderDef,
    tables: HashSet<&'a str>,
}

impl Refs<'_> {
    fn column(&self, column: &ColumnRef, path: String) -> Result<(), BuilderIssue> {
        match column {
            ColumnRef::Computed(computed) => {
                let defined = self
                    .def
                    .computed
                    .iter()
                    .any(|c| c.name == computed.computed);
                if defined {
                    Ok(())
                } else {
                    Err(issue(path, Rule::UnknownRef))
                }
            }
            ColumnRef::Table(column) => {
                named(&column.name, format!("{path}.name"))?;
                if self.tables.contains(column.table.as_str()) {
                    Ok(())
                } else {
                    Err(issue(path, Rule::UnknownRef))
                }
            }
        }
    }

    fn check_all(&self) -> Result<(), BuilderIssue> {
        let def = self.def;
        for (index, one) in def.conditions.iter().enumerate() {
            self.column(&one.column, format!("conditions[{index}].column"))?;
        }
        self.check_summary()?;
        if !def.columns.is_empty() && results(def).next().is_some() {
            return Err(issue("columns".to_owned(), Rule::NotAllowed));
        }
        for (index, column) in def.columns.iter().enumerate() {
            self.column(column, format!("columns[{index}]"))?;
        }
        self.check_sort()
    }

    fn check_summary(&self) -> Result<(), BuilderIssue> {
        let def = self.def;
        let mut seen = HashSet::new();
        for (index, breakdown) in def.breakdowns.iter().enumerate() {
            let at = format!("breakdowns[{index}]");
            self.column(&breakdown.column, format!("{at}.column"))?;
            unique_result(&mut seen, &breakdown.alias, format!("{at}.as"))?;
        }
        for (index, measure) in def.measures.iter().enumerate() {
            let at = format!("measures[{index}]");
            match (&measure.column, measure.func) {
                (Some(_), super::MeasureFn::Count) => {
                    return Err(issue(format!("{at}.column"), Rule::NotAllowed));
                }
                (None, super::MeasureFn::Count) => {}
                (None, _) => return Err(issue(format!("{at}.column"), Rule::Missing)),
                (Some(column), _) => self.column(column, format!("{at}.column"))?,
            }
            unique_result(&mut seen, &measure.alias, format!("{at}.as"))?;
        }
        Ok(())
    }

    /// A sort names a result of the summary, or a column of the question when
    /// there is no summary. Under `GROUP BY` MySQL refuses a column the group
    /// does not hold (ERROR 1055), and a bucketed breakdown never holds the
    /// bare column, so the generator must not write one.
    fn check_sort(&self) -> Result<(), BuilderIssue> {
        let results: HashSet<&str> = results(self.def).collect();
        for (index, sort) in self.def.sort.iter().enumerate() {
            let at = format!("sort[{index}].by");
            match &sort.by {
                SortKey::Result(by) if results.contains(by.result.as_str()) => {}
                SortKey::Result(_) => return Err(issue(at, Rule::UnknownRef)),
                SortKey::Column(_) if !results.is_empty() => {
                    return Err(issue(at, Rule::NotAllowed));
                }
                SortKey::Column(column) => self.column(column, at)?,
            }
        }
        Ok(())
    }
}

fn unique_result<'a>(
    seen: &mut HashSet<&'a str>,
    alias: &'a str,
    path: String,
) -> Result<(), BuilderIssue> {
    named(alias, path.clone())?;
    if seen.insert(alias) {
        Ok(())
    } else {
        Err(issue(path, Rule::Duplicate))
    }
}
