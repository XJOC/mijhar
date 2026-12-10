//! Template tags of a SQL question, and the columns their Field Filters name.
//! A Field Filter names its column by Metabase field id; `fields.json` holds
//! the table and column behind each id, and `attach` copies them onto the
//! tags, so each card can be judged on its own afterwards.

use std::collections::HashMap;
use std::path::Path;

use serde::Deserialize;
use serde_json::Value;

use crate::export::{self, Card, Export, ExportError};

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct Tag {
    #[serde(rename = "type")]
    pub(crate) kind: String,
    #[serde(rename = "display-name")]
    pub(crate) display_name: Option<String>,
    /// Missing in exports made before the script kept it.
    #[serde(rename = "widget-type")]
    pub(crate) widget_type: Option<String>,
    #[serde(default)]
    pub(crate) dimension: Value,
    /// Metabase's "table and field alias" option of a Field Filter: what
    /// the question calls the column, such as `o.created_at`.
    pub(crate) alias: Option<String>,
    /// Set by `attach`; `None` when `fields.json` lacks the field.
    #[serde(skip)]
    pub(crate) column: Option<Column>,
}

/// The real table and column a Field Filter compares.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Column {
    pub(crate) table: String,
    pub(crate) name: String,
}

/// What a Field Filter's `dimension` points at.
#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Dimension {
    Id(i64),
    /// A column named instead of numbered; the export saves no field for it.
    Name,
    Unknown,
}

/// One entry of `fields.json`, as `scripts/metabase-export.jq` keeps it.
#[derive(Debug, Deserialize)]
struct Field {
    id: i64,
    name: String,
    table: Option<FieldTable>,
}

#[derive(Debug, Deserialize)]
struct FieldTable {
    name: String,
}

impl Tag {
    /// Reads `["field", 123, null]` and MBQL 5's `["field", {...}, 123]`. A
    /// column named instead of numbered has its name in the same places.
    pub(crate) fn dimension(&self) -> Dimension {
        let Some(items) = self.dimension.as_array() else {
            return Dimension::Unknown;
        };
        if items.first().and_then(Value::as_str) != Some("field") {
            return Dimension::Unknown;
        }
        for item in items.iter().skip(1).take(2) {
            if let Some(id) = item.as_i64() {
                return Dimension::Id(id);
            }
            if item.is_string() {
                return Dimension::Name;
            }
        }
        Dimension::Unknown
    }
}

/// Reads `fields.json` when the export has it and sets `column` on every
/// Field Filter it covers, in cards and in the copies dashboards embed.
pub(crate) fn attach(path: &Path, export: &mut Export) -> Result<(), ExportError> {
    let Some(fields) = export::read_optional::<Vec<Field>>(path)? else {
        return Ok(());
    };
    let columns: HashMap<i64, Column> = fields
        .into_iter()
        .filter_map(|field| {
            let table = field.table?.name;
            Some((
                field.id,
                Column {
                    table,
                    name: field.name,
                },
            ))
        })
        .collect();
    let embedded = export
        .dashboards
        .iter_mut()
        .flat_map(|d| d.dashcards.iter_mut())
        .filter_map(|c| c.card.as_mut());
    for card in export.cards.iter_mut().chain(embedded) {
        for tag in tags_mut(card) {
            if let Dimension::Id(id) = tag.dimension() {
                tag.column = columns.get(&id).cloned();
            }
        }
    }
    Ok(())
}

/// The tags of both query shapes `classify::native` reads.
fn tags_mut(card: &mut Card) -> impl Iterator<Item = &mut Tag> {
    card.dataset_query.iter_mut().flat_map(|query| {
        let legacy = query.native.iter_mut().map(|native| &mut native.tags);
        let stages = query.stages.iter_mut().map(|stage| &mut stage.tags);
        legacy.chain(stages).flat_map(|tags| tags.values_mut())
    })
}

#[cfg(test)]
mod tests {
    use std::fs;

    use serde_json::json;

    use super::*;
    use crate::mbql::Catalog;

    fn tag(value: Value) -> Tag {
        serde_json::from_value(value).unwrap()
    }

    fn dimension(value: Value) -> Dimension {
        tag(json!({"type": "dimension", "dimension": value})).dimension()
    }

