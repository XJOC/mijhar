use bi_engine::EngineError;
use bi_engine::explorer::selected::{self, GrantTable};
use bi_engine::explorer::{Filter, PageRequest, Sort, SortDirection};
use bi_engine::limits::QueryLimiter;
use bi_engine::source::Sources;
use serde_json::json;

use super::common::{NAMES, QUERY, metadata, project};
use super::format::{CSV_FIRST, CSV_NULL, assert_csv, assert_json, first, nulls};

#[tokio::test]
async fn reversed_grants_keep_physical_order_and_exact_values() {
    let fields = metadata().await;
    let columns = fields.grants();
    let grant = GrantTable {
        name: "types",
        columns: &columns,
    };
    let sources = Sources::new();
    let project = project();
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    let catalog = selected::schema(&sources, &slot, &project, std::slice::from_ref(&grant))
        .await
        .unwrap();
    assert_eq!(catalog.tables.len(), 1);
    let table = catalog.table("types").unwrap();
    assert!(!table.view);
    assert_eq!(table.approx_rows, None);
    assert!(table.relations.is_empty());
    assert_eq!(table.columns.len(), NAMES.len());
    for (i, column) in table.columns.iter().enumerate() {
        assert_eq!(column.name, NAMES[i]);
        assert_eq!(column.data_type, fields.data_types[i]);
        assert_eq!(column.primary_key, i == 0);
        assert_eq!(column.nullable, i != 0);
    }

    let request = PageRequest {
        number: 1,
        size: 200,
    };
    let page = selected::browse(&sources, &slot, &project, &grant, &QUERY, request).await;
    assert_json(&page, &NAMES, json!([first(), nulls()]), false, false);
    let csv = selected::export(&sources, &slot, &project, &grant, &QUERY).await;
    assert_csv(&csv, &[CSV_FIRST, CSV_NULL], false);
}

#[tokio::test]
async fn lookahead_and_empty_results_preserve_the_header() {
    let fields = metadata().await;
    let columns = fields.grants();
    let grant = GrantTable {
        name: "types",
        columns: &columns,
    };
    let sources = Sources::new();
    let project = project();
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    for (number, rows, more) in [
        (1, json!([first()]), true),
        (2, json!([nulls()]), false),
        (3, json!([]), false),
    ] {
        let request = PageRequest { number, size: 1 };
        let page = selected::browse(&sources, &slot, &project, &grant, &QUERY, request).await;
        assert_json(&page, &NAMES, rows, more, false);
    }
    let mut empty = QUERY;
    empty.filter = Some(Filter {
        column: "id",
        value: "3",
    });
    let request = PageRequest { number: 1, size: 1 };
    let page = selected::browse(&sources, &slot, &project, &grant, &empty, request).await;
    assert_json(&page, &NAMES, json!([]), false, false);
    let csv = selected::export(&sources, &slot, &project, &grant, &empty).await;
    assert_csv(&csv, &[], false);
}

#[tokio::test]
async fn sparse_projection_sorts_without_exposing_the_key() {
    let fields = metadata().await;
    let mut columns = fields.grants();
    columns.retain(|c| matches!(c.name, "c_int" | "c_text" | "c_bit"));
    let grant = GrantTable {
        name: "types",
        columns: &columns,
    };
    let sources = Sources::new();
    let project = project();
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    let catalog = selected::schema(&sources, &slot, &project, std::slice::from_ref(&grant))
        .await
        .unwrap();
    let table = catalog.table("types").unwrap();
    assert_eq!(catalog.tables.len(), 1);
    assert!(table.columns.iter().all(|c| !c.primary_key));
    assert!(
        table
            .columns
            .iter()
            .map(|c| c.name.as_str())
            .eq(["c_int", "c_text", "c_bit"])
    );
    let mut query = QUERY;
    query.sort = Some(Sort {
        column: "c_int",
        direction: SortDirection::Asc,
    });
    let request = PageRequest { number: 1, size: 2 };
    let page = selected::browse(&sources, &slot, &project, &grant, &query, request).await;
    assert_json(
        &page,
        &["c_int", "c_text", "c_bit"],
        json!([[null, null, null], [i32::MIN, "مرحبا بالعالم", 165]]),
        false,
        false,
    );
    let csv = selected::export(&sources, &slot, &project, &grant, &query).await;
    assert_eq!(
        super::format::body(&csv, 2, false),
        "\u{feff}c_int,c_text,c_bit\r\n,,\r\n-2147483648,مرحبا بالعالم,165\r\n"
    );
}

#[tokio::test]
async fn invalid_pages_never_produce_output() {
    let fields = metadata().await;
    let columns = fields.grants();
    let grant = GrantTable {
        name: "types",
        columns: &columns,
    };
    let sources = Sources::new();
    let project = project();
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    for (number, size) in [(0, 1), (1, 0), (1, 201), (u64::MAX, 2)] {
        let request = PageRequest { number, size };
        let page = selected::browse(&sources, &slot, &project, &grant, &QUERY, request).await;
        assert!(matches!(
            page.execution.error,
            Some(EngineError::ExplorerInvalidPage)
        ));
        assert!(page.execution.output.is_none());
        assert!(!page.has_next);
    }
}

#[tokio::test]
async fn row_and_byte_caps_drop_whole_rows_in_both_formats() {
    let fields = metadata().await;
    let columns = fields.grants();
    let grant = GrantTable {
        name: "types",
        columns: &columns,
    };
    let sources = Sources::new();
    let mut project = project();
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    let request = PageRequest {
        number: 1,
        size: 200,
    };
    project.limits.max_rows = 1;
    let page = selected::browse(&sources, &slot, &project, &grant, &QUERY, request).await;
    assert_json(&page, &NAMES, json!([first()]), false, true);
    let csv = selected::export(&sources, &slot, &project, &grant, &QUERY).await;
    assert_csv(&csv, &[CSV_FIRST], true);

    // Both headers fit, but neither first row can fit in the remaining space.
    project.limits.max_rows = 2;
    project.limits.max_bytes = 200;
    let page = selected::browse(&sources, &slot, &project, &grant, &QUERY, request).await;
    assert_json(&page, &NAMES, json!([]), false, true);
    let csv = selected::export(&sources, &slot, &project, &grant, &QUERY).await;
    assert_csv(&csv, &[], true);
}
