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

const ORDERS: &str = "drift_طلب`يومي";
const CITY: &str = "مدينة`الطلب";

#[tokio::test]
async fn adding_notes_and_foreign_keys_never_expands_either_grant() {
    let mut db = Fixture::open().await;
    db.ddl(
        "CREATE TABLE `drift_طلب``يومي` (id INT PRIMARY KEY, `مدينة``الطلب` VARCHAR(24), \
        amount INT, cost INT, place INT, region INT, part INT, phone VARCHAR(32)) ENGINE=InnoDB",
    )
    .await;
    db.ddl("INSERT INTO `drift_طلب``يومي` VALUES (1, '=1+1', 10, 4, 7, 8, 9, 'HIDDEN_PHONE_71')")
        .await;
    let int = db.int_type();
    let columns = [
        column("amount", int),
        column(CITY, "varchar(24)"),
        column("cost", int),
        column("id", int),
        column("place", int),
        column("region", int),
        column("part", int),
    ];
    let sales = GrantTable {
        name: ORDERS,
        columns: &columns[..2],
    };
    let audit = GrantTable {
        name: ORDERS,
        columns: &columns[..4],
    };
    add_related_places(&mut db, &sales, &audit).await;
    let parent = GrantTable {
        name: "drift_places",
        columns: &[
            column("id", int),
            column("region", int),
            column("part", int),
        ],
    };
    assert_no_jumps(
        &db,
        GrantTable {
            name: ORDERS,
            columns: &columns,
        },
        parent,
    )
    .await;

    db.ddl(
        "INSERT INTO `drift_طلب``يومي` (id, `مدينة``الطلب`, amount, cost) VALUES (2, 'جدة', 20, 8)",
    )
    .await;
    csv_limits(&db, &sales, "مدينة`الطلب,amount", "'=1+1,10", "جدة,20").await;
    csv_limits(
        &db,
        &audit,
        "id,مدينة`الطلب,amount,cost",
        "1,'=1+1,10,4",
        "2,جدة,20,8",
    )
    .await;
}

async fn add_related_places(db: &mut Fixture, sales: &GrantTable<'_>, audit: &GrantTable<'_>) {
    let cached = db.warm(sales).await;
    assert!(cached.table("drift_places").is_none());
    db.ddl(
        "CREATE TABLE drift_places (id INT PRIMARY KEY, region INT, part INT, \
        UNIQUE KEY (region, part)) ENGINE=InnoDB",
    )
    .await;
    db.ddl("INSERT INTO drift_places VALUES (7, 8, 9)").await;
    db.ddl(
        "ALTER TABLE `drift_طلب``يومي` ADD note VARCHAR(32) DEFAULT 'HIDDEN_NOTE_91' FIRST, \
        ADD FOREIGN KEY (place) REFERENCES drift_places(id), \
        ADD FOREIGN KEY (region, part) REFERENCES drift_places(region, part)",
    )
    .await;
    for refresh in [false, true] {
        if refresh {
            db.invalidate().await;
        }
        db.visible(
            sales,
            &[CITY, "amount"],
            json!(["=1+1", 10]),
            "مدينة`الطلب,amount\r\n'=1+1,10",
        )
        .await;
        db.visible(
            audit,
            &["id", CITY, "amount", "cost"],
            json!([1, "=1+1", 10, 4]),
            "id,مدينة`الطلب,amount,cost\r\n1,'=1+1,10,4",
        )
        .await;
    }
}

async fn assert_no_jumps(db: &Fixture, orders: GrantTable<'_>, places: GrantTable<'_>) {
    let catalog = db.catalog().await;
    let raw = catalog.table(ORDERS).unwrap();
    assert_eq!(raw.columns[0].name, "note");
    assert_eq!(raw.relations.len(), 3);
    for (from, to) in [("place", "id"), ("region", "region"), ("part", "part")] {
        assert!(
            raw.relations
                .iter()
                .any(|r| r.column == from && r.ref_table == places.name && r.ref_column == to)
        );
    }
    let both = db.selection(&[orders, places]).await;
    assert_eq!(both.tables.len(), 2);
    for grant in [orders, places] {
        let table = db.table(&grant).await;
        assert_eq!(both.table(grant.name), Some(&table));
        assert!(
            table
                .columns
                .iter()
                .all(|c| grant.columns.iter().any(|g| g.name == c.name))
        );
    }
}

async fn csv_limits(db: &Fixture, grant: &GrantTable<'_>, header: &str, first: &str, second: &str) {
    use bi_engine::executor::Status;
    let empty = format!("\u{feff}{header}\r\n");
    let one = format!("{empty}{first}\r\n");
    let full = format!("{one}{second}\r\n");
    for (max_rows, max_bytes, rows, expected, cut) in [
        (1, 4096, 1, &one, true),
        (2, 4096, 2, &full, false),
        (3, 4096, 2, &full, false),
        (3, full.len() - 1, 1, &one, true),
        (3, full.len(), 2, &full, false),
        (3, full.len() + 1, 2, &full, false),
        (3, empty.len(), 0, &empty, true),
    ] {
        let result = db.csv(grant, max_rows, max_bytes).await;
        assert_eq!(
            result.status,
            if cut { Status::Truncated } else { Status::Ok }
        );
        assert_eq!(result.rows, rows);
        let output = result.output.unwrap();
        assert_eq!(output.truncated, cut);
        assert_eq!(output.chunks.concat(), expected.as_bytes());
    }
    let too_small = db.csv(grant, 3, empty.len() - 1).await;
    assert_eq!(
        too_small.error,
        Some(bi_engine::EngineError::OutputTooSmall)
    );
    assert!(too_small.output.is_none());
}
