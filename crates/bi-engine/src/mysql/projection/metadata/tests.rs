use super::*;
use crate::explorer::selected::GrantColumn;
use columns::{Field, Selection};

#[test]
fn only_known_case_sensitive_sessions() {
    assert_eq!(
        server("8.4.3", "MySQL Community Server - GPL", "مصدر", "مصدر", 0),
        Ok(Server::Mysql8)
    );
    assert_eq!(
        server(
            "11.4.5-MariaDB-ubu2404",
            "mariadb.org binary distribution",
            "db",
            "db",
            0
        ),
        Ok(Server::Maria11)
    );
    for version in [
        "8",
        "8.x.0",
        "8.1.0-MariaDB",
        "11.4.0",
        "10.6.0-MariaDB",
        "9.0.0",
    ] {
        assert!(server(version, "MySQL", "db", "db", 0).is_err());
    }
    assert!(server("8.4.3", "other", "db", "db", 0).is_err());
    assert!(server("8.4.3", "MySQL", "db", "DB", 0).is_err());
    assert!(server("8.4.3", "MySQL", "db", "db", 1).is_err());
}

#[test]
fn ordinary_columns_depend_on_server() {
    for extra in [
        "INVISIBLE",
        "VIRTUAL GENERATED",
        "STORED GENERATED",
        "unknown",
    ] {
        assert!(!mysql8::ordinary(extra, Some("")));
        assert!(!mariadb::ordinary(extra, None, Some("NEVER")));
    }
    assert!(mysql8::ordinary("DEFAULT_GENERATED", Some("")));
    assert!(!mysql8::ordinary("", Some("1")));
    assert!(!mysql8::ordinary("", None));
    assert!(mariadb::ordinary("", None, Some("NEVER")));
    assert!(!mariadb::ordinary("", None, Some("ALWAYS")));
    assert!(!mariadb::ordinary("", Some("1"), Some("NEVER")));
    assert!(!mariadb::ordinary("DEFAULT_GENERATED", None, Some("NEVER")));
    assert!(Server::Mysql8.supports("json"));
    assert!(!Server::Maria11.supports("json"));
    for server in [Server::Mysql8, Server::Maria11] {
        for ty in [
            "int",
            "bigint",
            "decimal",
            "double",
            "tinyint",
            "varchar",
            "text",
            "date",
            "datetime",
            "timestamp",
            "bit",
            "longtext",
        ] {
            assert!(server.supports(ty));
        }
        assert!(!server.supports("unknown"));
    }
}

const GRANT: GrantTable<'static> = GrantTable {
    name: "مبيعات",
    columns: &[
        GrantColumn {
            name: "a.b",
            column_type: "bigint unsigned",
        },
        GrantColumn {
            name: "مد`ينة",
            column_type: "varchar(80)",
        },
    ],
};

fn city() -> Field<'static> {
    Field {
        position: 1,
        name: "مد`ينة",
        data_type: "varchar",
        column_type: "varchar(80)",
        nullable: "YES",
        ordinary: true,
        primary: true,
    }
}

#[test]
fn exact_selection_in_physical_order() {
    let mut selection = Selection::new(&GRANT);
    selection.push(city()).unwrap();
    selection
        .push(Field {
            position: 2,
            name: "extra",
            ordinary: false,
            ..city()
        })
        .unwrap();
    selection
        .push(Field {
            position: 3,
            name: "a.b",
            data_type: "bigint",
            column_type: "bigint unsigned",
            ..city()
        })
        .unwrap();
    let plan = selection.finish().unwrap();
    assert_eq!(plan.table.columns[0].name, "مد`ينة");
    assert_eq!(plan.table.columns[1].name, "a.b");
    assert_eq!(plan.column_types, ["varchar(80)", "bigint unsigned"]);
    assert!(plan.table.relations.is_empty());
    assert_eq!(plan.table.approx_rows, None);
    assert!(!plan.table.view);
    assert!(plan.table.columns.iter().all(|c| !c.primary_key));
}

