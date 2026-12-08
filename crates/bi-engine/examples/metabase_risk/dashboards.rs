//! Reads the dashboards of a Metabase export: counts their filters and the
//! Field Filters those fill, hands each file to the parity counts, and
//! lists the cards the dashboards show.

use std::collections::BTreeSet;
use std::error::Error;
use std::fs;
use std::path::Path;

use serde::Deserialize;
use serde_json::Value;

use crate::analysis::{Report, read_json};
use crate::boards::Boards;
use crate::census::Census;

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

/// Counts every `dashboards/<id>.json` and returns the ids of the cards
/// they show.
pub(crate) fn read_dashboards(
    dir: &Path,
    report: &mut Report,
    census: &mut Census,
    mut boards: Option<&mut Boards>,
) -> Result<BTreeSet<i64>, Box<dyn Error>> {
    let mut shown = BTreeSet::new();
    for entry in fs::read_dir(dir.join("dashboards"))? {
        let path = entry?.path();
        if path.extension().is_some_and(|ext| ext == "json") {
            let raw: Value = read_json(&path)?;
            let dashboard =
                Dashboard::deserialize(&raw).map_err(|e| format!("{}: {e}", path.display()))?;
            count_dashboard(&dashboard, report, census);
            shown.extend(dashboard.dashcards.iter().filter_map(|c| c.card_id));
            if let Some(boards) = boards.as_deref_mut() {
                boards.add(&raw);
            }
        }
    }
    Ok(shown)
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
