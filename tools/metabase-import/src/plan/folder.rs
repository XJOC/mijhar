//! The mijhar folder each Metabase dashboard and question lands in, and the
//! folders the import mirrors Metabase's collection tree with. A folder without a parent
//! is a project, and no folder belongs to a database.

use std::collections::{HashMap, HashSet};

use bi_store::folder_tree::{MAX_DEPTH, MAX_FOLDERS};

use super::{Existing, Plan};
use crate::collections::{Collections, FolderPath, LeftOut, folder_name};
use crate::export::{Card, Collection, Dashboard};

/// The project that takes the dashboards and questions of Metabase's root
/// collection (plan 2.31).
const ROOT_PROJECT: &str = "تحليلاتنا";

/// The folders the import uses, and what it leaves out of the tree.
#[derive(Debug, Default)]
pub(crate) struct Folders {
    /// Parents before children, siblings in Metabase's order.
    pub(crate) planned: Vec<PlannedFolder>,
    /// Collections left out with all that is under them.
    pub(crate) personal: usize,
    pub(crate) archived: usize,
    /// Collections that share a name and a parent with an earlier one, and
    /// so share its folder.
    pub(crate) merged: usize,
    pub(crate) hidden_parents: usize,
    /// The export does not say where its collections are.
    pub(crate) flat_export: bool,
}

#[derive(Debug)]
pub(crate) struct PlannedFolder {
    pub(crate) path: FolderPath,
    /// The Metabase collection it comes from, which names it in an error:
    /// names stay out of the log.
    collection: Option<i64>,
    /// mijhar has it already.
    pub(crate) exists: bool,
    /// The dashboards this run writes into it.
    pub(crate) dashboards: usize,
    /// And the saved questions.
    pub(crate) questions: usize,
}

/// Mijhar checks folder limits before saving any imported content.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum TreeLimit {
    #[error(
        "Metabase collection {collection} is {depth} folders deep and mijhar takes {max}; \
         move it up in Metabase and export again. No imported content was saved",
        max = MAX_DEPTH
    )]
    TooDeep { collection: i64, depth: usize },
    #[error(
        "{total} folders would be more than the {max} mijhar takes \
         ({new} new, {held} there already). No imported content was saved",
        max = MAX_FOLDERS
    )]
    TooMany {
        total: usize,
        new: usize,
        held: usize,
    },
}

impl Folders {
    /// Whether the new folders fit beside the `held` ones.
    pub(crate) fn check(&self, held: usize) -> Result<(), TreeLimit> {
        let new = self.planned.iter().filter(|folder| !folder.exists);
        let deep = new.clone().find_map(|folder| {
            let depth = folder.path.len();
            let collection = folder.collection.filter(|_| depth > MAX_DEPTH)?;
            Some(TreeLimit::TooDeep { collection, depth })
        });
        if let Some(deep) = deep {
            return Err(deep);
        }
        let new = new.count();
        let total = held + new;
        if new > 0 && total > MAX_FOLDERS {
            return Err(TreeLimit::TooMany { total, new, held });
        }
        Ok(())
    }
}

/// Where a dashboard goes, or why it is not moved.
pub(super) fn place(
    dashboard: &Dashboard,
    collections: &Collections,
    cards: &HashMap<i64, &Card>,
) -> Result<FolderPath, LeftOut> {
    let named = dashboard.collection.as_ref();
    place_in(dashboard.collection_id, named, collections, cards)
}

/// Where a card's question goes, by the same rule.
pub(super) fn place_card(
    card: &Card,
    collections: &Collections,
    cards: &HashMap<i64, &Card>,
) -> Result<FolderPath, LeftOut> {
    let named = card.collection.as_ref();
    place_in(card.collection_id, named, collections, cards)
}

