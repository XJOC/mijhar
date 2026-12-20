use bi_engine::explorer::{Catalog, Column, Table};
use bi_engine::template::{self, BindValue};
use bi_store::builder::{BuilderDef, Condition, MeasureFn, generate_sql};
use bi_store::json_fields::{DashboardFilter, VisualConfig};
use bi_store::models::ChartType;
use bi_store::repos::widgets::WidgetInput;
use serde_json::json;

use super::source::Daily;
use super::{calendar, sql};
use crate::query::filters::{self, FilterValues};

#[test]
fn neither_attached_sql_nor_an_extra_date_constraint_can_define_the_window() {
    let (mut def, visual, filters) = example();
    let mut wrong = card(&def, &visual);
    wrong.sql_query = "SELECT 1".into();
    assert!(Daily::check(&wrong, &filters).is_err());
    let range = def.conditions[0].clone();
    def.conditions.push(range);
    assert!(Daily::check(&card(&def, &visual), &filters).is_err());
    def.conditions[1] = serde_json::from_value(json!({
        "column": {"table":"orders","name":"placed"}, "op":"after", "values":["2024-01-31"]
    }))
    .unwrap();
    assert!(Daily::check(&card(&def, &visual), &filters).is_err());
}

fn example() -> (BuilderDef, VisualConfig, Vec<DashboardFilter>) {
    let def = serde_json::from_value(json!({
        "version":1, "table":"orders", "joins":[], "computed":[], "columns":[],
        "sort":[], "limit":null,
        "conditions":[{"column":{"table":"orders","name":"placed"},
                       "op":"filter_range","from":"first","to":"last"}],
        "breakdowns":[{"column":{"table":"orders","name":"placed"},"bucket":"day","as":"day"}],
        "measures":[{"column":{"table":"orders","name":"cost"},"fn":"sum","as":"total"}]
    }))
    .unwrap();
    let visual = serde_json::from_value(json!({
        "x":"day", "y":["total"], "kpi_mode":"series", "click":"off",
        "period":{"from":"first","to":"last","time_zone":"UTC","comparison":"previous",
                  "coverage_start":"2023-01-01","coverage_end":"2024-12-31"}
    }))
    .unwrap();
    let filters = serde_json::from_value(json!([
        {"name":"first","label":"From","kind":"date","multiple":false,
         "allowed_values":[],"range_to":"last"},
        {"name":"last","label":"To","kind":"date","multiple":false,"allowed_values":[]},
        {"name":"city","label":"City","kind":"text","multiple":true,"allowed_values":[]}
    ]))
    .unwrap();
    (def, visual, filters)
}

fn card(def: &BuilderDef, visual: &VisualConfig) -> WidgetInput {
    WidgetInput {
        question_id: None,
        tab_id: None,
        title: "Costs".into(),
        chart_type: ChartType::Kpi,
        sql_query: generate_sql(def).unwrap(),
        body: None,
        visual_config: visual.clone(),
        rows_sql: None,
        position: 0,
        width: 6,
        height: 2,
        project_id: Some(1),
        builder: Some(def.clone()),
    }
}

fn catalog(day: &str, amount: &str) -> Catalog {
    let columns = [("placed", day), ("cost", amount), ("city", "varchar")]
        .into_iter()
        .map(|(name, kind)| Column {
            name: name.into(),
            data_type: kind.into(),
            nullable: true,
            primary_key: false,
        })
        .collect();
    Catalog {
        tables: vec![Table {
            name: "orders".into(),
            view: false,
            approx_rows: None,
            columns,
            relations: vec![],
        }],
    }
}

#[test]
fn only_a_direct_day_and_one_numeric_sum_are_eligible() {
    let (mut def, visual, mut filters) = example();
    let input = card(&def, &visual);
    let daily = Daily::check(&input, &filters).unwrap();
    daily.schema(&catalog("DATE", "decimal")).unwrap();
    for kind in ["datetime", "timestamp", "varchar"] {
        assert!(daily.schema(&catalog(kind, "int")).is_err());
    }
    assert!(daily.schema(&catalog("date", "varchar")).is_err());
    for func in [MeasureFn::Avg, MeasureFn::Distinct, MeasureFn::Max] {
        def.measures[0].func = func;
        assert!(Daily::check(&card(&def, &visual), &filters).is_err());
    }
    def.measures[0].func = MeasureFn::Sum;
    def.running = true;
    assert!(Daily::check(&card(&def, &visual), &filters).is_err());
    def.running = false;
    def.limit = Some(1);
    assert!(Daily::check(&card(&def, &visual), &filters).is_err());
    filters[0].range_to = None;
    assert!(Daily::check(&input, &filters).is_err());
}

