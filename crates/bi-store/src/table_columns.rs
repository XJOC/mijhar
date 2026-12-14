use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TableColumn {
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<u16>,
    #[serde(default)]
    pub hidden: bool,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub values: BTreeMap<String, String>,
}

fn label_fits(s: &str) -> bool {
    !s.trim().is_empty() && s.chars().count() <= 80
}

pub(crate) fn valid(columns: &[TableColumn]) -> bool {
    if columns.is_empty() {
        return true;
    }
    if columns.len() > 200 || columns.iter().map(|c| c.values.len()).sum::<usize>() > 200 {
        return false;
    }
    let mut seen = HashSet::with_capacity(columns.len());
    columns.iter().all(|c| {
        !c.name.trim().is_empty()
            && c.name.chars().count() <= 256
            && seen.insert(&c.name)
            && c.width.is_none_or(|w| (64..=420).contains(&w))
            && c.label.as_deref().is_none_or(label_fits)
            && c.values
                .iter()
                .all(|(raw, label)| raw.chars().count() <= 500 && label_fits(label))
    }) && serde_json::to_vec(columns).is_ok_and(|json| json.len() <= 65_536)
}
