use axum::http::{Method, StatusCode};
use bi_engine::explorer::{Catalog, Column, Table};
use bi_engine::template::{self, BindValue, VarKind, Variable};
use bi_engine::{guard, source::SourceKind};
use bi_store::builder::BuilderDef;
use bi_store::json_fields::VisualConfig;
use bi_store::models::Role;
use serde_json::{Value, json};

use super::{generate, preview_sql, written};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query;
use crate::test_support::{self, call, fixtures, roles, signed_in};

#[test]
fn a_sum_cannot_silently_coerce_text_or_an_unknown_column() {
    let mut def = orders();
    for name in ["city", "day", "absent", "Amount"] {
        def.measures[0].column = Some(column(name));
        assert!(generate(&def, &visual(), &catalog()).is_err(), "{name}");
    }
}

fn column(name: &str) -> bi_store::builder::ColumnRef {
    serde_json::from_value(json!({"table": "orders", "name": name})).unwrap()
}

fn orders() -> BuilderDef {
    serde_json::from_value(json!({
        "version": 1, "table": "orders", "joins": [], "computed": [],
        "columns": [], "sort": [], "limit": null,
        "conditions": [
            {"column": column("region"), "op": "is", "values": ["central"]},
            {"column": column("city"), "op": "filter", "filter": "cities"}
        ],
        "breakdowns": [
            {"column": column("region"), "as": "area"},
            {"column": column("city"), "as": "town"},
            {"column": column("channel"), "as": "channel"}
        ],
        "measures": [
            {"fn": "sum", "column": column("amount"), "as": "sales"},
            {"fn": "count", "as": "requests"},
            {"fn": "avg", "column": column("amount"), "as": "mean"},
            {"fn": "distinct", "column": column("buyer"), "as": "buyers"}
        ]
    }))
    .unwrap()
}

fn visual() -> VisualConfig {
    serde_json::from_value(json!({
        "click": "off", "x": "area", "col_col": "channel", "y": ["buyers"],
        "pivot_levels": {
            "children": ["town"],
            "measures": [
                {"as": "sales", "fn": "sum"}, {"as": "requests", "fn": "count"},
                {"as": "mean", "fn": "avg"}, {"as": "buyers", "fn": "distinct"}
            ]
        }
    }))
    .unwrap()
}

fn catalog() -> Catalog {
    let columns = [
        ("region", "varchar"),
        ("city", "text"),
        ("channel", "enum"),
        ("buyer", "bigint"),
        ("amount", "DECIMAL"),
        ("day", "datetime"),
        ("payload", "json"),
    ];
    Catalog {
        tables: vec![Table {
            name: "orders".into(),
            view: false,
            approx_rows: None,
            relations: vec![],
            columns: columns
                .into_iter()
                .map(|(name, data_type)| Column {
                    name: name.into(),
                    data_type: data_type.into(),
                    nullable: true,
                    primary_key: false,
                })
                .collect(),
        }],
    }
}

#[test]
fn the_guard_accepts_both_the_bound_and_unbound_scope() {
    let sql = generate(&orders(), &visual(), &catalog()).unwrap();
    for values in [vec![], vec!["North 'A'".to_owned()]] {
        let cities = Variable {
            name: "cities",
            kind: VarKind::Text,
            multiple: true,
            values: &values,
        };
        let rendered = template::render(&sql, &[cities]).unwrap();
        guard::check_for(&rendered.sql, "shop", SourceKind::MySql).unwrap();
        assert!(rendered.sql.contains("'central'"));
        assert!(!rendered.sql.contains("North"));
        assert_eq!(
            rendered.binds,
            values.into_iter().map(BindValue::Text).collect::<Vec<_>>()
        );
    }
}