#[test]
fn required_disjoint_bounds_survive_optional_filters_and_a_name_collision() {
    let (mut def, visual, mut filters) = example();
    let conditions: Vec<Condition> = serde_json::from_value(json!([
        {"column":{"table":"orders","name":"city"},"op":"filter","filter":"city"},
        {"column":{"table":"orders","name":"cost"},"op":"gt","values":["10"]},
        {"column":{"table":"orders","name":"cost"},"op":"lt","values":["-10"]}
    ]))
    .unwrap();
    def.conditions.extend(conditions);
    def.any_of = Some(2);
    let mut collision = filters[2].clone();
    collision.name = "__period_0".into();
    filters.push(collision);
    let segments = [
        calendar::Segment {
            start: "2023-02-01".into(),
            end_exclusive: "2023-03-01".into(),
        },
        calendar::Segment {
            start: "2024-02-01".into(),
            end_exclusive: "2024-02-29".into(),
        },
    ];
    let input = card(&def, &visual);
    let daily = Daily::check(&input, &filters).unwrap();
    daily.schema(&catalog("date", "int")).unwrap();
    let mut values = FilterValues::from([("__period_0".into(), vec!["other".into()])]);
    for include_city in [false, true] {
        if include_city {
            values.insert("city".into(), vec!["north".into(), "south".into()]);
        }
        let mut vars = filters::variables(&filters, &values).unwrap();
        let statement = sql::compile(&daily, &segments, &vars).unwrap();
        vars.extend(statement.bindings());
        let query = template::render(&statement.sql, &vars).unwrap();
        bi_engine::guard::check(&query.sql, "sample").unwrap();
        let mut expected = vec![];
        if include_city {
            expected.extend([
                BindValue::Text("north".into()),
                BindValue::Text("south".into()),
            ]);
        }
        for segment in &segments {
            expected.push(BindValue::Date(segment.start.clone()));
            expected.push(BindValue::Date(segment.end_exclusive.clone()));
        }
        assert_eq!(query.binds, expected);
        assert_eq!(query.sql.matches(" OR ").count(), 2);
        assert!(!query.sql.contains("INTERVAL"));
        assert!(!query.sql.contains("2024-"));
        assert!(query.sql.contains("COUNT(*)"));
        assert!(query.sql.contains("SUM("));
        assert_eq!(query.sql.matches("GROUP BY").count(), 1);
    }
    assert!(sql::compile(&daily, &[], &[]).is_err());
}

fn february(visual: &VisualConfig) -> calendar::Plan {
    let values = FilterValues::from([
        ("first".into(), vec!["2024-02-01".into()]),
        ("last".into(), vec!["2024-02-29".into()]),
    ]);
    let at = sqlx::types::chrono::NaiveDateTime::parse_from_str(
        "2024-02-29 21:30:00",
        "%Y-%m-%d %H:%M:%S",
    )
    .unwrap();
    calendar::plan(visual.period.as_ref().unwrap(), &values, at).unwrap()
}

