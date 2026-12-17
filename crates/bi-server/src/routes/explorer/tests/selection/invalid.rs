use super::*;

#[tokio::test]
async fn hidden_and_unknown_tables_are_indistinguishable_offline() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let reader = Reader::new(&state).await;
    for table in ["payroll", "missing_table", "Sales_orders"] {
        for uri in reader.paths(table, "") {
            let response = reader.request(&state, &uri).await;
            check_error(response, StatusCode::FORBIDDEN, "forbidden").await;
        }
    }
    reader.no_visits(&state).await;
    check_logs(&state, "explorer_unknown_table").await;
}

#[tokio::test]
async fn every_column_reference_is_checked_even_for_an_empty_search() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let reader = Reader::new(&state).await;
    for column in ["phone", "missing_column", "City"] {
        for query in [
            format!("sort_by={column}&sort_dir=desc"),
            format!("search_col={column}&search=needle"),
            format!("search_col={column}&search="),
            format!("filter_col={column}&filter_val=needle"),
            format!("filter_col={column}&filter_val="),
        ] {
            for uri in reader.paths("sales_orders", &query) {
                let response = reader.request(&state, &uri).await;
                check_error(response, StatusCode::FORBIDDEN, "forbidden").await;
            }
        }
    }
    reader.no_visits(&state).await;
    check_logs(&state, "explorer_unknown_column").await;
}

// The engine may log a validation error before opening the source.
async fn check_logs(state: &AppState, code: &str) {
    for log in fixtures::query_logs(&state.pool).await {
        assert_eq!(log.status, "error");
        assert_eq!(log.error_code.as_deref(), Some(code));
        assert_eq!(log.row_count, 0);
    }
}

#[tokio::test]
async fn incomplete_pairs_are_input_errors_before_execution() {
    let (_dir, state) = crate::test_support::state().await.unwrap();
    let reader = Reader::new(&state).await;
    for query in [
        "sort_by=city",
        "sort_by=phone",
        "sort_dir=asc",
        "search_col=city",
        "search_col=phone",
        "search=",
        "filter_col=city",
        "filter_col=phone",
        "filter_val=needle",
    ] {
        for uri in reader.paths("sales_orders", query) {
            let response = reader.request(&state, &uri).await;
            check_error(response, StatusCode::UNPROCESSABLE_ENTITY, "invalid_input").await;
        }
    }
    reader.no_visits(&state).await;
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}
