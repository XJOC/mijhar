use super::*;
use crate::explorer::Column;

fn sample() -> Projection {
    Projection {
        table: Table {
            name: "a.b`c".into(),
            view: false,
            approx_rows: None,
            columns: vec![Column {
                name: "مدينة".into(),
                data_type: "varchar".into(),
                nullable: false,
                primary_key: false,
            }],
            relations: vec![],
        },
        positions: vec![1],
        column_types: vec!["varchar(80)".into()],
    }
}

#[test]
fn pin_qualifies_identifiers_separately_without_reading_values() {
    assert_eq!(
        lock::statement("d`b", &sample()),
        "SELECT 1 FROM `d``b`.`a.b``c` LIMIT 0"
    );
}

#[test]
fn drift_in_type_or_key_invalidates_the_whole_projection() {
    let mut after = sample();
    assert!(lock::verify(&sample(), &after).is_ok());
    after.column_types[0] = "varchar(81)".into();
    assert_eq!(
        lock::verify(&sample(), &after),
        Err(EngineError::ExplorerUnknownTable)
    );
    let mut after = sample();
    after.table.columns[0].primary_key = true;
    assert_eq!(
        lock::verify(&sample(), &after),
        Err(EngineError::ExplorerUnknownTable)
    );
}

#[test]
fn moving_the_selected_name_to_an_identically_typed_column_is_denied() {
    let before = sample();
    let mut after = sample();
    after.positions[0] = 2;
    assert_eq!(
        lock::verify(&before, &after),
        Err(EngineError::ExplorerUnknownTable)
    );
}
