//! Counts the chart types of a Metabase export's cards, and prints which
//! chart settings each type uses from `viz-keys.json`, which the export
//! script writes before it drops the settings it does not keep.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use serde::Deserialize;

use crate::census::MISSING;
use crate::parity::{metabase_name, write_counts, write_missing};

/// One chart type in `viz-keys.json`: how many cards it has, and how many
/// of those carry each setting key and each column or series option.
#[derive(Debug, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct VizKeys {
    cards: usize,
    keys: BTreeMap<String, usize>,
    column_settings: BTreeMap<String, usize>,
    series_settings: BTreeMap<String, usize>,
}

#[derive(Debug, Default, PartialEq)]
pub(crate) struct Charts {
    /// Chart type to the cards on a dashboard and all cards.
    by_display: BTreeMap<String, (usize, usize)>,
    /// `None` for an export made before `viz-keys.json`.
    keys: Option<BTreeMap<String, VizKeys>>,
}

impl Charts {
    /// `cards` gives each card's id and chart type.
    pub(crate) fn new<'a>(
        cards: impl Iterator<Item = (Option<i64>, Option<&'a str>)>,
        in_dashboards: &BTreeSet<i64>,
        keys: Option<BTreeMap<String, VizKeys>>,
    ) -> Self {
        let mut by_display: BTreeMap<String, (usize, usize)> = BTreeMap::new();
        for (id, display) in cards {
            let counts = by_display
                .entry(metabase_name(display.unwrap_or(MISSING)))
                .or_default();
            counts.0 += usize::from(id.is_some_and(|id| in_dashboards.contains(&id)));
            counts.1 += 1;
        }
        Charts { by_display, keys }
    }
}

impl fmt::Display for Charts {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        writeln!(f, "charts by display (in dashboards, all):")?;
        for (display, (shown, all)) in &self.by_display {
            writeln!(f, "  {display}: {shown}, {all}")?;
        }
        let Some(keys) = &self.keys else {
            return write_missing(f, "chart setting keys by display", "viz-keys.json");
        };
        writeln!(f, "chart setting keys by display (viz-keys.json):")?;
        for (display, viz) in keys {
            writeln!(f, "  {}: {} cards", metabase_name(display), viz.cards)?;
            write_names(f, 4, &viz.keys)?;
            for (setting, options) in [
                ("column_settings", &viz.column_settings),
                ("series_settings", &viz.series_settings),
            ] {
                if !options.is_empty() {
                    writeln!(f, "    {setting} options:")?;
                    write_names(f, 6, options)?;
                }
            }
        }
        Ok(())
    }
}

/// Writes counts keyed by names read from a file, each through
/// `metabase_name`.
fn write_names(
    f: &mut fmt::Formatter<'_>,
    indent: usize,
    counts: &BTreeMap<String, usize>,
) -> fmt::Result {
    let mut named: BTreeMap<String, usize> = BTreeMap::new();
    for (name, count) in counts {
        *named.entry(metabase_name(name)).or_default() += count;
    }
    write_counts(f, indent, &named)
}
