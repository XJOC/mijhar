//! The JSON of `GET /projects/:id/schema`. The engine has no `serde`, so the
//! shape is written here, borrowing every name from the catalog.

use bi_engine::explorer::{Catalog, Column, Relation, Table};
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct SchemaBody<'a> {
    tables: Vec<TableBody<'a>>,
}

#[derive(Debug, Serialize)]
struct TableBody<'a> {
    name: &'a str,
    approx_rows: Option<u64>,
    columns: Vec<ColumnBody<'a>>,
    relations: Vec<RelationBody<'a>>,
}

#[derive(Debug, Serialize)]
struct ColumnBody<'a> {
    name: &'a str,
    #[serde(rename = "type")]
    data_type: &'a str,
    primary_key: bool,
}

#[derive(Debug, Serialize)]
struct RelationBody<'a> {
    column: &'a str,
    ref_table: &'a str,
    ref_column: &'a str,
}

impl<'a> From<&'a Catalog> for SchemaBody<'a> {
    fn from(catalog: &'a Catalog) -> Self {
        Self {
            tables: catalog.tables.iter().map(TableBody::from).collect(),
        }
    }
}

impl<'a> From<&'a Table> for TableBody<'a> {
    fn from(table: &'a Table) -> Self {
        Self {
            name: &table.name,
            approx_rows: table.approx_rows,
            columns: table.columns.iter().map(ColumnBody::from).collect(),
            relations: table.relations.iter().map(RelationBody::from).collect(),
        }
    }
}

impl<'a> From<&'a Column> for ColumnBody<'a> {
    fn from(column: &'a Column) -> Self {
        Self {
            name: &column.name,
            data_type: &column.data_type,
            primary_key: column.primary_key,
        }
    }
}

impl<'a> From<&'a Relation> for RelationBody<'a> {
    fn from(relation: &'a Relation) -> Self {
        Self {
            column: &relation.column,
            ref_table: &relation.ref_table,
            ref_column: &relation.ref_column,
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn column(name: &str, data_type: &str, primary_key: bool) -> Column {
        Column {
            name: name.to_owned(),
            data_type: data_type.to_owned(),
            nullable: !primary_key,
            primary_key,
        }
    }

    #[test]
    fn the_catalog_becomes_the_section_8_shape() {
        let catalog = Catalog {
            tables: vec![
                Table {
                    name: "customer_orders".to_owned(),
                    view: true,
                    approx_rows: None,
                    columns: vec![column("customer_id", "int", false)],
                    relations: Vec::new(),
                },
                Table {
                    name: "orders".to_owned(),
                    view: false,
                    approx_rows: Some(100),
                    columns: vec![
                        column("id", "int", true),
                        column("customer_id", "int", false),
                    ],
                    relations: vec![Relation {
                        column: "customer_id".to_owned(),
                        ref_table: "customers".to_owned(),
                        ref_column: "id".to_owned(),
                    }],
                },
            ],
        };
        let body = serde_json::to_value(SchemaBody::from(&catalog)).unwrap();
        assert_eq!(
            body,
            json!({ "tables": [
                { "name": "customer_orders", "approx_rows": null,
                  "columns": [ { "name": "customer_id", "type": "int", "primary_key": false } ],
                  "relations": [] },
                { "name": "orders", "approx_rows": 100,
                  "columns": [ { "name": "id", "type": "int", "primary_key": true },
                               { "name": "customer_id", "type": "int", "primary_key": false } ],
                  "relations": [ { "column": "customer_id", "ref_table": "customers",
                                   "ref_column": "id" } ] }
            ] })
        );
    }
}
