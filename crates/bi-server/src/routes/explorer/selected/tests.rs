use super::*;
use bi_engine::explorer::{Filter, Search, Sort, SortDirection};
use bi_store::repos::permissions::selection::{SelectedColumn, SelectedTable};

#[test]
fn references_must_belong_to_the_same_table_even_with_empty_values() {
    let table = |name: &str, column: &str| SelectedTable {
        name: name.into(),
        columns: vec![SelectedColumn {
            name: column.into(),
            column_type: "int(11)".into(),
        }],
    };
    let mut selection = Selection {
        project_id: 1,
        source_revision: 2,
        tables: vec![table("orders", "amount"), table("other", "id")],
    };
    let mut query = TableQuery {
        table: "orders",
        sort: Some(Sort {
            column: "amount",
            direction: SortDirection::Asc,
        }),
        search: Some(Search {
            column: "amount",
            text: "",
        }),
        filter: Some(Filter {
            column: "amount",
            value: "",
        }),
    };
    let grant = columns(&selection, &query).unwrap();
    assert_eq!(grant.len(), 1);
    assert_eq!((grant[0].name, grant[0].column_type), ("amount", "int(11)"));
    selection.tables[0].columns[0].column_type = "UNKNOWN".into();
    assert!(matches!(
        columns(&selection, &query),
        Err(AppError::Forbidden)
    ));
    selection.tables[0].columns[0].column_type = "int(11)".into();
    query.filter = Some(Filter {
        column: "id",
        value: "",
    });
    assert!(matches!(
        columns(&selection, &query),
        Err(AppError::Forbidden)
    ));
}

#[test]
fn stale_metadata_is_hidden_without_masking_other_errors() {
    for error in [
        EngineError::ExplorerUnknownColumn,
        EngineError::ExplorerUnknownTable,
    ] {
        assert!(matches!(hide_reference(error.into()), AppError::Forbidden));
    }
    assert!(matches!(
        hide_reference(EngineError::SourceNotConfigured.into()),
        AppError::Engine(EngineError::SourceNotConfigured)
    ));
}
