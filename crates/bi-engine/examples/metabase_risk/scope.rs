//! Sorts builder questions by whether the question builder of plan 2.15
//! (section 10) covers them: a table and its joins, conditions, a count,
//! sum, average, smallest or largest value grouped by a column or by day,
//! week, month or year, computed columns, order and a row limit. A question
//! outside counts once, under the first reason in `REASONS` that applies.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use crate::gui::Facts;
use crate::mbql::Bucket;
use crate::parity::{add_one, write_counts};

const AGGREGATIONS: [&str; 5] = ["count", "sum", "avg", "min", "max"];

/// `default` groups by the value as it is, like a plain column.
const UNITS: [&str; 5] = ["day", "week", "month", "year", "default"];

#[derive(Clone, Copy)]
enum Reason {
    OnQuestion,
    Stages,
    Aggregation,
    Binning,
    SegmentOrMetric,
    TemporalUnit,
    Unknown,
}

const REASONS: [Reason; 7] = [
    Reason::OnQuestion,
    Reason::Stages,
    Reason::Aggregation,
    Reason::Binning,
    Reason::SegmentOrMetric,
    Reason::TemporalUnit,
    Reason::Unknown,
];

impl Reason {
    fn label(self) -> &'static str {
        match self {
            Reason::OnQuestion => "built on a question or model",
            Reason::Stages => "more than one stage",
            Reason::Aggregation => "aggregation outside count, sum, avg, min, max",
            Reason::Binning => "binning",
            Reason::SegmentOrMetric => "segment or metric",
            Reason::TemporalUnit => "temporal unit outside day, week, month, year",
            Reason::Unknown => "unknown clause",
        }
    }
}

#[derive(Debug, Default, PartialEq)]
pub(crate) struct Scope {
    questions: usize,
    /// Questions out of scope, by the index of their reason in `REASONS`.
    out: [usize; 7],
    /// For the aggregation, temporal unit and unknown clause reasons: how
    /// many of those questions use each operator, unit or stage key.
    details: [BTreeMap<String, usize>; 7],
}

impl Scope {
    pub(crate) fn add(&mut self, facts: &Facts<'_>) {
        self.questions += 1;
        let Some(reason) = first_reason(facts) else {
            return;
        };
        self.out[reason as usize] += 1;
        let names: BTreeSet<&str> = match reason {
            Reason::Aggregation => outside_aggregations(facts).collect(),
            Reason::TemporalUnit => outside_units(facts).collect(),
            Reason::Unknown => facts.unknown.iter().copied().collect(),
            _ => BTreeSet::new(),
        };
        for name in names {
            add_one(&mut self.details[reason as usize], name);
        }
    }
}

/// A metric is counted under its own reason, not as an aggregation.
fn outside_aggregations<'a>(facts: &'a Facts<'_>) -> impl Iterator<Item = &'a str> {
    facts
        .aggregations
        .iter()
        .copied()
        .filter(|op| !AGGREGATIONS.contains(op) && *op != "metric")
}

fn outside_units<'a>(facts: &'a Facts<'_>) -> impl Iterator<Item = &'a str> {
    facts.buckets.iter().filter_map(|bucket| match bucket {
        Bucket::Unit(unit) if !UNITS.contains(unit) => Some(*unit),
        _ => None,
    })
}

fn first_reason(facts: &Facts<'_>) -> Option<Reason> {
    let binned = facts.buckets.iter().any(|b| matches!(b, Bucket::Binned));
    let checks = [
        facts.on_card,
        facts.stages > 1 || facts.nested_join,
        outside_aggregations(facts).next().is_some(),
        binned,
        facts.segment || facts.metric,
        outside_units(facts).next().is_some(),
        facts.sourceless || !facts.unknown.is_empty(),
    ];
    REASONS
        .into_iter()
        .zip(checks)
        .find_map(|(reason, applies)| applies.then_some(reason))
}

impl fmt::Display for Scope {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let out: usize = self.out.iter().sum();
        writeln!(
            f,
            "builder scope (plan 2.15): {} of {} in scope",
            self.questions - out,
            self.questions
        )?;
        writeln!(f, "  out of scope by first reason:")?;
        for reason in REASONS {
            let index = reason as usize;
            writeln!(f, "    {}: {}", reason.label(), self.out[index])?;
            write_counts(f, 6, &self.details[index])?;
        }
        Ok(())
    }
}
