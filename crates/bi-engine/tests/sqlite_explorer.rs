//! A SQLite project through the table explorer, the filter template and the
//! click-through rows: what a person does with the file once it is a project.

#[cfg(test)]
mod sqlite_support;

use std::sync::Arc;

use bi_engine::EngineError;
use bi_engine::drill::RowsBy;
use bi_engine::executor::{Execution, Format, Query, Status, execute, execute_by};
use bi_engine::explorer::{
    Page, PageRequest, Relation, Search, Sort, SortDirection, TableQuery, browse, export, schema,
};
use bi_engine::limits::QueryLimiter;
use bi_engine::source::Sources;
use bi_engine::template::{VarKind, Variable};
use serde_json::{Value, json};
use sqlite_support::{body, json_of, run, sales};

fn table(name: &str) -> TableQuery<'_> {
    TableQuery {
        table: name,
        sort: None,
        search: None,
        filter: None,
    }
}

async fn page_of(query: &TableQuery<'_>, number: u64, size: u64) -> Page {
    let page = PageRequest { number, size };
    browse(
        &Sources::new(),
        &QueryLimiter::new(4),
        &sales(1),
        query,
        page,
    )
    .await
}

/// One column of every row of a JSON page.
fn column(execution: &Execution, i: usize) -> Vec<Value> {
    let value: Value = serde_json::from_str(&body(execution)).unwrap_or_default();
    value["rows"]
        .as_array()
        .map(|rows| rows.iter().map(|row| row[i].clone()).collect())
        .unwrap_or_default()
}

#[tokio::test]
async fn the_catalog_lists_tables_views_columns_and_keys() {
    let catalog = schema(&Sources::new(), &QueryLimiter::new(4), &sales(1))
        .await
        .unwrap();
    let names: Vec<&str> = catalog.tables.iter().map(|t| t.name.as_str()).collect();
    // The table SQLite keeps for AUTOINCREMENT is not listed.
    assert_eq!(
        names,
        [
            "big_orders",
            "blobs",
            "customers",
            "notes",
            "numbers",
            "orders",
            "tags",
            "types",
            "weird \"name\""
        ]
    );
    let orders = catalog.table("orders").unwrap();
    assert!(!orders.view);
    assert_eq!(orders.approx_rows, None);
    let columns: Vec<(&str, &str, bool, bool)> = orders
        .columns
        .iter()
        .map(|c| {
            (
                c.name.as_str(),
                c.data_type.as_str(),
                c.nullable,
                c.primary_key,
            )
        })
        .collect();
    assert_eq!(
        columns,
        [
            ("id", "integer", true, true),
            ("customer_id", "integer", false, false),
            ("total", "real", true, false),
            ("status", "text", true, false),
            ("created_at", "datetime", true, false),
            ("shipped", "date", true, false),
            ("paid", "boolean", true, false),
        ]
    );
    let view = catalog.table("big_orders").unwrap();
    assert!(view.view);
    assert_eq!(view.columns.len(), 2);
}

#[tokio::test]
async fn a_declared_type_loses_its_size_and_a_name_with_quotes_is_kept() {
    let catalog = schema(&Sources::new(), &QueryLimiter::new(4), &sales(1))
        .await
        .unwrap();
    // A type with a size loses it, and a column with no type has none.
    let types = catalog.table("types").unwrap();
    let kind = |name: &str| {
        types
            .columns
            .iter()
            .find(|c| c.name == name)
            .map(|c| c.data_type.as_str())
    };
    assert_eq!(kind("c_dec"), Some("numeric"));
    assert_eq!(kind("c_sized"), Some("datetime"));
    assert_eq!(kind("c_tiny"), Some("tinyint"));
    assert_eq!(kind("c_any"), Some(""));
    let weird = catalog.table("weird \"name\"").unwrap();
    assert_eq!(weird.columns[0].name, "col \"q\"");
    assert!(weird.columns[1].primary_key);
}