#[test]
fn four_measures_share_one_scope_without_recomputing_the_mean_or_buyer_count() {
    let result = json!({
        "columns": ["__level","__all","area","town","channel","sales","requests","mean","buyers"],
        "rows": [
            [0,0,null,null,"store","150.00",5,"30.00",3],
            [0,0,null,null,"web","150.00",5,"37.50",3],
            [0,1,null,null,null,"300.00",10,"33.333333",4],
            [2,0,"central","east","web",null,1,null,0]
        ],
        "truncated": false
    });
    let check = |v: &Value| query::pivot::check(&visual(), &[serde_json::to_vec(v).unwrap()]);
    check(&result).unwrap();
    let mut corrupt = result;
    corrupt["rows"][2][7] = json!("33.3.3");
    assert!(check(&corrupt).is_err());
}

#[test]
fn every_dimension_and_aggregate_needs_its_own_eligible_source() {
    let check = |def: &BuilderDef| generate(def, &visual(), &catalog()).is_ok();
    let mut def = orders();
    assert!(check(&def));
    for name in ["buyer", "missing", "payload"] {
        def.breakdowns[0].column = column(name);
        assert!(!check(&def), "{name}");
    }
    let mut def = orders();
    def.measures[2].column = Some(column("channel"));
    assert!(!check(&def));
    let mut def = orders();
    def.measures[3].column = Some(column("missing"));
    assert!(!check(&def));
    let mut changed = catalog();
    changed.tables[0].view = true;
    assert!(generate(&orders(), &visual(), &changed).is_err());
    changed.tables[0].view = false;
    changed.tables[0].name = "Orders".into();
    assert!(generate(&orders(), &visual(), &changed).is_err());
}

#[test]
fn conditions_use_the_physical_type_even_for_fields_that_are_not_displayed() {
    let fits = |name: &str, mut condition: Value| {
        let mut def = orders();
        condition["column"] = json!(column(name));
        def.conditions
            .push(serde_json::from_value(condition).unwrap());
        generate(&def, &visual(), &catalog()).is_ok()
    };
    for (name, wrong, condition) in [
        ("region", "amount", json!({"op":"is","values":["a"]})),
        ("amount", "region", json!({"op":"gt","values":["2"]})),
        ("day", "city", json!({"op":"on","values":["2024-02-29"]})),
        (
            "day",
            "amount",
            json!({"op":"filter_month","filter":"month"}),
        ),
        ("day", "region", json!({"op":"filter_range","from":"start"})),
        ("city", "day", json!({"op":"filter","filter":"name"})),
        ("amount", "day", json!({"op":"between","values":["-1","5"]})),
        (
            "day",
            "amount",
            json!({"op":"between","values":["2025-01-01","2025-01-31"]}),
        ),
    ] {
        assert!(fits(name, condition.clone()), "{condition}");
        assert!(!fits(wrong, condition), "{wrong}");
    }
    assert!(!fits("missing", json!({"op":"null"})));
}

