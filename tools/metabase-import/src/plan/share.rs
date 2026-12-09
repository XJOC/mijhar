//! What a Metabase dashboard had for sharing and clicking that the import
//! does not carry over, so the report can name it. Nothing here makes a
//! public link: the old link points at the old server, and opening data
//! automatically is a wrong assumption (section 10, item 7).

use std::collections::HashMap;

use serde_json::Value;

use crate::export::{Card, Export};
use crate::plan::PlannedDashboard;

#[derive(Debug, Default)]
pub(crate) struct Share {
    /// Titles of the dashboards that had a public link in Metabase, moved or
    /// not.
    pub(crate) public_links: Vec<String>,
    /// How many dashboards allowed embedding.
    pub(crate) embedding: usize,
    /// Cards whose click went to a dashboard, a question or a link:
    /// `(dashboard title, card title)`.
    pub(crate) go_to_clicks: Vec<(String, String)>,
    /// Moved cards that have SQL and nothing for a click to open: no rows
    /// source, and no builder definition to derive one from.
    pub(crate) sql_without_rows: usize,
}

pub(super) fn plan(
    export: &Export,
    cards: &HashMap<i64, &Card>,
    planned: &[PlannedDashboard],
) -> Share {
    let mut share = Share::default();
    for dashboard in &export.dashboards {
        if dashboard.has_public_link {
            share.public_links.push(dashboard.name.clone());
        }
        share.embedding += usize::from(dashboard.enable_embedding);
        for dashcard in &dashboard.dashcards {
            let Some(card_id) = dashcard.card_id else {
                continue;
            };
            let Some(settings) = &dashcard.visualization_settings else {
                continue;
            };
            let in_columns = settings
                .column_settings
                .as_ref()
                .and_then(Value::as_object)
                .is_some_and(|columns| {
                    columns
                        .values()
                        .any(|column| goes_somewhere(column.get("click_behavior")))
                });
            if goes_somewhere(settings.click_behavior.as_ref()) || in_columns {
                let title = settings
                    .title
                    .as_ref()
                    .and_then(Value::as_str)
                    .filter(|title| !title.trim().is_empty())
                    .or_else(|| cards.get(&card_id).map(|card| card.name.as_str()))
                    .map_or_else(|| format!("رقم {card_id}"), str::to_owned);
                share.go_to_clicks.push((dashboard.name.clone(), title));
            }
        }
    }
    share.sql_without_rows = planned
        .iter()
        .flat_map(PlannedDashboard::cards)
        .filter(|w| !w.chart_type.is_text() && w.rows_sql.is_none() && w.builder.is_none())
        .count();
    share
}

/// A click that goes to a dashboard, a question or an address, as Metabase
/// writes it (`type: "link"` with a `linkType`). Updating a filter
/// (`crossfilter`) is another thing: it is the click that filters the board.
fn goes_somewhere(click: Option<&Value>) -> bool {
    let Some(click) = click.and_then(Value::as_object) else {
        return false;
    };
    click.get("type").and_then(Value::as_str) == Some("link")
        || matches!(
            click.get("linkType").and_then(Value::as_str),
            Some("dashboard" | "question" | "url")
        )
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn only_a_link_click_goes_somewhere() {
        let yes = [
            json!({"type": "link", "linkType": "dashboard", "targetId": 2}),
            json!({"type": "link", "linkType": "question", "targetId": 3}),
            json!({"type": "link", "linkType": "url"}),
            json!({"linkType": "url"}),
        ];
        for click in &yes {
            assert!(goes_somewhere(Some(click)), "{click}");
        }
        let no = [
            json!({"type": "crossfilter", "parameterMapping": {}}),
            json!({"type": "action"}),
            json!({}),
            json!("link"),
            json!(null),
        ];
        for click in &no {
            assert!(!goes_somewhere(Some(click)), "{click}");
        }
        assert!(!goes_somewhere(None));
    }
}
