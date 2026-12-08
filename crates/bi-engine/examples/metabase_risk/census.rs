//! Counts the Field Filters of the SQL questions in a Metabase export: which
//! widgets and column types they use, and how many have no known column.
//! The import will rewrite them by these numbers, so the output holds counts
//! only, never a table, column or question name.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use serde::Deserialize;
use serde_json::Value;

use crate::analysis::Tag;

/// Stands for a key the export lacks. Exports made before `fields.json`
/// existed have no `widget-type`.
pub(crate) const MISSING: &str = "(missing)";

/// One entry of `fields.json`, as written by `scripts/metabase-export.sh`.
#[derive(Deserialize)]
pub(crate) struct Field {
    pub(crate) id: i64,
    base_type: Option<String>,
}

/// The column a Field Filter's `dimension` names.
enum Column {
    Id(i64),
    Name,
    Unknown,
}

#[derive(Debug, Default, PartialEq)]
pub(crate) struct FieldFilters {
    pub(crate) questions: usize,
    pub(crate) questions_with_several: usize,
    pub(crate) variables: usize,
    /// Variables a dashboard filter fills, each counted once however many
    /// dashboards map it.
    pub(crate) mapped: usize,
    pub(crate) by_widget: BTreeMap<String, usize>,
    /// `None` when the export has no `fields.json`.
    pub(crate) by_field_type: Option<BTreeMap<String, usize>>,
    /// Variables whose column is not in `fields.json`, including those that
    /// name the column instead of its id.
    pub(crate) without_field: usize,
    pub(crate) named_by_column: usize,
}

pub(crate) struct Census {
    /// Field id to base type.
    fields: Option<BTreeMap<i64, String>>,
    /// Card id and name of every Field Filter, to match dashboard mappings.
    variables: BTreeSet<(i64, String)>,
    mapped: BTreeSet<(i64, String)>,
    counts: FieldFilters,
}

impl Census {
    pub(crate) fn new(fields: Option<Vec<Field>>) -> Self {
        let fields = fields.map(|list| {
            list.into_iter()
                .map(|f| (f.id, f.base_type.unwrap_or_else(|| MISSING.to_owned())))
                .collect()
        });
        Census {
            counts: FieldFilters {
                by_field_type: fields.as_ref().map(|_| BTreeMap::new()),
                ..FieldFilters::default()
            },
            fields,
            variables: BTreeSet::new(),
            mapped: BTreeSet::new(),
        }
    }

    pub(crate) fn add_question(&mut self, card_id: Option<i64>, tags: &BTreeMap<String, Tag>) {
        let filters: Vec<_> = tags.iter().filter(|(_, t)| t.kind == "dimension").collect();
        match filters.len() {
            0 => return,
            1 => {}
            _ => self.counts.questions_with_several += 1,
        }
        self.counts.questions += 1;
        for (name, tag) in filters {
            self.add_variable(tag);
            if let Some(id) = card_id {
                self.variables.insert((id, name.clone()));
            }
        }
    }

    fn add_variable(&mut self, tag: &Tag) {
        let counts = &mut self.counts;
        counts.variables += 1;
        let widget = tag.widget_type.as_deref().unwrap_or(MISSING);
        *counts.by_widget.entry(widget.to_owned()).or_default() += 1;
        let base_type = match column(tag.dimension.as_ref()) {
            Column::Id(id) => self.fields.as_ref().and_then(|f| f.get(&id)),
            Column::Name => {
                counts.named_by_column += 1;
                None
            }
            Column::Unknown => None,
        };
        match (base_type, counts.by_field_type.as_mut()) {
            (Some(base_type), Some(by_type)) => *by_type.entry(base_type.clone()).or_default() += 1,
            _ => counts.without_field += 1,
        }
    }

    /// Records a dashboard filter mapping. Only those that fill a Field
    /// Filter of the same card count.
    pub(crate) fn add_mapping(&mut self, card_id: Option<i64>, target: Option<&Value>) {
        let (Some(card_id), Some(name)) = (card_id, target.and_then(mapped_variable)) else {
            return;
        };
        let key = (card_id, name.to_owned());
        if self.variables.contains(&key) {
            self.mapped.insert(key);
        }
    }

    pub(crate) fn finish(mut self) -> FieldFilters {
        self.counts.mapped = self.mapped.len();
        self.counts
    }
}

/// Reads `["field", 123, null]` and MBQL 5's `["field", {...}, 123]`. A
/// column named instead of numbered has its name in the same places.
fn column(dimension: Option<&Value>) -> Column {
    let Some(Value::Array(items)) = dimension else {
        return Column::Unknown;
    };
    if items.first().and_then(Value::as_str) != Some("field") {
        return Column::Unknown;
    }
    for item in items.iter().skip(1).take(2) {
        if let Some(id) = item.as_i64() {
            return Column::Id(id);
        }
        if item.is_string() {
            return Column::Name;
        }
    }
    Column::Unknown
}

/// The variable a mapping target fills: `["dimension", ["template-tag",
/// "name"]]`, with a third item in MBQL 5.
fn mapped_variable(target: &Value) -> Option<&str> {
    let tag = target.get(1)?;
    if tag.get(0)?.as_str()? != "template-tag" {
        return None;
    }
    tag.get(1)?.as_str()
}

impl fmt::Display for FieldFilters {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(f, "field filter questions: {}", self.questions)?;
        writeln!(f, "  with more than one: {}", self.questions_with_several)?;
        writeln!(f, "field filter variables: {}", self.variables)?;
        writeln!(f, "  mapped to a dashboard filter: {}", self.mapped)?;
        writeln!(f, "  by widget type:")?;
        for (widget, count) in &self.by_widget {
            writeln!(f, "    {widget}: {count}")?;
        }
        match &self.by_field_type {
            Some(by_type) => {
                writeln!(f, "  by field type:")?;
                for (base_type, count) in by_type {
                    writeln!(f, "    {base_type}: {count}")?;
                }
            }
            None => writeln!(
                f,
                "  by field type: fields.json missing, run scripts/metabase-export.sh again"
            )?,
        }
        writeln!(f, "  without a known field: {}", self.without_field)?;
        writeln!(
            f,
            "    named by column instead of id: {}",
            self.named_by_column
        )
    }
}