#[test]
fn a_partial_duplicate_or_out_of_window_result_is_never_delivered() {
    use bi_engine::limits::Output;

    let (_, visual, _) = example();
    let plan = february(&visual);
    for (day, truncated, valid) in [
        ("2024-02-28", false, true),
        ("2024-02-28", true, false),
        ("2024-01-04", false, false),
        ("2024-02-29", false, false),
        ("2024-02-00", false, false),
    ] {
        let output = Output {
            chunks: vec![
                br#"{"columns":["day","total"],"rows":[["2024-01-04",null],"#.to_vec(),
                format!(r#"["{day}","0.00"]],"truncated":{truncated}}}"#).into_bytes(),
            ],
            rows: 2,
            truncated,
        };
        assert_eq!(
            super::run::check_output(&output, ["day", "total"], &plan.segments).is_ok(),
            valid
        );
    }
}

#[tokio::test]
async fn empty_output_includes_the_period_even_at_the_exact_byte_limit() {
    use bi_engine::json::JsonWriter;
    use bi_engine::limits::Limits;

    let (_, visual, _) = example();
    let plan = february(&visual);
    let limits = Limits {
        max_rows: 1,
        max_bytes: 1024,
    };
    let output = JsonWriter::new(limits, ["day", "total"]).unwrap().finish();
    let extra = super::run::metadata(&plan).unwrap();
    let size = output.chunks.iter().map(Vec::len).sum::<usize>() + extra.len() - 1;
    let limited = super::run::limits(
        Limits {
            max_bytes: size,
            ..limits
        },
        &extra,
    )
    .unwrap();
    assert!(JsonWriter::new(limited, ["day", "total"]).is_ok());
    let response = super::run::answer(output, extra).unwrap();
    let bytes = axum::body::to_bytes(response.into_body(), size)
        .await
        .unwrap();
    let result: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(result["columns"], json!(["day", "total"]));
    assert_eq!(result["rows"], json!([]));
    assert_eq!(result["truncated"], false);
    assert_eq!(
        result["period"],
        serde_json::to_value(&plan.options).unwrap()
    );
    assert_eq!(bytes.len(), size);
}

#[test]
fn non_time_predicates_must_still_match_the_dashboard_and_the_catalog() {
    let (mut def, visual, filters) = example();
    def.conditions.clear();
    let plain = card(&def, &visual);
    let daily = Daily::check(&plain, &filters).unwrap();
    daily.schema(&catalog("date", "int")).unwrap();
    let condition = json!({
        "column":{"table":"orders","name":"city"}, "op":"filter","filter":"city"
    });
    def.conditions
        .push(serde_json::from_value(condition).unwrap());
    let input = card(&def, &visual);
    assert!(Daily::check(&input, &filters[..2]).is_err());
    let mut changed = catalog("date", "decimal");
    changed.tables[0].columns[2].data_type = "date".into();
    let daily = Daily::check(&input, &filters).unwrap();
    assert!(daily.schema(&changed).is_err());
    def.conditions[0].filter = Some("first".into());
    assert!(Daily::check(&card(&def, &visual), &filters).is_err());
}

#[tokio::test]
async fn a_folder_author_can_read_a_period_but_cannot_add_or_remove_it_without_the_source() {
    use axum::http::{Method, StatusCode};
    use bi_store::json_fields::PeriodComparison;
    use bi_store::repos::widgets;

    use crate::error::AppError;
    use crate::routes::build::BuildUser;
    use crate::test_support::{self, fixtures, roles};

    let (_dir, state) = test_support::state().await.unwrap();
    let pool = &state.pool;
    let project = fixtures::project(pool, "period", true).await;
    let folder = fixtures::folder(pool, "Costs", 0).await;
    let (def, mut visual, filters) = example();
    visual.period.as_mut().unwrap().comparison = PeriodComparison::Year;
    let board = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    let mut input = card(&def, &visual);
    input.project_id = Some(project.id);
    let saved = widgets::create(pool, board.id, &input).await.unwrap();
    let role = roles::role(pool, "Editors", &[(folder.id, true)], &[]).await;
    let (user, cookie) = roles::holder(pool, "editor@example.test", role).await;
    let author = {
        let mut conn = pool.acquire().await.unwrap();
        BuildUser::load(&mut conn, user).await.unwrap()
    };
    assert!(matches!(
        super::validate(&state, &author, board.id, None, &input).await,
        Err(AppError::Forbidden)
    ));
    input.visual_config.period = None;
    assert!(matches!(
        super::validate(&state, &author, board.id, Some(&saved), &input).await,
        Err(AppError::Forbidden)
    ));

    // A lone leap day has no annual match. Even an unconfigured database
    // must return the period contract without reaching the query engine.
    let uri = format!("/api/v1/widgets/{}/run", saved.id);
    let leap = json!({"filters":{"first":["2024-02-29"],"last":["2024-02-29"]}});
    let sent = test_support::call(&state, Method::POST, &uri, &cookie, Some(leap))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["period"]["comparison"], "year");
    assert_eq!(sent.body["period"]["start"], "2024-02-29");
    assert_eq!(sent.body["rows"], json!([]));
    assert!(fixtures::query_logs(pool).await.is_empty());
}
