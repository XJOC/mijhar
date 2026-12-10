//! Metabase's collection tree, from `collections.json`: where each
//! collection sits, and which ones are left out with all that is under them.

use std::collections::HashMap;

use serde::Deserialize;
use serde_json::Value;

/// A folder by the names from its project down to it.
pub(crate) type FolderPath = Vec<String>;

/// One entry of `collections.json`. The root collection's id is the string
/// `"root"`, so the id stays raw JSON.
#[derive(Debug, Deserialize)]
pub(crate) struct ListedCollection {
    id: Value,
    name: String,
    /// The ids above it, such as `/4/7/`. An older export has none.
    location: Option<String>,
    /// Belongs to one user. Metabase marks only the collection that user
    /// owns, so those below it are known by their `location`.
    personal: Option<bool>,
    #[serde(default)]
    archived: bool,
}

/// Why a collection, and everything under it, is not moved.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum LeftOut {
    Personal,
    Archived,
}

#[derive(Debug)]
pub(crate) struct Collection {
    pub(crate) id: i64,
    /// Its folder in mijhar, or why it gets none.
    pub(crate) place: Result<FolderPath, LeftOut>,
}

#[derive(Debug, Default)]
pub(crate) struct Collections {
    /// In the order of the file, which is the order Metabase shows them.
    listed: Vec<Collection>,
    index: HashMap<i64, usize>,
    /// The export says where collections are. One from before it did makes
    /// every collection a project.
    nested: bool,
    /// Moved collections under one the file does not list, as for an
    /// account that may not see a parent.
    hidden_parents: usize,
}

impl Collections {
    pub(crate) fn new(entries: Vec<ListedCollection>) -> Self {
        let by_id: HashMap<i64, &ListedCollection> = entries
            .iter()
            .filter_map(|entry| Some((entry.id.as_i64()?, entry)))
            .collect();
        let mut out = Self {
            nested: entries
                .iter()
                .any(|e| e.location.is_some() || e.personal.is_some()),
            ..Self::default()
        };
        for entry in &entries {
            let Some(id) = entry.id.as_i64() else {
                continue;
            };
            // Like Metabase itself, a parent the list lacks is passed over,
            // so the collection shows under the nearest one that is there.
            let location = entry.location.as_deref().unwrap_or_default();
            let above = location.split('/').filter(|part| !part.is_empty());
            let mut hidden = false;
            let mut chain = Vec::new();
            for parent in above {
                match parent.parse().ok().and_then(|id| by_id.get(&id)) {
                    Some(parent) => chain.push(*parent),
                    None => hidden = true,
                }
            }
            chain.push(entry);
            let place = if chain.iter().any(|c| c.personal == Some(true)) {
                Err(LeftOut::Personal)
            } else if chain.iter().any(|c| c.archived) {
                Err(LeftOut::Archived)
            } else {
                out.hidden_parents += usize::from(hidden);
                let names = chain
                    .iter()
                    .map(|c| folder_name(&c.name, c.id.as_i64().unwrap_or_default()));
                Ok(names.collect())
            };
            out.index.insert(id, out.listed.len());
            out.listed.push(Collection { id, place });
        }
        out
    }

    /// `None` for a collection the file does not list.
    pub(crate) fn place(&self, id: i64) -> Option<&Result<FolderPath, LeftOut>> {
        let found = self.listed.get(*self.index.get(&id)?)?;
        Some(&found.place)
    }

    pub(crate) fn listed(&self) -> &[Collection] {
        &self.listed
    }

    pub(crate) fn is_nested(&self) -> bool {
        self.nested
    }

    pub(crate) fn hidden_parents(&self) -> usize {
        self.hidden_parents
    }
}

/// The folder a collection is named after: its own name, which mijhar refuses
/// when blank.
pub(crate) fn folder_name(name: &str, id: i64) -> String {
    if name.trim().is_empty() {
        format!("Metabase {id}")
    } else {
        name.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn read(entries: Value) -> Collections {
        Collections::new(serde_json::from_value(entries).unwrap())
    }

    fn path(collections: &Collections, id: i64) -> Result<Vec<&str>, LeftOut> {
        let place = collections.place(id).unwrap();
        place
            .as_ref()
            .map(|names| names.iter().map(String::as_str).collect())
            .map_err(|why| *why)
    }

    #[test]
    fn a_location_gives_the_path_from_the_top() {
        let got = read(json!([
            {"id": "root", "name": "Our analytics"},
            {"id": 7, "name": "Weekly", "location": "/4/"},
            {"id": 4, "name": "Sales", "location": "/"},
            {"id": 9, "name": " ", "location": "/4/7/"}
        ]));
        assert_eq!(path(&got, 4), Ok(vec!["Sales"]));
        assert_eq!(path(&got, 7), Ok(vec!["Sales", "Weekly"]));
        assert_eq!(path(&got, 9), Ok(vec!["Sales", "Weekly", "Metabase 9"]));
        assert!(got.is_nested() && got.place(1).is_none());
        let ids: Vec<_> = got.listed().iter().map(|c| c.id).collect();
        assert_eq!(ids, [7, 4, 9]);
    }

    #[test]
    fn personal_and_archived_reach_everything_under_them() {
        let got = read(json!([
            {"id": 1, "name": "Mine", "location": "/", "personal": true},
            {"id": 2, "name": "Draft", "location": "/1/", "personal": false},
            {"id": 3, "name": "Old", "location": "/", "archived": true},
            {"id": 4, "name": "Older", "location": "/3/"},
            // Personal comes first: it is the one that names a person.
            {"id": 5, "name": "Both", "location": "/1/3/"}
        ]));
        for (id, why) in [
            (1, LeftOut::Personal),
            (2, LeftOut::Personal),
            (3, LeftOut::Archived),
            (4, LeftOut::Archived),
            (5, LeftOut::Personal),
        ] {
            assert_eq!(path(&got, id), Err(why), "collection {id}");
        }
    }

    #[test]
    fn a_parent_the_list_lacks_is_passed_over_and_counted() {
        let got = read(json!([
            {"id": 4, "name": "Sales", "location": "/"},
            {"id": 7, "name": "Weekly", "location": "/99/"},
            {"id": 9, "name": "Deep", "location": "/4/99/"}
        ]));
        assert_eq!(path(&got, 7), Ok(vec!["Weekly"]));
        assert_eq!(path(&got, 9), Ok(vec!["Sales", "Deep"]));
        assert_eq!(got.hidden_parents(), 2);
    }

    #[test]
    fn an_export_without_locations_is_not_nested() {
        let old = read(json!([
            {"id": "root", "name": "Our analytics"},
            {"id": 4, "name": "Sales"}
        ]));
        assert!(!old.is_nested());
        assert_eq!(path(&old, 4), Ok(vec!["Sales"]));
        assert!(!Collections::default().is_nested());
        // The new script marks even a list with nothing nested in it.
        assert!(read(json!([{"id": "root", "name": "x", "personal": false}])).is_nested());
    }
}
