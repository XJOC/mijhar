//! The parts of a Metabase export (`scripts/metabase-export.sh`) the import
//! needs. Every other field is ignored, so newer Metabase versions that add
//! fields still read.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::de::{DeserializeOwned, IgnoredAny};
use serde::{Deserialize, Deserializer};
use serde_json::Value;

use crate::collections::Collections;
use crate::mailings::{self, Mailings};
use crate::mbql::Catalog;
use crate::tags::{self, Tag};

/// A real export is a few megabytes; anything near this is not one.
const MAX_FILE_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum ExportError {
    #[error("could not read {path}")]
    Read {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("{path} is larger than {MAX_FILE_BYTES} bytes")]
    TooLarge { path: PathBuf },
    #[error("{path} is not a Metabase export file")]
    Parse {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Card {
    pub(crate) id: i64,
    pub(crate) name: String,
    #[serde(default)]
    pub(crate) display: String,
    pub(crate) database_id: Option<i64>,
    pub(crate) collection_id: Option<i64>,
    #[serde(default, deserialize_with = "lenient")]
    pub(crate) collection: Option<Collection>,
    pub(crate) dataset_query: Option<DatasetQuery>,
    #[serde(default)]
    pub(crate) visualization_settings: VisualizationSettings,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Collection {
    pub(crate) name: String,
}

/// Both shapes Metabase has used: the older one keeps the SQL in
/// `native.query`; MBQL 5 keeps it in `stages[0].native`.
#[derive(Debug, Clone, Default, Deserialize)]
pub(crate) struct DatasetQuery {
    #[serde(rename = "type")]
    pub(crate) kind: Option<String>,
    pub(crate) database: Option<i64>,
    pub(crate) native: Option<LegacyNative>,
    #[serde(default)]
    pub(crate) stages: Vec<Stage>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct LegacyNative {
    pub(crate) query: Option<String>,
    #[serde(rename = "template-tags", default)]
    pub(crate) tags: BTreeMap<String, Tag>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Stage {
    #[serde(rename = "lib/type")]
    pub(crate) kind: Option<String>,
    pub(crate) native: Option<String>,
    #[serde(rename = "template-tags", default)]
    pub(crate) tags: BTreeMap<String, Tag>,
    /// The clauses of a builder stage (`source-table`, `filters`, ...),
    /// which `mbql` reads.
    #[serde(flatten)]
    pub(crate) mbql: serde_json::Map<String, Value>,
}

/// Chart settings. Kept as raw JSON because Metabase stores a column as a
/// string in some versions and as a list in others.
#[derive(Debug, Clone, Default, Deserialize)]
pub(crate) struct VisualizationSettings {
    #[serde(rename = "graph.dimensions")]
    pub(crate) graph_dimensions: Option<Value>,
    #[serde(rename = "graph.metrics")]
    pub(crate) graph_metrics: Option<Value>,
    #[serde(rename = "pie.dimension")]
    pub(crate) pie_dimension: Option<Value>,
    #[serde(rename = "pie.metric")]
    pub(crate) pie_metric: Option<Value>,
    #[serde(rename = "scalar.field")]
    pub(crate) scalar_field: Option<Value>,
    #[serde(rename = "funnel.dimension")]
    pub(crate) funnel_dimension: Option<Value>,
    #[serde(rename = "funnel.metric")]
    pub(crate) funnel_metric: Option<Value>,
    #[serde(rename = "gauge.segments")]
    pub(crate) gauge_segments: Option<Value>,
    #[serde(rename = "progress.goal")]
    pub(crate) progress_goal: Option<Value>,
    /// The goal line of a line, area or bar chart.
    #[serde(rename = "graph.goal_value")]
    pub(crate) graph_goal_value: Option<Value>,
    #[serde(rename = "scalar.comparisons")]
    pub(crate) scalar_comparisons: Option<Value>,
    #[serde(rename = "scalar.switch_positive_negative")]
    pub(crate) scalar_switch: Option<Value>,
    /// `None` when the chart never saved a choice; a saved `null` is one.
    #[serde(rename = "stackable.stack_type", default, deserialize_with = "saved")]
    pub(crate) stack_type: Option<Value>,
    /// What versions before `stack_type` saved in its place.
    #[serde(rename = "stackable.stacked")]
    pub(crate) stacked: Option<Value>,
    /// Keyed by series (column) name, each with its own `display` and `axis`.
    pub(crate) series_settings: Option<Value>,
    // A column split can also be a list of unresolved field references. Keep
    // its shape until the chart can refuse it without losing the question.
    #[serde(flatten, deserialize_with = "chart_extras")]
    pub(crate) extra: serde_json::Map<String, Value>,
}

fn saved<'de, D>(deserializer: D) -> Result<Option<Value>, D::Error>
where
    D: Deserializer<'de>,
{
    Value::deserialize(deserializer).map(Some)
}

pub(crate) const CHART_OPTIONS: &[&str] = &[
    "pivot_table.column_split",
    "pivot_table.show_row_totals",
    "pivot_table.show_column_totals",
    "sankey.source",
    "sankey.target",
    "sankey.value",
    "waterfall.dimension",
    "waterfall.metric",
    "waterfall.show_total",
    "map.type",
    "map.region",
    "map.dimension",
    "map.metric",
];

pub(crate) const OMITTED: &str = "mijhar.chart_options_omitted";

/// Whether a chart draws its goal line. Kept with the options of the newer
/// charts, which have no such line and so report it as left out.
pub(crate) const SHOW_GOAL: &str = "graph.show_goal";

fn chart_extras<'de, D>(deserializer: D) -> Result<serde_json::Map<String, Value>, D::Error>
where
    D: Deserializer<'de>,
{
    let mut extra = serde_json::Map::deserialize(deserializer)?;
    let count = extra.len();
    extra.retain(|key, _| CHART_OPTIONS.contains(&key.as_str()) || key == SHOW_GOAL);
    if extra.len() != count {
        extra.insert(OMITTED.into(), Value::Bool(true));
    }
    Ok(extra)
}

#[derive(Debug, Clone, Default, Deserialize)]
pub(crate) struct Dashboard {
    pub(crate) id: i64,
    pub(crate) name: String,
    pub(crate) description: Option<String>,
    pub(crate) collection_id: Option<i64>,
    #[serde(default, deserialize_with = "lenient")]
    pub(crate) collection: Option<Collection>,
    #[serde(default)]
    pub(crate) parameters: Vec<Parameter>,
    // Older Metabase versions call the same list `ordered_cards`.
    #[serde(default, alias = "ordered_cards")]
    pub(crate) dashcards: Vec<DashCard>,
    #[serde(default)]
    pub(crate) tabs: Vec<Tab>,
    /// Whether Metabase had a public link for it. The link itself is never
    /// exported. An export made before the script kept the flag has none,
    /// which reads as `false`.
    #[serde(default)]
    pub(crate) has_public_link: bool,
    /// Whether the dashboard allowed embedding; absent in older exports too.
    #[serde(default)]
    pub(crate) enable_embedding: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Parameter {
    pub(crate) id: String,
    /// Optional in Metabase's own schema; the UI always sets it.
    pub(crate) name: Option<String>,
    /// `date/range`, `string/=` and so on: what the filter's widget takes.
    #[serde(rename = "type")]
    pub(crate) kind: Option<String>,
    /// The filter's name as a link writes it, such as `date_range`.
    pub(crate) slug: Option<String>,
    /// A value the owner chose; any non-null one is reported, never moved.
    #[serde(default)]
    pub(crate) default: Value,
    /// `static-list` or `card`; absent when the values come from the column.
    pub(crate) values_source_type: Option<String>,
    #[serde(default)]
    pub(crate) values_source_config: Value,
    /// `list`, `search` or `none`.
    pub(crate) values_query_type: Option<String>,
    #[serde(rename = "isMultiSelect")]
    pub(crate) is_multi_select: Option<bool>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub(crate) struct DashCard {
    /// `None` for text and heading cards, which hold no question.
    pub(crate) card_id: Option<i64>,
    /// Text and heading cards embed `{}`; a question's card is read from
    /// `cards.json` first, so this copy is only a fallback.
    #[serde(default, deserialize_with = "lenient")]
    pub(crate) card: Option<Card>,
    #[serde(default)]
    pub(crate) row: i64,
    #[serde(default)]
    pub(crate) col: i64,
    #[serde(default, alias = "sizeX")]
    pub(crate) size_x: i64,
    #[serde(default, alias = "sizeY")]
    pub(crate) size_y: i64,
    pub(crate) dashboard_tab_id: Option<i64>,
    #[serde(default)]
    pub(crate) parameter_mappings: Vec<Mapping>,
    /// The text of a text or heading card and what kind of card it is.
    #[serde(default, deserialize_with = "lenient")]
    pub(crate) visualization_settings: Option<DashCardSettings>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct DashCardSettings {
    pub(crate) text: Option<String>,
    pub(crate) virtual_card: Option<VirtualCard>,
    /// The title the dashboard gives the card, in place of its question's.
    #[serde(rename = "card.title")]
    pub(crate) title: Option<Value>,
    /// What clicking the card does, kept raw: only its `type` and
    /// `linkType` are read.
    pub(crate) click_behavior: Option<Value>,
    /// Keyed by column; each column may have a `click_behavior` of its own.
    pub(crate) column_settings: Option<Value>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct VirtualCard {
    /// `text`, `heading`, `link` or `iframe`.
    pub(crate) display: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Mapping {
    pub(crate) parameter_id: String,
    /// `["variable", ["template-tag", "<name>"]]` for a SQL variable and
    /// `["dimension", ["template-tag", "<name>"]]` for a Field Filter.
    #[serde(default)]
    pub(crate) target: Value,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Tab {
    pub(crate) id: i64,
    #[serde(default)]
    pub(crate) name: String,
    #[serde(default)]
    pub(crate) position: i64,
}

/// One entry of `databases.json`: how Metabase reaches a database, without
/// its password. `deny_unknown_fields` makes a file that carries anything
/// else, a password included, fail to read instead of being used.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Database {
    pub(crate) id: i64,
    pub(crate) name: Option<String>,
    pub(crate) engine: Option<String>,
    pub(crate) host: Option<String>,
    pub(crate) port: Option<i64>,
    pub(crate) dbname: Option<String>,
    pub(crate) user: Option<String>,
    /// Read only so the field is allowed: mijhar connects with the TLS
    /// default of its driver whatever Metabase used.
    #[serde(rename = "ssl")]
    _ssl: IgnoredAny,
    /// Metabase reaches the database through an SSH tunnel.
    pub(crate) tunnel: bool,
}

#[derive(Debug)]
pub(crate) struct Export {
    pub(crate) cards: Vec<Card>,
    /// Sorted by id, so the report and the write order do not depend on the
    /// order the file system lists the files in.
    pub(crate) dashboards: Vec<Dashboard>,
    /// The tree of `collections.json`. Empty for an export made before the
    /// script saved that file.
    pub(crate) collections: Collections,
    /// The columns and tables the builder questions name.
    pub(crate) catalog: Catalog,
    /// `None` for an export made before the script saved `databases.json`,
    /// which then needs `--map` for every database.
    pub(crate) databases: Option<Vec<Database>>,
    /// `None` for an export made before the script saved alerts and
    /// dashboard subscriptions.
    pub(crate) mailings: Option<Mailings>,
}

impl Mapping {
    /// The template tag this mapping fills: a SQL variable or a Field
    /// Filter. MBQL 5 adds a third item to the target, which is ignored.
    pub(crate) fn tag(&self) -> Option<&str> {
        let target = self.target.as_array()?;
        let tag = target.get(1)?.as_array()?;
        let fills_tag = matches!(target.first()?.as_str(), Some("variable" | "dimension"))
            && tag.first()?.as_str() == Some("template-tag");
        fills_tag.then(|| tag.get(1)?.as_str()).flatten()
    }
}

/// Reads `cards.json`, every `dashboards/<id>.json` and, when present,
/// `collections.json`, `databases.json`, `fields.json`, `alerts.json` and
/// `subscriptions.json`.
pub(crate) fn read(dir: &Path) -> Result<Export, ExportError> {
    let cards = read_json(&dir.join("cards.json"))?;
    let listed = read_optional(&dir.join("collections.json"))?;
    let collections = Collections::new(listed.unwrap_or_default());
    let listing = dir.join("dashboards");
    let entries = fs::read_dir(&listing).map_err(|source| ExportError::Read {
        path: listing.clone(),
        source,
    })?;
    let mut dashboards: Vec<Dashboard> = Vec::new();
    for entry in entries {
        let path = entry
            .map_err(|source| ExportError::Read {
                path: listing.clone(),
                source,
            })?
            .path();
        if path.extension().is_some_and(|ext| ext == "json") {
            dashboards.push(read_json(&path)?);
        }
    }
    dashboards.sort_by_key(|d| d.id);
    let mut export = Export {
        cards,
        dashboards,
        collections,
        catalog: Catalog::read(dir)?,
        databases: read_optional(&dir.join("databases.json"))?,
        mailings: mailings::read(dir)?,
    };
    tags::attach(&dir.join("fields.json"), &mut export)?;
    Ok(export)
}

/// `None` when the file is absent: exports made by an older script lack
/// the files added since.
pub(crate) fn read_optional<T: DeserializeOwned>(path: &Path) -> Result<Option<T>, ExportError> {
    let exists = path.try_exists().map_err(|source| ExportError::Read {
        path: path.to_owned(),
        source,
    })?;
    if !exists {
        return Ok(None);
    }
    read_json(path).map(Some)
}

/// An optional object the import can do without: one that does not fit `T`
/// reads as `None` instead of failing the whole file.
fn lenient<'de, D, T>(deserializer: D) -> Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: DeserializeOwned,
{
    let value = Option::<Value>::deserialize(deserializer)?;
    Ok(value.and_then(|value| serde_json::from_value(value).ok()))
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Result<T, ExportError> {
    let read_error = |source| ExportError::Read {
        path: path.to_owned(),
        source,
    };
    if fs::metadata(path).map_err(read_error)?.len() > MAX_FILE_BYTES {
        return Err(ExportError::TooLarge {
            path: path.to_owned(),
        });
    }
    let text = fs::read_to_string(path).map_err(read_error)?;
    serde_json::from_str(&text).map_err(|source| ExportError::Parse {
        path: path.to_owned(),
        source,
    })
}

/// Column names from a setting that holds one name or a list of names.
pub(crate) fn columns(setting: Option<&Value>) -> Vec<String> {
    match setting {
        Some(Value::String(name)) => vec![name.clone()],
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(Value::as_str)
            .map(str::to_owned)
            .collect(),
        _ => Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn mapping(target: Value) -> Mapping {
        Mapping {
            parameter_id: "p".to_owned(),
            target,
        }
    }

    #[test]
    fn mapping_names_the_tag_it_fills() {
        let variable = mapping(json!(["variable", ["template-tag", "status"]]));
        assert_eq!(variable.tag(), Some("status"));
        let field_filter = json!(["dimension", ["template-tag", "created"]]);
        assert_eq!(mapping(field_filter).tag(), Some("created"));
        let mbql5 = json!(["dimension", ["template-tag", "created"], {"stage-number": 0}]);
        assert_eq!(mapping(mbql5).tag(), Some("created"));
        let column = json!(["dimension", ["field", 31, null]]);
        assert_eq!(mapping(column).tag(), None);
        assert_eq!(mapping(Value::Null).tag(), None);
    }

    #[test]
    fn columns_accept_a_name_or_a_list() {
        assert_eq!(columns(Some(&json!("day"))), ["day"]);
        assert_eq!(columns(Some(&json!(["a", null, "b"]))), ["a", "b"]);
        assert!(columns(Some(&json!(3))).is_empty());
        assert!(columns(None).is_empty());
    }

    #[test]
    fn older_dashboards_read_ordered_cards_and_sizes() {
        let dashboard: Dashboard = serde_json::from_value(json!({
            "id": 1, "name": "d",
            "ordered_cards": [{"card_id": 3, "row": 0, "col": 0, "sizeX": 6, "sizeY": 5}]
        }))
        .unwrap();
        assert_eq!(dashboard.dashcards[0].size_x, 6);
        assert_eq!(dashboard.dashcards[0].size_y, 5);
    }

    #[test]
    fn an_embedded_card_that_does_not_fit_reads_as_none() {
        let embedded = |dashcard: Value| {
            let dashcard: DashCard = serde_json::from_value(dashcard).unwrap();
            dashcard.card.map(|card| card.id)
        };
        assert_eq!(embedded(json!({"card_id": null, "card": {}})), None);
        assert_eq!(embedded(json!({"card_id": null, "card": null})), None);
        assert_eq!(embedded(json!({"card_id": null})), None);
        assert_eq!(embedded(json!({"card_id": 3, "card": {"name": "c"}})), None);
        let whole = json!({"card_id": 3, "card": {"id": 3, "name": "c"}});
        assert_eq!(embedded(whole), Some(3));
    }

    #[test]
    fn a_collection_or_filter_without_a_name_still_reads() {
        let dashboard: Dashboard = serde_json::from_value(json!({
            "id": 1, "name": "d", "collection": {},
            "parameters": [{"id": "p1"}, {"id": "p2", "name": "Status"}],
            "dashcards": [{"card_id": 3, "card": {"id": 3, "name": "c", "collection": {}}}]
        }))
        .unwrap();
        assert!(dashboard.collection.is_none());
        let embedded = dashboard.dashcards[0].card.as_ref().unwrap();
        assert!(embedded.collection.is_none());
        let names: Vec<_> = dashboard
            .parameters
            .iter()
            .map(|p| p.name.as_deref())
            .collect();
        assert_eq!(names, [None, Some("Status")]);
    }

    #[test]
    fn reads_an_export_folder_in_id_order() {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("dashboards")).unwrap();
        fs::write(dir.path().join("cards.json"), "[]").unwrap();
        for id in [10, 2] {
            let body = json!({"id": id, "name": format!("d{id}")}).to_string();
            fs::write(dir.path().join(format!("dashboards/{id}.json")), body).unwrap();
        }
        let export = read(dir.path()).unwrap();
        let ids: Vec<i64> = export.dashboards.iter().map(|d| d.id).collect();
        assert_eq!(ids, [2, 10]);
        // An export from before `collections.json` was saved still reads.
        assert!(export.collections.listed().is_empty());
    }

    #[test]
    fn reads_the_collection_list_when_saved() {
        let dir = export_folder(None);
        let collections = json!([
            {"id": "root", "name": "Our analytics"},
            {"id": 5, "name": "Sales", "location": "/", "personal": false},
            {"id": 8, "name": "Ops", "location": "/5/", "personal": false}
        ]);
        fs::write(dir.path().join("collections.json"), collections.to_string()).unwrap();
        let export = read(dir.path()).unwrap();
        let ops = export.collections.place(8).unwrap();
        assert_eq!(ops, &Ok(vec!["Sales".to_owned(), "Ops".to_owned()]));
    }

    fn export_folder(databases: Option<&str>) -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("dashboards")).unwrap();
        fs::write(dir.path().join("cards.json"), "[]").unwrap();
        if let Some(text) = databases {
            fs::write(dir.path().join("databases.json"), text).unwrap();
        }
        dir
    }

    #[test]
    fn reads_the_database_list_when_saved() {
        let listed = json!([
            {"id": 2, "name": "Shop", "engine": "mysql", "host": "db.example.com",
             "port": null, "dbname": "shop", "user": "reader", "ssl": true, "tunnel": false},
            {"id": 3, "name": null, "engine": null, "host": null, "port": 3306,
             "dbname": null, "user": null, "ssl": false, "tunnel": true}
        ]);
        let dir = export_folder(Some(&listed.to_string()));
        let databases = read(dir.path()).unwrap().databases.unwrap();
        assert_eq!(databases[0].host.as_deref(), Some("db.example.com"));
        assert_eq!(databases[0].port, None);
        assert!(!databases[0].tunnel);
        assert_eq!(databases[1].port, Some(3306));
        assert!(databases[1].tunnel && databases[1].user.is_none());
    }

    #[test]
    fn an_export_without_a_database_list_still_reads() {
        let dir = export_folder(None);
        assert!(read(dir.path()).unwrap().databases.is_none());
    }

    #[test]
    fn a_database_list_with_a_password_does_not_read() {
        let listed = json!([{"id": 2, "name": "Shop", "engine": "mysql", "host": "h",
                             "port": 3306, "dbname": "shop", "user": "reader",
                             "ssl": false, "tunnel": false, "password": "x"}]);
        let dir = export_folder(Some(&listed.to_string()));
        let err = read(dir.path()).unwrap_err();
        assert!(
            matches!(err, ExportError::Parse { ref path, .. } if path.ends_with("databases.json"))
        );
    }

    #[test]
    fn a_broken_file_names_its_path() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("cards.json"), "{").unwrap();
        let err = read(dir.path()).unwrap_err();
        assert!(matches!(err, ExportError::Parse { ref path, .. } if path.ends_with("cards.json")));
    }
}