#[tokio::test]
async fn a_view_the_library_cannot_read_leaves_the_catalog_whole() {
    // `unreadable_view` calls a function this build lacks, and `unsafe_view`
    // one that a view may not call: the other tables still list.
    let catalog = schema(&Sources::new(), &QueryLimiter::new(4), &sales(1))
        .await
        .unwrap();
    assert!(catalog.table("customers").is_some());
    assert!(catalog.table("unreadable_view").is_none());
    assert!(catalog.table("unsafe_view").is_none());
    for sql in ["SELECT * FROM unreadable_view", "SELECT * FROM unsafe_view"] {
        let execution = run(sql, Format::Json).await;
        assert_eq!(execution.error, Some(EngineError::QueryFailed), "{sql}");
    }
}

#[tokio::test]
async fn relations_name_the_table_and_column_the_catalog_spells() {
    let catalog = schema(&Sources::new(), &QueryLimiter::new(4), &sales(1))
        .await
        .unwrap();
    let relation = |column: &str, ref_table: &str, ref_column: &str| Relation {
        column: column.to_owned(),
        ref_table: ref_table.to_owned(),
        ref_column: ref_column.to_owned(),
    };
    assert_eq!(
        catalog.table("orders").unwrap().relations,
        [relation("customer_id", "customers", "id")]
    );
    // `REFERENCES orders` names no column: the primary key of `orders`.
    assert_eq!(
        catalog.table("notes").unwrap().relations,
        [relation("order_id", "orders", "id")]
    );
    // `REFERENCES Customers (ID)` in other letter case than the table.
    assert_eq!(
        catalog.table("tags").unwrap().relations,
        [relation("customer_id", "customers", "id")]
    );
    assert!(catalog.table("customers").unwrap().relations.is_empty());
}

#[tokio::test]
async fn the_catalog_is_kept_until_the_pool_is_invalidated() {
    let sources = Sources::new();
    let limiter = QueryLimiter::new(4);
    let project = sales(2);
    let first = schema(&sources, &limiter, &project).await.unwrap();
    let again = schema(&sources, &limiter, &project).await.unwrap();
    assert!(Arc::ptr_eq(&first, &again));
    sources.invalidate(project.id).await;
    let fresh = schema(&sources, &limiter, &project).await.unwrap();
    assert!(!Arc::ptr_eq(&first, &fresh));
    assert_eq!(first, fresh);
}

#[tokio::test]
async fn pages_follow_each_other_without_repeating_a_row() {
    let numbers = table("numbers");
    let first = page_of(&numbers, 1, 30).await;
    assert_eq!(
        first.execution.status,
        Status::Ok,
        "{:?}",
        first.execution.error
    );
    assert_eq!(
        column(&first.execution, 0),
        (1..=30).map(Value::from).collect::<Vec<_>>()
    );
    assert_eq!(first.execution.rows, 30);
    assert!(first.has_next);
    let second = page_of(&numbers, 2, 30).await;
    assert_eq!(
        column(&second.execution, 0),
        (31..=60).map(Value::from).collect::<Vec<_>>()
    );
    let last = page_of(&numbers, 3334, 30).await;
    assert_eq!(
        column(&last.execution, 0),
        (99_991..=100_000).map(Value::from).collect::<Vec<_>>()
    );
    assert!(!last.has_next);
    let past = page_of(&numbers, 3335, 30).await;
    assert!(column(&past.execution, 0).is_empty());
}

#[tokio::test]
async fn a_sort_orders_the_pages_and_the_key_breaks_ties() {
    let mut orders = table("orders");
    orders.sort = Some(Sort {
        column: "status",
        direction: SortDirection::Desc,
    });
    let page = page_of(&orders, 1, 6).await;
    // void, paid x3 by id, open x2 by id.
    assert_eq!(
        column(&page.execution, 0),
        [4, 1, 3, 6, 2, 5].map(Value::from)
    );
    orders.sort = Some(Sort {
        column: "id",
        direction: SortDirection::Desc,
    });
    let page = page_of(&orders, 1, 3).await;
    assert_eq!(column(&page.execution, 0), [6, 5, 4].map(Value::from));
}