/// `named` is the collection as the dashboard or card itself names it.
fn place_in(
    id: Option<i64>,
    named: Option<&Collection>,
    collections: &Collections,
    cards: &HashMap<i64, &Card>,
) -> Result<FolderPath, LeftOut> {
    let Some(id) = id else {
        return Ok(vec![ROOT_PROJECT.to_owned()]);
    };
    if let Some(place) = collections.place(id) {
        return place.clone();
    }
    // A collection the list lacks becomes a project: older exports have no
    // list, and then the name comes from the dashboard or from any card in
    // the same collection.
    let named = named.or_else(|| {
        cards
            .values()
            .filter(|c| c.collection_id == Some(id))
            .find_map(|c| c.collection.as_ref())
    });
    let name = named.map_or("", |c| c.name.as_str());
    Ok(vec![folder_name(name, id)])
}

/// Every collection's folder, empty or not, and what else holds a question or
/// a dashboard of `plan`, its dashboards written before included: the root
/// project, or a collection the export does not list.
pub(super) fn tree(collections: &Collections, plan: &Plan, existing: &Existing) -> Folders {
    let mut out = Folders {
        hidden_parents: collections.hidden_parents(),
        flat_export: !collections.is_nested(),
        ..Folders::default()
    };
    let mut kept = Vec::new();
    for collection in collections.listed() {
        match &collection.place {
            Ok(path) => kept.push((path.as_slice(), Some(collection.id))),
            Err(LeftOut::Personal) => out.personal += 1,
            Err(LeftOut::Archived) => out.archived += 1,
        }
    }
    let distinct: HashSet<_> = kept.iter().map(|(path, _)| *path).collect();
    out.merged = kept.len() - distinct.len();
    // Parents first, so each is added with its own place among its
    // siblings; the sort keeps Metabase's order within a level.
    kept.sort_by_key(|(path, _)| path.len());
    let boards = plan.boards.iter().map(|board| board.key.0.as_slice());
    let questions = plan.questions.planned.iter();
    let used = boards.chain(questions.map(|question| question.folder.as_slice()));
    let root = [ROOT_PROJECT.to_owned()];
    if used.clone().any(|path| path == root) {
        kept.insert(0, (&root, None));
    }
    kept.extend(used.map(|path| (path, None)));

    let mut order: HashMap<&[String], usize> = HashMap::new();
    for (path, collection) in kept {
        for end in 1..=path.len() {
            let prefix = &path[..end];
            if order.contains_key(prefix) {
                continue;
            }
            order.insert(prefix, out.planned.len());
            out.planned.push(PlannedFolder {
                path: prefix.to_vec(),
                collection: collection.filter(|_| end == path.len()),
                exists: existing.folders.contains_key(prefix),
                dashboards: 0,
                questions: 0,
            });
        }
    }
    count(&mut out, &order, plan);
    // A folder, then all that is in it, then its next sibling.
    out.planned.sort_by_cached_key(|folder| {
        let prefixes = (1..=folder.path.len()).map(|end| &folder.path[..end]);
        let places = prefixes.filter_map(|prefix| order.get(prefix).copied());
        places.collect::<Vec<_>>()
    });
    out
}

