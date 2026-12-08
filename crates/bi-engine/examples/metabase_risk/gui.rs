//! Counts what the builder questions of a Metabase export use, before the
//! translator and the question builder (plan 2.15) are built. Counts only:
//! the output names Metabase's operators and options, never a table,
//! column, question or value.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use serde::Deserialize;
use serde_json::Value;

use crate::mbql::{self, Bucket, Join, Source, Stage};
use crate::parity::{add_one, write_counts};
use crate::scope::Scope;

/// The `by source` lines, in the order of `source_index`.
const SOURCES: [&str; 5] = [
    "table",
    "question",
    "model",
    "card not in cards.json",
    "other",
];

/// One entry of `tables.json`.
#[derive(Deserialize)]
pub(crate) struct Table {
    id: i64,
}

/// What the export knows of the cards, columns and tables a builder
/// question names.
pub(crate) struct Known {
    /// `None` when the export has no `fields.json`.
    pub(crate) fields: Option<BTreeSet<i64>>,
    pub(crate) tables: Vec<Table>,
    /// Card id to whether the card is a model.
    pub(crate) cards: BTreeMap<i64, bool>,
}

/// What one builder question uses, read once for the counts and for the
/// builder scope.
pub(crate) struct Facts<'a> {
    pub(crate) stages: usize,
    /// The question or one of its joins reads another question.
    pub(crate) on_card: bool,
    pub(crate) nested_join: bool,
    /// The first stage reads neither a table nor a question.
    pub(crate) sourceless: bool,
    /// The operator of each aggregation, past the wrappers that name it.
    pub(crate) aggregations: Vec<&'a str>,
    pub(crate) buckets: Vec<Bucket<'a>>,
    pub(crate) segment: bool,
    pub(crate) metric: bool,
    pub(crate) unknown: Vec<&'a str>,
}

/// What a walk over a whole definition finds, joins and stages included.
#[derive(Default)]
struct References {
    fields: BTreeSet<i64>,
    tables: BTreeSet<i64>,
    implicit_join: bool,
    segment: bool,
    metric: bool,
}

#[derive(Debug, Default, PartialEq)]
pub(crate) struct Gui {
    questions: usize,
    in_dashboard: usize,
    /// One, two, and three or more stages.
    stages: [usize; 3],
    sources: [usize; 5],
    with_join: usize,
    several_joins: usize,
    strategies: BTreeMap<String, usize>,
    implicit_join: usize,
    filters: BTreeMap<String, usize>,
    aggregations: BTreeMap<String, usize>,
    expressions: BTreeMap<String, usize>,
    units: BTreeMap<String, usize>,
    binned: usize,
    plain: usize,
    order_by: usize,
    limit: usize,
    fields: usize,
    segment: usize,
    metric: usize,
    named_fields: usize,
    /// `None` when the export has no `fields.json`.
    missing_fields: Option<usize>,
    named_tables: usize,
    missing_tables: usize,
    scope: Scope,
}

pub(crate) struct GuiCensus {
    known: Known,
    counts: Gui,
    cards: BTreeSet<i64>,
    fields: BTreeSet<i64>,
    tables: BTreeSet<i64>,
}

impl GuiCensus {
    pub(crate) fn new(known: Known) -> Self {
        GuiCensus {
            known,
            counts: Gui::default(),
            cards: BTreeSet::new(),
            fields: BTreeSet::new(),
            tables: BTreeSet::new(),
        }
    }

    /// Counts one builder question, given its `dataset_query`.
    pub(crate) fn add(&mut self, card_id: Option<i64>, query: &Value) {
        let stages = mbql::stages(query);
        let joins: Vec<Join<'_>> = stages.iter().copied().flat_map(mbql::joins).collect();
        let refs = references(query);
        let source = stages.first().map_or(Source::Other, |s| mbql::source(s));
        let facts = facts(&stages, &joins, source, &refs);
        self.count_clauses(&stages, &facts);

        let c = &mut self.counts;
        c.questions += 1;
        c.stages[stages.len().saturating_sub(1).min(2)] += 1;
        c.sources[source_index(source, &self.known)] += 1;
        c.with_join += usize::from(!joins.is_empty());
        c.several_joins += usize::from(joins.len() > 1);
        for join in &joins {
            add_one(&mut c.strategies, join.strategy);
        }
        c.implicit_join += usize::from(refs.implicit_join);
        c.segment += usize::from(refs.segment);
        c.metric += usize::from(refs.metric);
        c.scope.add(&facts);
        self.cards.extend(card_id);
        self.fields.extend(refs.fields);
        self.tables.extend(refs.tables);
    }

    fn count_clauses(&mut self, stages: &[&Stage], facts: &Facts<'_>) {
        let c = &mut self.counts;
        for stage in stages {
            for clause in mbql::filters(stage) {
                mbql::count_operators(clause, &mut c.filters);
            }
            for clause in mbql::listed(stage, "aggregation") {
                mbql::count_operators(clause, &mut c.aggregations);
            }
            for clause in mbql::listed(stage, "expressions") {
                mbql::count_operators(clause, &mut c.expressions);
            }
        }
        for bucket in &facts.buckets {
            match bucket {
                Bucket::Unit(unit) => add_one(&mut c.units, unit),
                Bucket::Binned => c.binned += 1,
                Bucket::Plain => c.plain += 1,
            }
        }
        let any = |key| usize::from(stages.iter().any(|s| mbql::has(s, key)));
        c.order_by += any("order-by");
        c.limit += any("limit");
        c.fields += any("fields");
    }