#[tokio::test]
async fn a_search_matches_wildcards_literally_and_ignores_ascii_case() {
    let sources = Sources::new();
    for (text, expected) in [
        ("%", vec![3]),
        ("_", vec![3]),
        ("!", vec![3]),
        ("100%_", vec![3]),
        ("AHMAD", vec![1]),
        ("ليلى", vec![2]),
    ] {
        let mut customers = table("customers");
        customers.search = Some(Search {
            column: "name",
            text,
        });
        let page = browse(
            &sources,
            &QueryLimiter::new(4),
            &sales(1),
            &customers,
            PageRequest {
                number: 1,
                size: 10,
            },
        )
        .await;
        assert_eq!(
            page.execution.status,
            Status::Ok,
            "{text}: {:?}",
            page.execution.error
        );
        let ids: Vec<Value> = expected.into_iter().map(Value::from).collect();
        assert_eq!(column(&page.execution, 0), ids, "{text}");
    }
    // A number column is searched as the text it prints as.
    let mut orders = table("orders");
    orders.search = Some(Search {
        column: "total",
        text: "99.9",
    });
    let page = page_of(&orders, 1, 10).await;
    assert_eq!(column(&page.execution, 0), [5].map(Value::from));
}

#[tokio::test]
async fn a_jump_along_a_key_compares_the_text_as_the_column_does() {
    for (table_name, column_name, value, expected) in [
        ("orders", "customer_id", "2", vec![3, 4]),
        ("orders", "status", "paid", vec![1, 3, 6]),
        ("customers", "name", "ليلى", vec![2]),
        ("orders", "customer_id", "nope", vec![]),
    ] {
        let mut query = table(table_name);
        query.filter = Some(bi_engine::explorer::Filter {
            column: column_name,
            value,
        });
        let page = page_of(&query, 1, 10).await;
        assert_eq!(
            page.execution.status,
            Status::Ok,
            "{value}: {:?}",
            page.execution.error
        );
        assert_eq!(
            column(&page.execution, 0),
            expected
                .iter()
                .copied()
                .map(Value::from)
                .collect::<Vec<_>>(),
            "{table_name}.{column_name} = {value}"
        );
    }
}

#[tokio::test]
async fn a_name_that_is_not_in_the_catalog_never_reaches_the_sql() {
    for (name, error) in [
        ("sqlite_master", EngineError::ExplorerUnknownTable),
        (
            "orders; DROP TABLE orders",
            EngineError::ExplorerUnknownTable,
        ),
        ("ORDERS", EngineError::ExplorerUnknownTable),
        ("main.orders", EngineError::ExplorerUnknownTable),
    ] {
        let page = page_of(&table(name), 1, 10).await;
        assert_eq!(page.execution.error, Some(error), "{name}");
    }
    let mut orders = table("orders");
    orders.sort = Some(Sort {
        column: "id; DROP TABLE orders",
        direction: SortDirection::Asc,
    });
    let page = page_of(&orders, 1, 10).await;
    assert_eq!(
        page.execution.error,
        Some(EngineError::ExplorerUnknownColumn)
    );
    let odd = table("weird \"name\"");
    let page = page_of(&odd, 1, 10).await;
    assert_eq!(
        page.execution.status,
        Status::Ok,
        "{:?}",
        page.execution.error
    );
    assert_eq!(column(&page.execution, 0), ["x"].map(Value::from));
}

