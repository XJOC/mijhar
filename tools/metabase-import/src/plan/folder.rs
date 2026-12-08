//! The mijhar folder a Metabase dashboard lands in.

use std::collections::HashMap;

use crate::export::{Card, Dashboard};

/// The name from `collections.json` first. Older exports lack that file, so
/// the name then comes from the dashboard, or from any card in the same
/// collection.
pub(super) fn name(
    dashboard: &Dashboard,
    collections: &HashMap<i64, String>,
    cards: &HashMap<i64, &Card>,
) -> String {
    let Some(id) = dashboard.collection_id else {
        return "Metabase".to_owned();
    };
    if let Some(name) = collections.get(&id) {
        return name.clone();
    }
    dashboard
        .collection
        .as_ref()
        .or_else(|| {
            cards
                .values()
                .filter(|c| c.collection_id == Some(id))
                .find_map(|c| c.collection.as_ref())
        })
        .map_or_else(|| format!("Metabase {id}"), |c| c.name.clone())
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use serde_json::json;

    use super::super::tests::{export, sql_card, targets};
    use crate::plan::{Existing, plan};

    #[test]
    fn folder_names_fall_back_without_a_collection_name() {
        let cards = json!([sql_card(1, 2, "line")]);
        let dashboards = json!([
            {"id": 1, "name": "Root", "dashcards": [{"card_id": 1}]},
            {"id": 2, "name": "Unnamed", "collection_id": 8, "dashcards": [{"card_id": 1}]}
        ]);
        let out = plan(&export(cards, dashboards), &targets(), &Existing::default());
        let folders: Vec<_> = out.dashboards.iter().map(|d| d.folder.as_str()).collect();
        assert_eq!(folders, ["Metabase", "Metabase 8"]);
    }

    #[test]
    fn the_collection_list_names_folders_first() {
        let cards = json!([sql_card(1, 2, "line")]);
        let dashboards = json!([
            {"id": 1, "name": "Listed", "collection_id": 5, "dashcards": [{"card_id": 1}]},
            {"id": 2, "name": "Unlisted", "collection_id": 5, "dashcards": [{"card_id": 1}],
             "collection": {"name": "From the dashboard"}},
            {"id": 3, "name": "Root", "dashcards": [{"card_id": 1}]}
        ]);
        let mut export = export(cards, dashboards);
        export.collections = HashMap::from([(5, "Sales team".to_owned())]);
        let out = plan(&export, &targets(), &Existing::default());
        let folders: Vec<_> = out.dashboards.iter().map(|d| d.folder.as_str()).collect();
        assert_eq!(folders, ["Sales team", "Sales team", "Metabase"]);

        // A collection missing from the list falls back to the older way.
        export.collections = HashMap::from([(9, "Other".to_owned())]);
        let out = plan(&export, &targets(), &Existing::default());
        let folders: Vec<_> = out.dashboards.iter().map(|d| d.folder.as_str()).collect();
        assert_eq!(folders, ["Sales", "From the dashboard", "Metabase"]);
    }
}
