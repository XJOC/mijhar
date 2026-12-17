use super::selected::{self, GrantColumn, GrantTable, render};
use super::*;
use crate::limits::{Cell, Limits};
use crate::source::Connection;

const PAGE: PageRequest = PageRequest {
    number: 3,
    size: 200,
};
const QUERY: TableQuery<'static> = TableQuery {
    table: "sales`orders",
    sort: None,
    search: None,
    filter: None,
};
const GRANT: GrantTable<'static> = GrantTable {
    name: QUERY.table,
    columns: &[
        GrantColumn {
            name: "amount.net",
            column_type: "int",
        },
        GrantColumn {
            name: "مدينة",
            column_type: "varchar(80)",
        },
    ],
};

fn project() -> ProjectSource {
    ProjectSource {
        id: 1,
        kind: SourceKind::MySql,
        connection: Connection::Fields {
            host: String::new(),
            port: 0,
            user: String::new(),
            password: None,
        },
        db_name: "db`one".into(),
        max_connections: 1,
        limits: Limits {
            max_rows: 500,
            max_bytes: 4096,
        },
        query_timeout: Duration::from_secs(1),
    }
}

fn verified() -> Table {
    Table {
        name: QUERY.table.into(),
        view: false,
        approx_rows: None,
        relations: vec![],
        columns: [("مدينة", "varchar"), ("amount.net", "int")]
            .into_iter()
            .map(|(name, kind)| Column {
                name: name.into(),
                data_type: kind.into(),
                nullable: false,
                primary_key: false,
            })
            .collect(),
    }
}

#[test]
fn both_queries_use_physical_order_and_bound_values() {
    let q = TableQuery {
        sort: Some(Sort {
            column: "amount.net",
            direction: SortDirection::Desc,
        }),
        search: Some(Search {
            column: "مدينة",
            text: "!%_",
        }),
        filter: Some(Filter {
            column: "مدينة",
            value: "' OR 1=1",
        }),
        ..QUERY
    };
    let sql = "SELECT `مدينة`, `amount.net` FROM `db``one`.`sales``orders` WHERE `مدينة` LIKE ? ESCAPE '!' AND `مدينة` = ? ORDER BY `amount.net` DESC LIMIT ?";
    let page = render(&verified(), &q, Some(PAGE), &project()).unwrap();
    let file = render(&verified(), &q, None, &project()).unwrap();
    assert_eq!(page.sql, format!("{sql} OFFSET ?"));
    assert_eq!(file.sql, sql);
    use BindValue::{Int, Text};
    assert_eq!(
        page.binds,
        [
            Text("%!!!%!_%".into()),
            Text("' OR 1=1".into()),
            Int(201),
            Int(400)
        ]
    );
    assert_eq!(
        file.binds,
        [Text("%!!!%!_%".into()), Text("' OR 1=1".into()), Int(501)]
    );
}

#[test]
fn only_verified_key_flags_break_ties() {
    let mut table = verified();
    let q = TableQuery {
        search: Some(Search {
            column: "مدينة",
            text: "",
        }),
        ..QUERY
    };
    let base = "SELECT `مدينة`, `amount.net` FROM `db``one`.`sales``orders`";
    assert_eq!(
        render(&table, &q, None, &project()).unwrap().sql,
        format!("{base} LIMIT ?")
    );
    for col in &mut table.columns {
        col.primary_key = true;
    }
    assert_eq!(
        render(&table, &q, None, &project()).unwrap().sql,
        format!("{base} ORDER BY `مدينة` ASC, `amount.net` ASC LIMIT ?")
    );
    let sorted = TableQuery {
        sort: Some(Sort {
            column: "amount.net",
            direction: SortDirection::Desc,
        }),
        ..q
    };
    assert_eq!(
        render(&table, &sorted, None, &project()).unwrap().sql,
        format!("{base} ORDER BY `amount.net` DESC, `مدينة` ASC LIMIT ?")
    );
}

#[test]
fn projected_headers_and_values_match_in_both_buffers() {
    let table = verified();
    let encode = |format, populated| {
        let mut writer = Sink::Buffer(format)
            .writer(
                project().limits,
                table.columns.iter().map(|c| c.name.as_str()),
            )
            .unwrap();
        if populated {
            for (city, amount) in [("ألف", 100), ("ألف", 50), ("باء", 70)] {
                assert!(writer.begin_row());
                writer.cell(Cell::Text(city));
                writer.cell(Cell::Int(amount));
                assert!(writer.end_row());
            }
        }
        String::from_utf8(writer.finish().chunks.concat()).unwrap()
    };
    assert_eq!(
        encode(Format::Json, true),
        r#"{"columns":["مدينة","amount.net"],"rows":[["ألف",100],["ألف",50],["باء",70]],"truncated":false}"#
    );
    assert_eq!(
        encode(Format::Csv, true),
        "\u{feff}مدينة,amount.net\r\nألف,100\r\nألف,50\r\nباء,70\r\n"
    );
    assert_eq!(
        encode(Format::Json, false),
        r#"{"columns":["مدينة","amount.net"],"rows":[],"truncated":false}"#
    );
    assert_eq!(encode(Format::Csv, false), "\u{feff}مدينة,amount.net\r\n");
}