#[tokio::test]
async fn preview_refuses_handwritten_and_non_pivot_sources_before_execution() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (_, cookie) = signed_in(&state.pool, "a@example.org", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(&state.pool, "orders", true).await;
    let uri = format!("/api/v1/projects/{}/preview-sql", project.id);
    let body = json!({
        "filters": [fixtures::text_filter("cities")], "values": {},
        "pivot_visual": visual(), "builder": orders()
    });
    let mut both = body.clone();
    both["sql"] = json!("SELECT 1");
    let mut raw = both.clone();
    raw["builder"] = Value::Null;
    let mut no_levels = body.clone();
    no_levels["pivot_visual"]["pivot_levels"] = Value::Null;
    let mut wrong_kind = body.clone();
    wrong_kind["filters"] = json!([fixtures::date_filter("cities")]);
    let mut bad = body;
    bad["builder"]["computed"] = json!([{"name":"x","expr":"1","type":"number"}]);
    for invalid in [raw, both, no_levels, bad, wrong_kind] {
        for file in ["", "/export.csv", "/export.xlsx", "/export.json"] {
            let uri = format!("{uri}{file}");
            let sent = call(&state, Method::POST, &uri, &cookie, Some(invalid.clone()))
                .await
                .unwrap();
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{uri}");
            assert_eq!(sent.body, json!({"code":"invalid_input"}));
        }
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn save_and_preview_do_not_fall_back_when_the_catalog_cannot_be_read() {
    use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};

    let (_dir, state) = test_support::state().await.unwrap();
    let input = ProjectInput {
        name: "Shop".into(),
        slug: "shop".into(),
        kind: "mysql".into(),
        connection: ConnectionInput::Fields {
            host: "shop.invalid".into(),
            port: 3306,
            user: "reader".into(),
            password: None,
        },
        db_name: "shop".into(),
        max_connections: 1,
        max_rows: 5000,
        max_bytes: 1_000_000,
        query_timeout_ms: 1000,
        is_active: true,
    };
    let mut project = projects::create(&state.pool, &input).await.unwrap();
    let uri = format!("/api/v1/projects/{}/preview-sql", project.id);
    let folder = fixtures::folder(&state.pool, "Sales", 0).await;
    let role = roles::role(&state.pool, "Authors", &[(folder.id, true)], &[project.id]).await;
    let (_, cookie) = roles::holder(&state.pool, "author@example.org", role).await;
    let body = json!({
        "filters": [fixtures::text_filter("cities")], "values": {},
        "pivot_visual": visual(), "builder": orders()
    });
    for file in ["", "/export.csv", "/export.xlsx", "/export.json"] {
        let uri = format!("{uri}{file}");
        let sent = call(&state, Method::POST, &uri, &cookie, Some(body.clone()))
            .await
            .unwrap();
        assert_eq!(sent.body, json!({"code":"source_not_configured"}), "{uri}");
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
    let err = written(&state, &project, &orders(), &visual())
        .await
        .unwrap_err();
    assert_eq!(err.code(), "source_not_configured");
    project.kind = "postgres".into();
    let err = written(&state, &project, &orders(), &visual())
        .await
        .unwrap_err();
    assert_eq!(err.code(), "source_kind_unsupported");
}

#[tokio::test]
async fn revocation_while_waiting_for_the_catalog_blocks_the_read() {
    use std::sync::Arc;

    use axum::extract::FromRequestParts;
    use bi_engine::limits::QueryLimiter;

    let (_dir, mut state) = test_support::state().await.unwrap();
    state.limiter = Arc::new(QueryLimiter::new(1));
    let project = fixtures::project(&state.pool, "sales", true).await;
    let folder = fixtures::folder(&state.pool, "Sales", 0).await;
    let role = roles::role(&state.pool, "Authors", &[(folder.id, true)], &[project.id]).await;
    let (user, cookie) = roles::holder(&state.pool, "author@example.org", role).await;
    let uri = format!("/api/v1/projects/{}/preview-sql", project.id);
    let request = test_support::api_request(Method::POST, &uri, Some(&cookie), None);
    let access = BrowserAccess::from_request_parts(&mut request.into_parts().0, &state)
        .await
        .unwrap();
    let source = query::runnable_source(&state, &project).unwrap();
    let (def, config) = (orders(), visual());
    let filters = [fixtures::text_filter("cities")];
    let held = state.limiter.acquire().await.unwrap();
    let pending = preview_sql(&state, &access, &source, &def, &config, &filters);
    tokio::pin!(pending);
    tokio::select! {
        biased;
        _ = &mut pending => panic!("catalog did not wait for its slot"),
        _ = std::future::ready(()) => {}
    }
    fixtures::deactivate(&state.pool, user.id).await.unwrap();
    drop(held);
    assert!(matches!(
        pending.await,
        Err(AppError::Unauthenticated | AppError::Forbidden)
    ));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn pivot_cap_only_lowers_the_row_budget() {
    let (_dir, state) = test_support::state().await.unwrap();
    let project = fixtures::project(&state.pool, "sales", true).await;
    let mut source = query::runnable_source(&state, &project).unwrap();
    let original = source.limits;
    query::pivot::cap(&visual(), &mut source);
    assert_eq!(source.limits, original);
    source.limits.max_rows = 100_000;
    query::pivot::cap(&VisualConfig::default(), &mut source);
    assert_eq!(source.limits.max_rows, 100_000);
    query::pivot::cap(&visual(), &mut source);
    assert_eq!(source.limits.max_rows, 12_525);
    assert_eq!(source.limits.max_bytes, original.max_bytes);
}