#[test]
fn drift_or_incomplete_selection_fails_closed() {
    for field in [
        Field {
            column_type: "varchar(81)",
            ..city()
        },
        Field {
            ordinary: false,
            ..city()
        },
        Field {
            data_type: "int",
            ..city()
        },
        Field {
            position: 0,
            ..city()
        },
        Field {
            nullable: "",
            ..city()
        },
    ] {
        assert!(Selection::new(&GRANT).push(field).is_err());
    }
    let mut selection = Selection::new(&GRANT);
    selection.push(city()).unwrap();
    assert!(
        selection
            .push(Field {
                position: 2,
                ..city()
            })
            .is_err()
    );
    for name in ["مد`ينة ", "مد`ينَة"] {
        let mut selection = Selection::new(&GRANT);
        selection.push(Field { name, ..city() }).unwrap();
        selection
            .push(Field {
                position: 2,
                name: "a.b",
                data_type: "bigint",
                column_type: "bigint unsigned",
                ..city()
            })
            .unwrap();
        assert!(selection.finish().is_err());
    }
}

#[test]
fn key_requires_whole_table_visibility_and_every_part() {
    for (visible, parts, expected) in [
        (true, vec![(1, "a.b"), (2, "مد`ينة")], true),
        (false, vec![(1, "a.b"), (2, "مد`ينة")], false),
        (true, vec![(1, "مد`ينة")], false),
        (true, vec![(1, "a.b"), (2, "hidden")], false),
        (true, vec![(1, "a.b"), (3, "مد`ينة")], false),
        (true, vec![(1, "a.b"), (2, "a.b")], false),
    ] {
        let mut selection = Selection::new(&GRANT);
        selection.push(city()).unwrap();
        selection
            .push(Field {
                position: 2,
                name: "a.b",
                data_type: "bigint",
                column_type: "bigint unsigned",
                ..city()
            })
            .unwrap();
        let mut key = keys::Key::default();
        for (position, name) in parts {
            key.part(position, name);
        }
        selection.mark_key(visible, &key);
        let plan = selection.finish().unwrap();
        assert!(plan.table.columns.iter().all(|c| c.primary_key == expected));
    }
}

#[test]
fn partial_selection_never_marks_the_visible_key_part() {
    let grant = GrantTable {
        name: GRANT.name,
        columns: &GRANT.columns[1..],
    };
    let mut selection = Selection::new(&grant);
    selection.push(city()).unwrap();
    selection
        .push(Field {
            position: 2,
            name: "other",
            ..city()
        })
        .unwrap();
    assert!(!selection.has_primary());
    let mut key = keys::Key::default();
    key.part(1, "مد`ينة");
    selection.mark_key(true, &key);
    assert!(!selection.finish().unwrap().table.columns[0].primary_key);
}

#[test]
fn exact_type_includes_width_and_signedness() {
    for column_type in ["bigint", "bigint(20) unsigned", "bigint UNSIGNED"] {
        assert!(
            Selection::new(&GRANT)
                .push(Field {
                    name: "a.b",
                    data_type: "bigint",
                    column_type,
                    ..city()
                })
                .is_err()
        );
    }
}

#[test]
fn schema_grant_preserves_literal_wildcards_and_exact_names() {
    assert_eq!(keys::escaped_schema("projection_race"), r"projection\_race");
    assert_eq!(keys::escaped_schema("مبيعات_يوم_%"), r"مبيعات\_يوم\_\%");
    assert_eq!(keys::escaped_schema("projectionXrace"), "projectionXrace");
    assert_ne!(keys::escaped_schema("Projection_race"), r"projection\_race");
}

#[test]
fn selectable_requires_a_supported_protocol_for_the_full_catalog_type() {
    for (data, physical) in [
        ("decimal", "decimal(8,2)"),
        ("bigint", "bigint(20) unsigned"),
        ("int", "int unsigned"),
        ("tinyint", "tinyint(1)"),
        ("longtext", "longtext"),
        ("json", "json"),
    ] {
        assert!(selectable(data, physical), "{physical}");
    }
    for (data, physical) in [
        ("decimal", "decimal(8,2) unsigned"),
        ("decimal", "decimal(8)"),
        ("double", "double unsigned"),
        ("tinyint", "tinyint(1) unsigned"),
        ("int", "int(11) unsigned zerofill"),
        ("int", "bigint unsigned"),
        ("text", "longtext"),
        ("blob", "blob"),
        ("unknown", "unknown"),
    ] {
        assert!(!selectable(data, physical), "{physical}");
    }
}