#[tokio::test]
async fn an_export_is_cut_at_the_projects_row_limit() {
    let mut project = sales(4);
    project.limits.max_rows = 50;
    let execution = export(
        &Sources::new(),
        &QueryLimiter::new(4),
        &project,
        &table("numbers"),
    )
    .await;
    assert_eq!(execution.status, Status::Truncated);
    assert_eq!(execution.rows, 50);
    // Excel needs the byte order mark to read the file as UTF-8.
    let text = body(&execution);
    let lines: Vec<&str> = text
        .trim_start_matches('\u{feff}')
        .lines()
        .take(3)
        .collect();
    assert_eq!(lines, ["n", "1", "2"]);
}

fn var<'a>(name: &'a str, kind: VarKind, multiple: bool, values: &'a [String]) -> Variable<'a> {
    Variable {
        name,
        kind,
        multiple,
        values,
    }
}

async fn with_filters(sql: &str, vars: &[Variable<'_>]) -> Execution {
    let query = Query {
        sql,
        vars,
        format: Format::Json,
    };
    execute(&Sources::new(), &QueryLimiter::new(4), &sales(5), &query).await
}

async fn ids_for(vars: &[Variable<'_>]) -> Value {
    let sql = "SELECT id FROM orders WHERE 1 = 1 \
               [[AND status IN ({{status}})]] [[AND total >= {{min}}]] \
               [[AND created_at >= {{from}}]] [[AND customer_id = {{customer}}]] ORDER BY id";
    json_of(&with_filters(sql, vars).await)["rows"].clone()
}

#[tokio::test]
async fn filters_bind_text_numbers_lists_and_dates() {
    let none: Vec<String> = Vec::new();
    let strings =
        |items: &[&str]| -> Vec<String> { items.iter().map(|s| (*s).to_owned()).collect() };
    let (paid, open) = (strings(&["paid"]), strings(&["paid", "open"]));
    let (min, from, customer) = (strings(&["100"]), strings(&["2024-02-01"]), strings(&["2"]));

    let all = ids_for(&[
        var("status", VarKind::Text, true, &none),
        var("min", VarKind::Number, false, &none),
        var("from", VarKind::Date, false, &none),
        var("customer", VarKind::Number, false, &none),
    ])
    .await;
    assert_eq!(all, json!([[1], [2], [3], [4], [5], [6]]));

    let by_status = ids_for(&[
        var("status", VarKind::Text, true, &open),
        var("min", VarKind::Number, false, &none),
        var("from", VarKind::Date, false, &none),
        var("customer", VarKind::Number, false, &none),
    ])
    .await;
    assert_eq!(by_status, json!([[1], [2], [3], [5], [6]]));

    let all_set = ids_for(&[
        var("status", VarKind::Text, true, &paid),
        var("min", VarKind::Number, false, &min),
        var("from", VarKind::Date, false, &from),
        var("customer", VarKind::Number, false, &customer),
    ])
    .await;
    assert_eq!(all_set, json!([[3]]));
}

#[tokio::test]
async fn a_bound_text_never_changes_the_shape_of_the_query() {
    let hostile = [
        "x' OR '1'='1".to_owned(),
        "1; ATTACH 'a' AS b".to_owned(),
        "\0".to_owned(),
    ];
    for value in &hostile {
        let values = [value.clone()];
        let vars = [var("s", VarKind::Text, false, &values)];
        let execution = with_filters("SELECT id FROM orders WHERE status = {{s}}", &vars).await;
        assert_eq!(
            execution.status,
            Status::Ok,
            "{value:?}: {:?}",
            execution.error
        );
        assert_eq!(json_of(&execution)["rows"], json!([]), "{value:?}");
    }
    // A variable inside a string or a quoted name is refused, not left in.
    let values = ["a".to_owned()];
    let vars = [var("s", VarKind::Text, false, &values)];
    for sql in [
        "SELECT '{{s}}' AS a",
        "SELECT \"{{s}}\" AS a",
        "SELECT 1 AS `{{s}}`",
    ] {
        let execution = with_filters(sql, &vars).await;
        assert_eq!(
            execution.error,
            Some(EngineError::TemplateVariableInString),
            "{sql}"
        );
    }
}

#[tokio::test]
async fn a_comment_and_a_string_hide_a_variable_from_the_template_as_sqlite_reads_them() {
    let values = ["7".to_owned()];
    let vars = [var("n", VarKind::Number, false, &values)];
    // `--` needs no space after it, `#` is not a comment, a backslash is not
    // an escape, and `/* */` does not nest: each is read as SQLite reads it.
    for (sql, expected) in [
        ("SELECT {{n}} AS a --{{n}}\n", json!([[7]])),
        ("SELECT 'a\\' || {{n}} AS a", json!([["a\\7"]])),
        ("SELECT /* /* {{n}} */ {{n}} AS a", json!([[7]])),
        ("SELECT 1 AS a /* {{n}} */ WHERE {{n}} = 7", json!([[1]])),
    ] {
        let execution = with_filters(sql, &vars).await;
        assert_eq!(execution.status, Status::Ok, "{sql}: {:?}", execution.error);
        assert_eq!(json_of(&execution)["rows"], expected, "{sql}");
    }
}

#[tokio::test]
async fn the_rows_behind_a_click_are_the_cards_rows_wrapped_in_one_condition() {
    let query = Query {
        sql: "SELECT id, status, id % 2 AS half, total FROM orders",
        vars: &[],
        format: Format::Json,
    };
    let sources = Sources::new();
    for (column, value, expected) in [
        ("status", "paid", vec![1, 3, 6]),
        ("half", "1", vec![1, 3, 5]),
        ("id", "4", vec![4]),
        ("status", "x' OR '1'='1", vec![]),
        ("status", "paid%", vec![]),
    ] {
        let by = RowsBy { column, value };
        let execution = execute_by(&sources, &QueryLimiter::new(4), &sales(6), &query, &[by]).await;
        assert_eq!(
            execution.status,
            Status::Ok,
            "{column}={value}: {:?}",
            execution.error
        );
        assert_eq!(
            column_of(&execution),
            expected
                .iter()
                .copied()
                .map(Value::from)
                .collect::<Vec<_>>(),
            "{column}={value}"
        );
    }
    // A column the source does not return is the database's error.
    let by = RowsBy {
        column: "nope",
        value: "1",
    };
    let execution = execute_by(&sources, &QueryLimiter::new(4), &sales(6), &query, &[by]).await;
    assert_eq!(execution.error, Some(EngineError::QueryFailed));
    // The source's last line may be a comment.
    let commented = Query {
        sql: "SELECT id FROM orders WHERE id = 2 -- the end;",
        vars: &[],
        format: Format::Json,
    };
    let by = RowsBy {
        column: "id",
        value: "2",
    };
    let execution = execute_by(
        &sources,
        &QueryLimiter::new(4),
        &sales(6),
        &commented,
        &[by],
    )
    .await;
    assert_eq!(column_of(&execution), [2].map(Value::from));
}

#[tokio::test]
async fn a_mark_of_a_split_chart_keeps_the_rows_of_both_its_values() {
    let query = Query {
        sql: "SELECT id, status, id % 2 AS half FROM orders",
        vars: &[],
        format: Format::Json,
    };
    for (half, status, expected) in [
        ("1", "paid", vec![1, 3]),
        ("0", "paid", vec![6]),
        ("1", "nobody", vec![]),
    ] {
        let by = [
            RowsBy {
                column: "half",
                value: half,
            },
            RowsBy {
                column: "status",
                value: status,
            },
        ];
        let limiter = QueryLimiter::new(4);
        let execution = execute_by(&Sources::new(), &limiter, &sales(6), &query, &by).await;
        let expected: Vec<_> = expected.into_iter().map(Value::from).collect();
        assert_eq!(column_of(&execution), expected, "{half} {status}");
    }
}

fn column_of(execution: &Execution) -> Vec<Value> {
    column(execution, 0)
}
