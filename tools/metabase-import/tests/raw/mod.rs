//! Responses in Metabase's shapes, with the fields the export must drop.

use serde_json::{Value, json};

pub fn raw_field(id: i64, name: &str, base_type: &str) -> String {
    json!({
        "id": id, "name": name, "display_name": format!("Shown {name}"), "base_type": base_type,
        "effective_type": base_type, "semantic_type": null, "has_field_values": "list",
        "fingerprint": {"global": {"distinct-count": 812, "nil%": 0.0}},
        "table_id": 10,
        "table": {"id": 10, "name": "ORDERS", "schema": "PUBLIC", "db_id": 2,
                  "display_name": "Orders", "db": {"id": 2, "engine": "mysql"}}
    })
    .to_string()
}

/// `GET /api/table/<id>/query_metadata` as Metabase sends it (the curl shim
/// serves it from `table/<id>`), with the column statistics and database
/// details the filter has to drop. Column `id * 100 + 1` is sensitive and
/// `id * 100 + 2` retired, so neither may be saved.
pub fn raw_table(id: i64, name: &str) -> String {
    json!({
        "id": id, "name": name, "schema": "PUBLIC", "db_id": 2,
        "display_name": format!("Shown {name}"),
        "description": "Every row", "entity_type": "entity/GenericTable", "active": true,
        "db": {"id": 2, "engine": "mysql"},
        "fields": [
            raw_column(id * 100, id, "ID", "normal"),
            raw_column(id * 100 + 1, id, "SECRET", "sensitive"),
            raw_column(id * 100 + 2, id, "OLD", "retired"),
            raw_column(id * 100 + 3, id, "HIDDEN_BUT_KEPT", "hidden")
        ]
    })
    .to_string()
}

fn raw_column(id: i64, table: i64, name: &str, visibility: &str) -> Value {
    json!({"id": id, "name": name, "table_id": table, "base_type": "type/Text",
           "display_name": format!("Shown {name}"), "visibility_type": visibility,
           "fingerprint": {"global": {"distinct-count": 9}}, "has_field_values": "list",
           "semantic_type": "type/Category", "description": "private note"})
}

/// `GET /api/database` as Metabase sends it: every secret a database holds,
/// each with a value no other field shares, so one leaking anywhere shows.
pub fn raw_databases() -> Value {
    json!({"total": 4, "data": [
        {"id": 2, "name": "Shop", "engine": "mysql", "is_sample": false,
         "creator_id": 1, "features": ["basic-aggregations"],
         "created_at": "2024-05-01T10:00:00Z", "timezone": "UTC",
         "details": {
            "host": "db.example.com", "port": 3307, "dbname": "shop", "user": "reader",
            "password": "pw-sentinel-7731", "ssl": true,
            "ssl-key-value": "ssl-key-sentinel-1042",
            "ssl-client-key-value": "ssl-client-key-sentinel-5518",
            "ssl-root-cert-value": "ssl-root-sentinel-2290",
            "additional-options": "sessionVariables=opt-sentinel-6604",
            "tunnel-enabled": true, "tunnel-host": "bastion-sentinel.example.com",
            "tunnel-user": "tunnel-user-sentinel-3317",
            "tunnel-pass": "tunnel-pass-sentinel-8826",
            "tunnel-private-key": "tunnel-key-sentinel-9953",
            "tunnel-private-key-passphrase": "tunnel-phrase-sentinel-4471"}},
        {"id": 3, "name": "", "engine": "postgres",
         "details": {"host": "pg.example.com", "port": null, "dbname": "crm",
                     "user": "analyst", "password": "pg-pw-sentinel-1187"}},
        {"id": 4, "name": "Odd", "engine": "mysql",
         "details": {"host": 12, "port": "3306", "ssl": "yes", "tunnel-enabled": 1,
                     "password": "odd-pw-sentinel-6402"}},
        {"id": 5, "name": "Limited", "engine": "h2"}
    ]})
}