    #[test]
    fn dimension_reads_both_shapes_and_names() {
        assert_eq!(dimension(json!(["field", 31, null])), Dimension::Id(31));
        let mbql5 = json!(["field", {"base-type": "type/Date", "lib/uuid": "u"}, 7]);
        assert_eq!(dimension(mbql5), Dimension::Id(7));
        let named = json!(["field", "status", {"base-type": "type/Text"}]);
        assert_eq!(dimension(named), Dimension::Name);
        assert_eq!(dimension(json!(["field-id", 12])), Dimension::Unknown);
        assert_eq!(dimension(Value::Null), Dimension::Unknown);
        let plain = tag(json!({"type": "text"}));
        assert_eq!(plain.dimension(), Dimension::Unknown);
        assert_eq!(plain.widget_type, None);
    }

    fn sql_card(id: i64, field: Value) -> Value {
        json!({"id": id, "name": "c", "dataset_query": {"type": "native", "native": {
            "query": "SELECT 1 WHERE {{d}}",
            "template-tags": {"d": {"type": "dimension", "widget-type": "date/range",
                                    "dimension": field}}}}})
    }

    fn mbql5_card(id: i64, field: i64) -> Value {
        json!({"id": id, "name": "c", "dataset_query": {"lib/type": "mbql/query", "stages": [{
            "lib/type": "mbql.stage/native", "native": "SELECT 1 WHERE {{d}}",
            "template-tags": {"d": {"type": "dimension",
                                    "dimension": ["field", {"lib/uuid": "u"}, field]}}}]}})
    }

    fn export(cards: Value, embedded: Value) -> Export {
        Export {
            cards: serde_json::from_value(cards).unwrap(),
            dashboards: serde_json::from_value(json!([
                {"id": 1, "name": "d", "dashcards": [{"card_id": 9, "card": embedded}]}
            ]))
            .unwrap(),
            collections: Default::default(),
            catalog: Catalog::default(),
            databases: None,
            mailings: None,
        }
    }

    fn column_of(card: &Card) -> Option<Column> {
        let query = card.dataset_query.as_ref().unwrap();
        let tags = match &query.native {
            Some(native) => &native.tags,
            None => &query.stages[0].tags,
        };
        tags["d"].column.clone()
    }

    fn orders(name: &str) -> Option<Column> {
        Some(Column {
            table: "orders".to_owned(),
            name: name.to_owned(),
        })
    }

    #[test]
    fn attach_sets_the_column_of_every_field_filter() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("fields.json");
        let fields = json!([
            {"id": 31, "name": "created_at", "base_type": "type/DateTimeWithLocalTZ",
             "table": {"name": "orders", "schema": null}},
            {"id": 32, "name": "status", "base_type": "type/Text",
             "table": {"name": "orders", "schema": null}},
            {"id": 40, "name": "lonely", "base_type": "type/Text"}
        ]);
        fs::write(&path, fields.to_string()).unwrap();
        let cards = json!([
            sql_card(1, json!(["field", 31, null])),
            mbql5_card(2, 32),
            sql_card(3, json!(["field", 99, null])),
            sql_card(4, json!(["field", 40, null])),
            sql_card(5, json!(["field", "status", null]))
        ]);
        let mut export = export(cards, mbql5_card(9, 31));
        attach(&path, &mut export).unwrap();

        let columns: Vec<_> = export.cards.iter().map(column_of).collect();
        // Field 99 is not in the file, field 40 has no table and card 5
        // names its column, so those three stay without one.
        assert_eq!(
            columns,
            [orders("created_at"), orders("status"), None, None, None]
        );
        let embedded = export.dashboards[0].dashcards[0].card.as_ref().unwrap();
        assert_eq!(column_of(embedded), orders("created_at"));
    }

    #[test]
    fn an_export_without_fields_json_still_reads() {
        let dir = tempfile::tempdir().unwrap();
        let mut export = export(
            json!([sql_card(1, json!(["field", 31, null]))]),
            json!(null),
        );
        attach(&dir.path().join("fields.json"), &mut export).unwrap();
        assert_eq!(column_of(&export.cards[0]), None);
    }

    #[test]
    fn a_broken_fields_file_names_its_path() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("fields.json");
        fs::write(&path, "{").unwrap();
        let mut export = export(json!([]), json!(null));
        let err = attach(&path, &mut export).unwrap_err();
        assert!(
            matches!(err, ExportError::Parse { ref path, .. } if path.ends_with("fields.json"))
        );
    }
}
