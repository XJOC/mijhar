use std::sync::Arc;

use bi_engine::explorer::selected::GrantTable;

use super::setup::{Fixture, column};

macro_rules! drift_case {
    ($name:literal, $definition:literal, $change:literal $(,)?) => {
        (
            $name,
            concat!(
                "CREATE TABLE ",
                $name,
                " (id INT PRIMARY KEY, label ",
                $definition,
                ") ENGINE=InnoDB"
            ),
            concat!("INSERT INTO ", $name, " VALUES (1, 7)"),
            concat!("ALTER TABLE ", $name, " ", $change),
        )
    };
}

#[tokio::test]
async fn stale_catalog_cannot_authorize_a_changed_column() {
    for (name, create, insert, alter) in [
        drift_case!("drift_case", "VARCHAR(12)", "RENAME COLUMN label TO Label"),
        drift_case!(
            "drift_rename",
            "VARCHAR(12)",
            "RENAME COLUMN label TO other_label",
        ),
        drift_case!("drift_table", "VARCHAR(12)", "RENAME TO drift_replaced"),
        drift_case!(
            "drift_expression",
            "INT",
            "DROP COLUMN label, ADD COLUMN label INT GENERATED ALWAYS AS (id + 6) STORED",
        ),
        drift_case!("drift_drop", "VARCHAR(12)", "DROP COLUMN label"),
        drift_case!("drift_length", "VARCHAR(12)", "MODIFY label VARCHAR(18)"),
        drift_case!("drift_signed", "INT", "MODIFY label INT UNSIGNED"),
        drift_case!("drift_kind", "INT", "MODIFY label BIGINT"),
        drift_case!(
            "drift_precision",
            "DECIMAL(9,2)",
            "MODIFY label DECIMAL(10,2)",
        ),
        drift_case!("drift_scale", "DECIMAL(9,2)", "MODIFY label DECIMAL(9,3)"),
        drift_case!(
            "drift_hidden",
            "VARCHAR(12)",
            "MODIFY label VARCHAR(12) INVISIBLE",
        ),
    ] {
        let mut db = Fixture::open().await;
        db.ddl(create).await;
        db.ddl(insert).await;
        let original = db.column_type(name, "label").await;
        let grant = GrantTable {
            name,
            columns: &[column("id", db.int_type()), column("label", &original)],
        };
        let cached = db.warm(&grant).await;
        db.ddl(alter).await;
        assert!(Arc::ptr_eq(&cached, &db.catalog().await));
        db.denied(&grant).await;
    }
}

#[tokio::test]
async fn same_columns_in_a_replacement_view_are_rejected() {
    let mut db = Fixture::open().await;
    db.ddl("CREATE TABLE drift_view (label VARCHAR(12)) ENGINE=InnoDB")
        .await;
    db.ddl("INSERT INTO drift_view VALUES ('visible')").await;
    let grant = GrantTable {
        name: "drift_view",
        columns: &[column("label", "varchar(12)")],
    };
    let cached = db.warm(&grant).await;
    db.ddl("RENAME TABLE drift_view TO drift_base").await;
    db.ddl("CREATE VIEW drift_view AS SELECT label FROM drift_base")
        .await;
    assert_eq!(db.column_type("drift_view", "label").await, "varchar(12)");
    assert!(Arc::ptr_eq(&cached, &db.catalog().await));
    db.denied(&grant).await;
}

#[tokio::test]
async fn extra_column_never_enters_the_projection_even_after_refresh() {
    let mut db = Fixture::open().await;
    db.ddl("CREATE TABLE drift_extra (label VARCHAR(12)) ENGINE=InnoDB")
        .await;
    db.ddl("INSERT INTO drift_extra VALUES ('visible')").await;
    let grant = GrantTable {
        name: "drift_extra",
        columns: &[column("label", "varchar(12)")],
    };
    let cached = db.warm(&grant).await;
    db.ddl("ALTER TABLE drift_extra ADD secret VARCHAR(32) DEFAULT 'HIDDEN_NEW_91' FIRST")
        .await;
    assert!(Arc::ptr_eq(&cached, &db.catalog().await));
    for refresh in [false, true] {
        if refresh {
            db.invalidate().await;
            assert_eq!(
                db.catalog().await.table(grant.name).unwrap().columns[0].name,
                "secret"
            );
        }
        db.visible(
            &grant,
            &["label"],
            serde_json::json!(["visible"]),
            "label\r\nvisible",
        )
        .await;
    }
}
