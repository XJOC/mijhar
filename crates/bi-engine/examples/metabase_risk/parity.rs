//! The sections the report adds for Metabase parity (plan 2.14 and 2.15),
//! and the helpers that keep them to counts and Metabase's own names.

use std::collections::BTreeMap;
use std::fmt;

use crate::boards::Boards;
use crate::census::MISSING;
use crate::charts::Charts;
use crate::gui::Gui;

/// Printed for a name that does not look like one of Metabase's.
const OTHER: &str = "(other)";

#[derive(Debug, Default, PartialEq)]
pub(crate) struct Parity {
    /// Builder questions and the builder scope. `None` for an export made
    /// before `tables.json`, which lacks their definitions.
    pub(crate) gui: Option<Gui>,
    pub(crate) charts: Charts,
    /// `None` for an export made before `viz-keys.json`: the same script
    /// version started keeping tab names, dashboard card settings and
    /// filter sources.
    pub(crate) boards: Option<Boards>,
}

/// A Metabase name as printed: an operator, an option or a chart type,
/// or `(missing)`. Anything else, such as a value that reached here by
/// mistake, prints as `(other)`, so it never reaches the output.
pub(crate) fn metabase_name(name: &str) -> String {
    let allowed =
        |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || "-_./=!<>+*".contains(c);
    let looks_like_one = !name.is_empty() && name.len() <= 40 && name.chars().all(allowed);
    if looks_like_one || name == MISSING {
        name.to_owned()
    } else {
        OTHER.to_owned()
    }
}

/// Counts one more `name`, as printed by `metabase_name`.
pub(crate) fn add_one(counts: &mut BTreeMap<String, usize>, name: &str) {
    *counts.entry(metabase_name(name)).or_default() += 1;
}

/// Writes one `name: count` line per entry, indented by `indent` spaces.
pub(crate) fn write_counts(
    f: &mut fmt::Formatter<'_>,
    indent: usize,
    counts: &BTreeMap<String, usize>,
) -> fmt::Result {
    for (name, count) in counts {
        writeln!(f, "{:indent$}{name}: {count}", "")?;
    }
    Ok(())
}

/// The line for a section whose file an older export lacks.
pub(crate) fn write_missing(f: &mut fmt::Formatter<'_>, section: &str, file: &str) -> fmt::Result {
    writeln!(
        f,
        "{section}: {file} missing, run scripts/metabase-export.sh again"
    )
}

impl fmt::Display for Parity {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match &self.gui {
            Some(gui) => write!(f, "{gui}")?,
            None => write_missing(f, "gui questions and builder scope", "tables.json")?,
        }
        write!(f, "{}", self.charts)?;
        match &self.boards {
            Some(boards) => write!(f, "{boards}"),
            None => write_missing(
                f,
                "dashboards (tabs, cards, click behaviors, filters)",
                "viz-keys.json",
            ),
        }
    }
}
