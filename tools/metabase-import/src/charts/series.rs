//! The kind Metabase draws each series in, and what that makes of the chart.
//! A card has one kind and any series may save its own, so a bar card with a
//! series saved as a line is a combo in all but name.

use bi_store::json_fields::Stack;
use bi_store::models::ChartType;
use serde_json::Value;

use crate::export::{self, Card, VisualizationSettings};

/// The chart that draws every series in its own kind. No chart here mixes
/// lines with areas, so areas beside a line and no bar are lines too.
pub(super) fn chart_type(card: &Card, named: ChartType, y: &[String]) -> ChartType {
    use ChartType::{Area, Bar, Combo, Line};
    let dimensions = export::columns(card.visualization_settings.graph_dimensions.as_ref());
    // The series of a second dimension are its values, which `y` does not name.
    if !matches!(named, Area | Bar | Combo | Line) || y.is_empty() || dimensions.len() > 1 {
        return named;
    }
    let count = |kind| drawn_as(card, y, &[kind]).count();
    match (count("bar"), count("area")) {
        (bars, _) if bars == y.len() => Bar,
        (_, areas) if areas == y.len() => Area,
        (0, _) => Line,
        _ => Combo,
    }
}

/// The `y` columns Metabase draws as a line or an area.
pub(super) fn lines(card: &Card, y: &[String]) -> Vec<String> {
    drawn_as(card, y, &["line", "area"]).cloned().collect()
}

fn drawn_as<'a>(
    card: &'a Card,
    y: &'a [String],
    kinds: &'a [&str],
) -> impl Iterator<Item = &'a String> {
    y.iter()
        .enumerate()
        .filter(move |(place, column)| kinds.contains(&kind(card, *place, column)))
        .map(|(_, column)| column)
}

fn kind<'a>(card: &'a Card, place: usize, column: &str) -> &'a str {
    let series = card.visualization_settings.series_settings.as_ref();
    let saved = series.and_then(|all| all.get(column)?.get("display")?.as_str());
    match saved {
        Some(kind @ ("bar" | "line" | "area")) => kind,
        _ if card.display != "combo" => &card.display,
        // Metabase starts a combo with a line and gives the others bars.
        _ if place == 0 => "line",
        _ => "bar",
    }
}

/// The stacking the card saved, where a `null` is a choice of none. Metabase
/// still reads the key of its older versions while the newer one is absent.
pub(super) fn saved_stack(settings: &VisualizationSettings) -> Option<&Value> {
    let older = settings.stacked.as_ref();
    let older = older.filter(|saved| !matches!(saved, Value::Null | Value::Bool(false)));
    settings.stack_type.as_ref().or(older)
}

/// The stacking Metabase draws. It piles the series of an area chart that
/// saved no choice.
pub(super) fn stack(card: &Card) -> Option<Stack> {
    match saved_stack(&card.visualization_settings) {
        // The older key was a switch before it held a name.
        Some(saved) if *saved == true || saved == "stacked" => Some(Stack::Stacked),
        Some(saved) if saved == "normalized" => Some(Stack::Percent),
        Some(_) => None,
        None => (card.display == "area").then_some(Stack::Stacked),
    }
}

/// Metabase also piles areas on areas beside bars or lines, where the chart
/// here draws each as a line of its own.
pub(super) fn loses_a_pile(card: &Card, chart_type: ChartType, y: &[String]) -> bool {
    chart_type != ChartType::Area
        && stack(card).is_some()
        && drawn_as(card, y, &["area"]).count() > 1
}