async fn refused(
    p: &ProjectSource,
    grant: &GrantTable<'_>,
    q: &TableQuery<'_>,
    error: EngineError,
) {
    let sources = Sources::new();
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    selected::POOL_LOOKUPS.set(0);
    let page = selected::browse(&sources, &slot, p, grant, q, PAGE).await;
    assert_eq!(selected::POOL_LOOKUPS.get(), 0);
    assert!(!page.has_next);
    let file = selected::export(&sources, &slot, p, grant, q).await;
    assert_eq!(selected::POOL_LOOKUPS.get(), 0);
    for result in [page.execution, file] {
        assert_eq!(result.error.as_ref(), Some(&error));
        assert!(result.output.is_none());
        assert_eq!(result.rows, 0);
    }
}

#[tokio::test]
async fn unsupported_engines_rejected_at_every_entry() {
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    for kind in [SourceKind::Postgres, SourceKind::Sqlite] {
        let p = ProjectSource { kind, ..project() };
        assert_eq!(
            selected::schema(&Sources::new(), &slot, &p, &[GRANT]).await,
            Err(EngineError::SourceKindUnsupported)
        );
        refused(&p, &GRANT, &QUERY, EngineError::SourceKindUnsupported).await;
        for page in [None, Some(PAGE)] {
            assert_eq!(
                render(&verified(), &QUERY, page, &p),
                Err(EngineError::SourceKindUnsupported)
            );
        }
    }
}

#[tokio::test]
async fn denied_names_fail_before_pool_lookup_even_for_empty_values() {
    // An allowed name reaches the probe even with no configured credentials.
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    selected::POOL_LOOKUPS.set(0);
    let control = selected::export(&Sources::new(), &slot, &project(), &GRANT, &QUERY).await;
    assert_eq!(control.error, Some(EngineError::SourceNotConfigured));
    assert_eq!(selected::POOL_LOOKUPS.get(), 1);

    for name in ["", "payroll", "unknown", "SALES`orders", "sales`orders "] {
        refused(
            &project(),
            &GRANT,
            &TableQuery {
                table: name,
                ..QUERY
            },
            EngineError::ExplorerUnknownTable,
        )
        .await;
    }
    for column in [
        "",
        "phone",
        "note",
        "id",
        "unknown",
        "Amount.net",
        "مدينة ",
        "مدين\u{64e}ة",
    ] {
        for q in [
            TableQuery {
                sort: Some(Sort {
                    column,
                    direction: SortDirection::Asc,
                }),
                ..QUERY
            },
            TableQuery {
                filter: Some(Filter { column, value: "" }),
                ..QUERY
            },
            TableQuery {
                search: Some(Search { column, text: "" }),
                ..QUERY
            },
            TableQuery {
                search: Some(Search { column, text: "x" }),
                ..QUERY
            },
        ] {
            refused(&project(), &GRANT, &q, EngineError::ExplorerUnknownColumn).await;
            assert_eq!(
                render(&verified(), &q, None, &project()),
                Err(EngineError::ExplorerUnknownColumn)
            );
        }
    }
}

#[tokio::test]
async fn invalid_grants_and_offsets_never_need_a_configured_source() {
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    let sources = Sources::new();
    let p = project();
    for tables in [&[][..], &[GRANT, GRANT]] {
        assert_eq!(
            selected::schema(&sources, &slot, &p, tables).await,
            Err(EngineError::ExplorerUnknownTable)
        );
    }
    let empty = GrantColumn {
        name: "x",
        column_type: " ",
    };
    let col = GrantColumn {
        name: "x",
        column_type: "int",
    };
    for columns in [
        &[][..],
        &[empty],
        &[col, col],
        &[GrantColumn { name: "", ..col }],
        &[GrantColumn { name: "*", ..col }],
        &[GrantColumn { name: " x", ..col }],
        &[GrantColumn {
            column_type: "int\n",
            ..col
        }],
    ] {
        let grant = GrantTable { columns, ..GRANT };
        refused(&p, &grant, &QUERY, EngineError::ExplorerUnknownColumn).await;
        assert_eq!(
            selected::schema(&sources, &slot, &p, &[grant]).await,
            Err(EngineError::ExplorerUnknownColumn)
        );
    }
    for (number, size) in [(0, 1), (1, 0), (1, 201), (u64::MAX, 1), (u64::MAX, 200)] {
        let page = selected::browse(
            &sources,
            &slot,
            &p,
            &GRANT,
            &QUERY,
            PageRequest { number, size },
        )
        .await;
        assert_eq!(page.execution.error, Some(EngineError::ExplorerInvalidPage));
        assert!(page.execution.output.is_none());
    }
}

#[tokio::test]
async fn oversized_grants_are_rejected_before_opening_a_pool() {
    let limiter = QueryLimiter::new(1);
    let slot = limiter.acquire().await.unwrap();
    let sources = Sources::new();
    let p = project();
    let large_type = "x".repeat(64 * 1024);
    let col = GrantColumn {
        name: "x",
        column_type: &large_type,
    };
    let oversized = GrantTable {
        columns: &[col],
        ..GRANT
    };
    let wide = GrantTable {
        columns: &[GRANT.columns[0]; 513],
        ..GRANT
    };
    for tables in [&[GRANT; 65][..], &[wide], &[oversized]] {
        assert_eq!(
            selected::schema(&sources, &slot, &p, tables).await,
            Err(EngineError::CatalogTooLarge)
        );
    }
    refused(&p, &oversized, &QUERY, EngineError::CatalogTooLarge).await;
}
