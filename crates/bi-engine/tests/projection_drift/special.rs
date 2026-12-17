use bi_engine::explorer::selected::GrantTable;
use serde_json::json;

use super::setup::{Fixture, Server, column};

#[tokio::test]
async fn quoted_names_keep_physical_order_and_only_complete_keys() {
    let mut db = Fixture::open().await;
    db.ddl(
        "CREATE TABLE `drift_بيع``يومي` (\
        `رقم` INT, part INT, `مدينة``أ.ب` VARCHAR(24), PRIMARY KEY (`رقم`, part)) \
        ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
    )
    .await;
    db.ddl("INSERT INTO `drift_بيع``يومي` VALUES (7, 93, 'جدة')")
        .await;
    let columns = [
        column("مدينة`أ.ب", "varchar(24)"),
        column("رقم", db.int_type()),
        column("part", db.int_type()),
    ];
    let name = "drift_بيع`يومي";
    let full = GrantTable {
        name,
        columns: &columns,
    };
    let partial = GrantTable {
        name,
        columns: &columns[..2],
    };
    let cached = db.warm(&full).await;
    let keys = |table: &bi_engine::explorer::Table| {
        table
            .columns
            .iter()
            .map(|c| c.primary_key)
            .collect::<Vec<_>>()
    };
    assert_eq!(keys(&db.table(&full).await), [true, true, false]);
    db.visible(
        &partial,
        &["رقم", "مدينة`أ.ب"],
        json!([7, "جدة"]),
        "رقم,مدينة`أ.ب\r\n7,جدة",
    )
    .await;
    assert_eq!(keys(&db.table(&partial).await), [false, false]);
    assert_eq!(keys(cached.table(name).unwrap()), [true, true, false]);
}

#[tokio::test]
async fn generated_columns_are_denied_even_with_the_exact_type() {
    let mut db = Fixture::open().await;
    db.ddl(
        "CREATE TABLE drift_generated (id INT PRIMARY KEY, \
        virtual_col INT GENERATED ALWAYS AS (id + 1) VIRTUAL, \
        stored_col INT GENERATED ALWAYS AS (id + 2) STORED) ENGINE=InnoDB",
    )
    .await;
    db.ddl("INSERT INTO drift_generated (id) VALUES (1)").await;
    let id = column("id", db.int_type());
    db.visible(
        &GrantTable {
            name: "drift_generated",
            columns: &[id],
        },
        &["id"],
        json!([1]),
        "id\r\n1",
    )
    .await;
    for name in ["virtual_col", "stored_col"] {
        let kind = db.column_type("drift_generated", name).await;
        db.denied(&GrantTable {
            name: "drift_generated",
            columns: &[column("id", db.int_type()), column(name, &kind)],
        })
        .await;
    }
}

#[tokio::test]
async fn server_specific_metadata_is_not_interchangeable() {
    let mut db = Fixture::open().await;
    match db.server {
        Server::Mysql8 => {
            // DEFAULT_GENERATED is an ordinary stored value, unlike a generated column.
            db.ddl("CREATE TABLE drift_default (n INT DEFAULT (1 + 2)) ENGINE=InnoDB")
                .await;
            db.ddl("INSERT INTO drift_default () VALUES ()").await;
            let grant = GrantTable {
                name: "drift_default",
                columns: &[column("n", "int")],
            };
            db.visible(&grant, &["n"], json!([3]), "n\r\n3").await;
        }
        Server::MariaDb11 => {
            db.ddl("CREATE TABLE drift_history (n INT) ENGINE=InnoDB WITH SYSTEM VERSIONING")
                .await;
            db.ddl("INSERT INTO drift_history VALUES (3)").await;
            let grant = GrantTable {
                name: "drift_history",
                columns: &[column("n", db.int_type())],
            };
            db.denied(&grant).await;
        }
    }
}

#[tokio::test]
async fn unsupported_unsigned_decimal_hides_the_whole_selection_from_schema_and_reads() {
    let mut db = Fixture::open().await;
    db.ddl(
        "CREATE TABLE drift_unsigned_decimal (amount DECIMAL(8,2), \
         cost DECIMAL(8,2) UNSIGNED) ENGINE=InnoDB",
    )
    .await;
    db.ddl("INSERT INTO drift_unsigned_decimal VALUES (12.34, 56.78)")
        .await;
    let name = "drift_unsigned_decimal";
    let physical = db.column_type(name, "cost").await;
    assert_eq!(physical, "decimal(8,2) unsigned");
    let columns = [column("amount", "decimal(8,2)"), column("cost", &physical)];
    db.visible(
        &GrantTable {
            name,
            columns: &columns[..1],
        },
        &["amount"],
        json!(["12.34"]),
        "amount\r\n12.34",
    )
    .await;
    db.denied(&GrantTable {
        name,
        columns: &columns,
    })
    .await;
}