/// What each folder gets in this run.
fn count(folders: &mut Folders, order: &HashMap<&[String], usize>, plan: &Plan) {
    let mut at = |path: &FolderPath, add: fn(&mut PlannedFolder)| {
        let found = order.get(path.as_slice());
        if let Some(folder) = found.and_then(|at| folders.planned.get_mut(*at)) {
            add(folder);
        }
    };
    for dashboard in &plan.dashboards {
        at(&dashboard.folder, |folder| folder.dashboards += 1);
    }
    for question in plan.questions.new_ones() {
        at(&question.folder, |folder| folder.questions += 1);
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::super::tests::{export, sql_card, targets};
    use super::*;
    use crate::plan::{Plan, plan};

    fn planned(dashboards: Value, collections: Value) -> Plan {
        let mut export = export(json!([sql_card(1, 2, "line")]), dashboards);
        export.collections = Collections::new(serde_json::from_value(collections).unwrap());
        plan(&export, &targets(), &Existing::default())
    }

    fn paths(out: &Plan) -> Vec<String> {
        let dashboards = out.dashboards.iter();
        dashboards.map(|d| d.folder.join("/")).collect()
    }

    fn board(id: i64, collection: Option<i64>) -> Value {
        json!({"id": id, "name": format!("d{id}"), "collection_id": collection,
               "dashcards": [{"card_id": 1}]})
    }

    #[test]
    fn folder_names_come_from_the_list_and_else_from_what_names_the_collection() {
        let mut named = board(2, Some(8));
        named["collection"] = json!({"name": "From the dashboard"});
        let dashboards = json!([board(1, None), named, board(3, Some(5)), board(4, Some(9))]);
        let old = planned(dashboards.clone(), json!([]));
        // Card 1 sits in collection 5 and names it.
        assert_eq!(
            paths(&old),
            [ROOT_PROJECT, "From the dashboard", "Sales", "Metabase 9"]
        );
        assert!(old.folders.flat_export);

        let listed = json!([{"id": 5, "name": "Sales team", "location": "/"}]);
        let new = planned(dashboards, listed);
        assert_eq!(paths(&new)[2], "Sales team");
        assert!(!new.folders.flat_export);
    }

    #[test]
    fn folders_come_parents_first_with_siblings_in_metabase_order() {
        let listed = json!([
            {"id": 9, "name": "Deep", "location": "/4/7/"},
            {"id": 3, "name": "Alpha", "location": "/"},
            {"id": 4, "name": "Zeta", "location": "/"},
            {"id": 8, "name": "Monthly", "location": "/4/"},
            {"id": 7, "name": "Weekly", "location": "/4/"}
        ]);
        let out = planned(json!([board(1, Some(9))]), listed);
        let got: Vec<_> = out
            .folders
            .planned
            .iter()
            .map(|f| (f.path.join("/"), f.dashboards))
            .collect();
        let expected = [
            ("Alpha", 0),
            ("Zeta", 0),
            ("Zeta/Monthly", 0),
            ("Zeta/Weekly", 0),
            ("Zeta/Weekly/Deep", 1),
            // The card's own collection, which the list lacks: its question
            // goes there.
            ("Sales", 0),
        ];
        assert_eq!(got, expected.map(|(p, n)| (p.to_owned(), n)));
    }

    #[test]
    fn the_root_project_is_planned_only_for_a_dashboard() {
        let none = planned(json!([board(1, Some(5))]), json!([]));
        let mut folders = none.folders.planned.iter();
        assert!(folders.all(|f| f.path != [ROOT_PROJECT]));
        let one = planned(json!([board(1, None)]), json!([]));
        assert_eq!(one.folders.planned[0].path, [ROOT_PROJECT]);
    }

    fn folder(depth: usize, exists: bool) -> PlannedFolder {
        PlannedFolder {
            path: vec!["f".to_owned(); depth],
            collection: i64::try_from(depth).ok(),
            exists,
            dashboards: 0,
            questions: 0,
        }
    }

    #[test]
    fn the_limits_count_only_what_is_new() {
        let mut tree = Folders {
            planned: vec![folder(MAX_DEPTH, false), folder(1, true)],
            ..Folders::default()
        };
        assert_eq!(tree.check(MAX_FOLDERS - 1), Ok(()));
        let full = TreeLimit::TooMany {
            total: MAX_FOLDERS + 1,
            new: 1,
            held: MAX_FOLDERS,
        };
        assert_eq!(tree.check(MAX_FOLDERS), Err(full));
        tree.planned.push(folder(MAX_DEPTH + 1, false));
        let deep = tree.check(0).unwrap_err().to_string();
        assert!(
            deep.contains("collection 21 is 21 folders deep and mijhar takes 20"),
            "{deep}"
        );
        // A run that adds nothing is never refused.
        tree.planned.retain(|f| f.exists);
        assert_eq!(tree.check(MAX_FOLDERS + 1), Ok(()));
    }
}
