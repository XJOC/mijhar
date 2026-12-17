use super::*;
use crate::explorer::{Column, Table};

fn plan(fields: &[(&str, &str)]) -> Projection {
    let columns = fields
        .iter()
        .map(|&(name, ty)| Column {
            name: name.into(),
            data_type: ty.split(['(', ' ']).next().unwrap().into(),
            nullable: true,
            primary_key: false,
        })
        .collect();
    Projection {
        table: Table {
            name: "orders".into(),
            view: false,
            approx_rows: None,
            columns,
            relations: vec![],
        },
        positions: (1..=fields.len() as u64).collect(),
        column_types: fields.iter().map(|&(_, ty)| ty.into()).collect(),
    }
}

#[test]
fn nullable_columns_keep_their_declared_type_even_for_null_cells() {
    for (physical, wire) in [
        ("int", "INT"),
        ("int(11)", "INT"),
        ("bigint unsigned", "BIGINT UNSIGNED"),
        ("bigint(20) unsigned", "BIGINT UNSIGNED"),
        ("decimal(20,4)", "DECIMAL"),
        ("decimal(8,2)", "DECIMAL"),
        ("double", "DOUBLE"),
        ("tinyint(1)", "BOOLEAN"),
        ("varchar(80)", "VARCHAR"),
        ("varchar(100)", "VARCHAR"),
        ("text", "TEXT"),
        ("date", "DATE"),
        ("datetime", "DATETIME"),
        ("timestamp", "TIMESTAMP"),
        ("json", "JSON"),
        ("longtext", "TEXT"),
        ("bit(8)", "BIT"),
    ] {
        let p = plan(&[("value", physical)]);
        assert_eq!(
            check_pairs(&p, [("value", wire)].into_iter()),
            Ok(()),
            "{physical}"
        );
        assert!(check_pairs(&p, [("value", "NULL")].into_iter()).is_err());
    }
}

#[test]
fn blob_protocol_requires_both_pinned_longtext_types() {
    let wire = [("payload", "BLOB")];
    let alias = plan(&[("payload", "longtext")]);
    assert_eq!(check_pairs(&alias, wire.into_iter()), Ok(()));

    for (data, physical) in [
        ("blob", "blob"),
        ("longblob", "longblob"),
        ("varbinary", "varbinary(80)"),
        ("json", "json"),
        ("longtext", "blob"),
        ("blob", "longtext"),
        ("longtext", "longtext binary"),
        ("LONGTEXT", "longtext"),
        ("longtext", "LONGTEXT"),
    ] {
        let mut p = plan(&[("payload", physical)]);
        p.table.columns[0].data_type = data.into();
        assert_eq!(
            check_pairs(&p, wire.into_iter()),
            Err(EngineError::ExplorerUnknownTable),
            "{data} / {physical}"
        );
    }
}

#[test]
fn names_and_order_are_exact_even_when_types_match() {
    let p = plan(&[("مدينة", "int"), ("a.b", "int"), ("C`é", "int")]);
    let expected = [("مدينة", "INT"), ("a.b", "INT"), ("C`é", "INT")];
    assert_eq!(check_pairs(&p, expected.into_iter()), Ok(()));
    assert!(check_pairs(&p, expected[..2].iter().copied()).is_err());
    assert!(
        check_pairs(
            &p,
            [expected[0], expected[1], expected[2], ("extra", "INT")].into_iter()
        )
        .is_err()
    );
    let mut swapped = expected;
    swapped.swap(0, 1);
    assert!(check_pairs(&p, swapped.into_iter()).is_err());
    for name in ["مدينة", "C`é ", "c`é", "C`e\u{301}", "alias"] {
        let mut changed = expected;
        changed[2].0 = name;
        assert_eq!(
            check_pairs(&p, changed.into_iter()),
            Err(EngineError::ExplorerUnknownTable)
        );
    }
}

#[test]
fn incompatible_types_and_incomplete_plans_fail_closed() {
    for (physical, wire) in [
        ("bigint unsigned", "BIGINT"),
        ("int(11)", "INT UNSIGNED"),
        ("tinyint(1)", "TINYINT"),
        ("tinyint(4)", "BOOLEAN"),
        ("json", "TEXT"),
        ("longtext", "JSON"),
        ("text", "BLOB"),
        ("timestamp", "DATETIME"),
        ("varchar(20)", "TEXT"),
        ("unknown", "UNKNOWN"),
        ("int(bad)", "INT"),
        ("int", "UNKNOWN"),
    ] {
        assert!(check_pairs(&plan(&[("v", physical)]), [("v", wire)].into_iter()).is_err());
    }
    assert!(check_pairs(&plan(&[]), std::iter::empty()).is_err());
    let mut p = plan(&[("v", "int")]);
    p.column_types.clear();
    assert!(check_pairs(&p, [("v", "INT")].into_iter()).is_err());
}

#[test]
fn a_later_row_cannot_change_the_accepted_description() {
    let prepared = [("a", "INT"), ("b", "INT")];
    assert!(same_columns(prepared.into_iter(), prepared.into_iter()));
    for actual in [
        [("a", "INT"), ("b", "INT UNSIGNED")],
        [("b", "INT"), ("a", "INT")],
        [("a", "INT"), ("a", "INT")],
    ] {
        assert!(!same_columns(prepared.into_iter(), actual.into_iter()));
    }
    assert!(!same_columns(
        prepared.into_iter(),
        prepared[..1].iter().copied()
    ));
}

#[cfg(feature = "live-db")]
#[tokio::test]
async fn empty_page_mismatch_precedes_even_a_failing_writer() {
    use crate::executor::{Format, Sink};
    use crate::limits::Limits;
    use crate::mysql::{read::read_projected, session};
    use crate::template::Rendered;
    use std::time::Duration;

    let url = std::env::var("MIJHAR_TEST_URL").expect("test reader required");
    let pool = session::pool(
        session::connect_options(&url).unwrap(),
        1,
        Duration::from_secs(5),
    );
    let mut conn = pool.acquire().await.unwrap();
    conn.close_on_drop();
    let query = Rendered {
        sql: "SELECT id, c_int FROM types LIMIT 0".into(),
        binds: vec![],
    };
    let limits = Limits {
        max_rows: 1,
        max_bytes: 1,
    };
    for (fields, error) in [
        (
            [("c_int", "int"), ("id", "int")],
            EngineError::ExplorerUnknownTable,
        ),
        (
            [("id", "int"), ("c_int", "int unsigned")],
            EngineError::ExplorerUnknownTable,
        ),
        (
            [("id", "int"), ("c_int", "int")],
            EngineError::OutputTooSmall,
        ),
    ] {
        let result = read_projected(
            &mut conn,
            &query,
            &plan(&fields),
            limits,
            Sink::Buffer(Format::Json),
            Some(1),
        )
        .await;
        assert_eq!(result.err(), Some(error));
    }
}
