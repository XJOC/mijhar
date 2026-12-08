//! What `fields.json` and `tables.json` say about the columns and tables a
//! question names by number.

use std::collections::HashMap;
use std::path::Path;

use serde::Deserialize;

use crate::export::{self, ExportError};

#[derive(Debug, Deserialize)]
struct RawField {
    id: i64,
    name: String,
    base_type: Option<String>,
    table_id: Option<i64>,
    table: Option<RawFieldTable>,
    fk_target_field_id: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct RawFieldTable {
    name: String,
}

#[derive(Debug, Deserialize)]
struct RawTable {
    id: i64,
    name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct FieldInfo {
    pub(crate) name: String,
    pub(crate) table: Option<i64>,
    /// The name of the table the column is in; an implicit join needs it
    /// for a table no question reads directly.
    pub(crate) table_name: Option<String>,
    pub(crate) base_type: Option<String>,
    /// The column a foreign key points at.
    pub(crate) target: Option<i64>,
}

#[derive(Debug, Default)]
pub(crate) struct Catalog {
    fields: HashMap<i64, FieldInfo>,
    tables: HashMap<i64, String>,
}

impl Catalog {
    /// Reads `fields.json` and `tables.json`; an export made before the
    /// script saved them gives an empty catalog, and the questions that
    /// need a column or table are refused one by one.
    pub(crate) fn read(dir: &Path) -> Result<Catalog, ExportError> {
        let fields: Vec<RawField> =
            export::read_optional(&dir.join("fields.json"))?.unwrap_or_default();
        let tables: Vec<RawTable> =
            export::read_optional(&dir.join("tables.json"))?.unwrap_or_default();
        Ok(Catalog::new(fields, tables))
    }

    fn new(fields: Vec<RawField>, tables: Vec<RawTable>) -> Catalog {
        Catalog {
            fields: fields
                .into_iter()
                .map(|f| {
                    let info = FieldInfo {
                        name: f.name,
                        table: f.table_id,
                        table_name: f.table.map(|t| t.name),
                        base_type: f.base_type,
                        target: f.fk_target_field_id,
                    };
                    (f.id, info)
                })
                .collect(),
            tables: tables.into_iter().map(|t| (t.id, t.name)).collect(),
        }
    }

    pub(crate) fn field(&self, id: i64) -> Option<&FieldInfo> {
        self.fields.get(&id)
    }

    pub(crate) fn table(&self, id: i64) -> Option<&str> {
        self.tables.get(&id).map(String::as_str)
    }
}

#[cfg(test)]
impl Catalog {
    /// A catalog from the two files' contents, for tests.
    pub(crate) fn from_json(fields: serde_json::Value, tables: serde_json::Value) -> Catalog {
        let fields = serde_json::from_value(fields).unwrap();
        let tables = serde_json::from_value(tables).unwrap();
        Catalog::new(fields, tables)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn the_two_files_give_columns_tables_and_foreign_keys() {
        let dir = tempfile::tempdir().unwrap();
        let fields = json!([
            {"id": 1, "name": "customer_id", "base_type": "type/Integer",
             "table": {"name": "orders"}, "table_id": 10, "fk_target_field_id": 2},
            {"id": 2, "name": "id", "base_type": "type/BigInteger", "table_id": 11}
        ]);
        std::fs::write(dir.path().join("fields.json"), fields.to_string()).unwrap();
        let tables = json!([{"id": 10, "name": "orders", "schema": null, "db_id": 2}]);
        std::fs::write(dir.path().join("tables.json"), tables.to_string()).unwrap();
        let catalog = Catalog::read(dir.path()).unwrap();
        assert_eq!(catalog.field(1).and_then(|f| f.target), Some(2));
        assert_eq!(catalog.field(2).and_then(|f| f.table), Some(11));
        assert_eq!(catalog.table(10), Some("orders"));
        assert_eq!((catalog.field(3), catalog.table(11)), (None, None));
    }

    #[test]
    fn an_export_without_the_files_gives_an_empty_catalog() {
        let dir = tempfile::tempdir().unwrap();
        let catalog = Catalog::read(dir.path()).unwrap();
        assert!(catalog.field(1).is_none() && catalog.table(1).is_none());
    }
}