    /// The counts, with the questions found in `in_dashboards`.
    pub(crate) fn finish(self, in_dashboards: &BTreeSet<i64>) -> Gui {
        let known_tables: BTreeSet<i64> = self.known.tables.iter().map(|t| t.id).collect();
        let fields = &self.fields;
        Gui {
            in_dashboard: self.cards.intersection(in_dashboards).count(),
            named_fields: fields.len(),
            missing_fields: self.known.fields.map(|k| fields.difference(&k).count()),
            named_tables: self.tables.len(),
            missing_tables: self.tables.difference(&known_tables).count(),
            ..self.counts
        }
    }
}

fn facts<'a>(
    stages: &[&'a Stage],
    joins: &[Join<'_>],
    source: Source,
    refs: &References,
) -> Facts<'a> {
    let clauses = |key| {
        stages
            .iter()
            .copied()
            .flat_map(move |s| mbql::listed(s, key))
    };
    let reads_card = |source| matches!(source, Source::Card(_));
    Facts {
        stages: stages.len(),
        on_card: reads_card(source) || joins.iter().any(|j| reads_card(j.source)),
        nested_join: joins.iter().any(|j| j.nested),
        sourceless: matches!(source, Source::Other),
        aggregations: clauses("aggregation")
            .filter_map(mbql::aggregation_operator)
            .collect(),
        buckets: clauses("breakout").map(mbql::bucket).collect(),
        segment: refs.segment,
        metric: refs.metric,
        unknown: stages
            .iter()
            .copied()
            .flat_map(mbql::unknown_keys)
            .collect(),
    }
}

fn references(query: &Value) -> References {
    let mut refs = References::default();
    mbql::each_node(query, &mut |node| {
        if let Some(field) = mbql::field_ref(node) {
            refs.fields.extend(field.id);
            let fk = field.options.and_then(|o| o.get("source-field"));
            if let Some(fk) = fk.and_then(Value::as_i64) {
                refs.fields.insert(fk);
                refs.implicit_join = true;
            }
        }
        match node.get(0).and_then(Value::as_str) {
            Some("segment") => refs.segment = true,
            Some("metric") => refs.metric = true,
            _ => {}
        }
        refs.tables
            .extend(node.get("source-table").and_then(Value::as_i64));
    });
    refs
}

fn source_index(source: Source, known: &Known) -> usize {
    match source {
        Source::Table => 0,
        Source::Card(id) => match known.cards.get(&id) {
            Some(false) => 1,
            Some(true) => 2,
            None => 3,
        },
        Source::Other => 4,
    }
}

impl Gui {
    fn write_shape(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(f, "gui questions: {}", self.questions)?;
        writeln!(f, "  in a dashboard: {}", self.in_dashboard)?;
        writeln!(f, "  by stage count:")?;
        for (label, count) in ["1", "2", "3 or more"].iter().zip(self.stages) {
            writeln!(f, "    {label}: {count}")?;
        }
        writeln!(f, "  by source:")?;
        for (label, count) in SOURCES.iter().zip(self.sources) {
            writeln!(f, "    {label}: {count}")?;
        }
        writeln!(f, "  with a join: {}", self.with_join)?;
        writeln!(f, "    with more than one join: {}", self.several_joins)?;
        writeln!(f, "    joins by strategy:")?;
        write_counts(f, 6, &self.strategies)?;
        writeln!(
            f,
            "  with an implicit join (source-field): {}",
            self.implicit_join
        )
    }

    fn write_clauses(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (label, counts) in [
            ("filters", &self.filters),
            ("aggregations", &self.aggregations),
            ("expressions", &self.expressions),
        ] {
            writeln!(f, "  operators in {label} (uses):")?;
            write_counts(f, 4, counts)?;
        }
        writeln!(f, "  breakouts:")?;
        writeln!(f, "    by temporal unit:")?;
        write_counts(f, 6, &self.units)?;
        writeln!(f, "    binned: {}", self.binned)?;
        writeln!(f, "    plain: {}", self.plain)?;
        writeln!(f, "  with order-by: {}", self.order_by)?;
        writeln!(f, "  with a row limit: {}", self.limit)?;
        writeln!(f, "  with chosen columns (fields): {}", self.fields)?;
        writeln!(f, "  with a segment: {}", self.segment)?;
        writeln!(f, "  with a metric: {}", self.metric)
    }
}

impl fmt::Display for Gui {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.write_shape(f)?;
        self.write_clauses(f)?;
        match self.missing_fields {
            Some(missing) => writeln!(
                f,
                "  fields not in fields.json: {missing} of {}",
                self.named_fields
            )?,
            None => writeln!(f, "  fields not in fields.json: fields.json missing")?,
        }
        writeln!(
            f,
            "  tables not in tables.json: {} of {}",
            self.missing_tables, self.named_tables
        )?;
        write!(f, "{}", self.scope)
    }
}
