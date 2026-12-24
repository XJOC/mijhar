use axum::http::{Method, StatusCode};
use bi_engine::explorer::{Catalog, Column, Table};
use bi_engine::template::{self, BindValue};
use bi_store::builder::{BuilderDef, Condition, MeasureFn, generate_sql};
use bi_store::json_fields::{DashboardFilter, PeriodComparison, VisualConfig};
use bi_store::models::{ChartType, Role};
use bi_store::repos::widgets::{self, WidgetInput};
use serde_json::json;

use super::source::Daily;
use super::{calendar, sql};
use crate::query::filters::{self, FilterValues};
use crate::test_support::{self, call, fixtures, locks, roles, signed_in};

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

pub(super) fn example() -> (BuilderDef, VisualConfig, Vec<DashboardFilter>) {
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
    let mut first = fixtures::date_filter("first");
    first.range_to = Some("last".into());
    let filters = vec![
        first,
        fixtures::date_filter("last"),
        fixtures::text_filter("city"),
    ];
    (def, visual, filters)
}

pub(super) fn card(def: &BuilderDef, visual: &VisualConfig) -> WidgetInput {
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
    use crate::error::AppError;
    use crate::routes::build::BuildUser;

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
    let sent = call(&state, Method::POST, &uri, &cookie, Some(leap))
        .await
        .unwrap();
    assert_eq!(sent.status, StatusCode::OK);
    assert_eq!(sent.body["period"]["comparison"], "year");
    assert_eq!(sent.body["period"]["start"], "2024-02-29");
    assert_eq!(sent.body["rows"], json!([]));
    assert!(fixtures::query_logs(pool).await.is_empty());
}

fn unused_mail() -> crate::mail::config::MailConfig {
    use crate::mail::config::{MailConfig, Security};

    MailConfig {
        host: "unused.invalid".into(),
        port: 0,
        security: Security::Plain,
        login: None,
        from: "reports@example.test".parse().unwrap(),
    }
}

#[tokio::test]
async fn a_sibling_alert_remains_editable_after_period_creation_and_conversion_are_denied() {
    use bi_store::repos::alerts;

    let (_dir, state) = test_support::cards::state_with_mail(unused_mail())
        .await
        .unwrap();
    let pool = &state.pool;
    let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
        .await
        .unwrap();
    let project = fixtures::project(pool, "period", true).await;
    let folder = fixtures::folder(pool, "Costs", 0).await;
    let (def, visual, filters) = example();
    let board = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
    let watched = fixtures::widget(pool, board.id, project.id, "Watched", 0).await;
    let other = fixtures::widget(pool, board.id, project.id, "Other", 1).await;
    locks::alert_on(pool, watched.id, admin.id).await;
    let cards = || widgets::list_with_builder(pool, board.id);
    let before = cards().await.unwrap();
    let mut watched_alerts = alerts::list(pool, Some(watched.id)).await.unwrap();
    let mut saved = watched_alerts.pop().unwrap();
    let uri = format!("/api/v1/admin/alerts/{}", saved.id);
    let root = "/api/v1/admin/widgets";
    let edit = format!("{root}/{}", other.id);
    let edit = edit.as_str();
    let body = json!({
        "project_id":project.id, "title":"Costs", "chart_type":"kpi",
        "position":1, "width":6, "height":2, "sql_query":"",
        "builder":def, "visual_config":visual
    });
    let mut new = body.clone();
    new["dashboard_id"] = json!(board.id);
    for paused in [true, false] {
        assert_eq!(saved.paused_at.is_some(), paused);
        for (method, path, input) in [(Method::POST, root, &new), (Method::PUT, edit, &body)] {
            let denied = call(&state, method, path, &cookie, Some(input.clone()))
                .await
                .unwrap();
            assert_eq!(denied.status, StatusCode::CONFLICT, "{denied:?}");
            assert_eq!(denied.body, json!({"code":"board_shared"}));
        }
        assert_eq!(cards().await.unwrap(), before);
        assert_eq!(alerts::get(pool, saved.id).await.unwrap(), saved);

        // Changing the existing alert rechecks the whole dashboard under the writer lock.
        let update = json!({
            "widget_id":watched.id, "name":"Watched", "value":{}, "op":"rows",
            "filters":{}, "frequency":"hourly", "repeat":"once",
            "recipients":[admin.id], "paused":!paused
        });
        let sent = call(&state, Method::PUT, &uri, &cookie, Some(update))
            .await
            .unwrap();
        assert_eq!(sent.status, StatusCode::OK, "{sent:?}");
        saved = alerts::get(pool, saved.id).await.unwrap();
        assert_eq!(saved.paused_at.is_some(), !paused);
    }
}
