use bi_engine::template::{self, BindValue};
use bi_store::repos::catalog::ModelDefinition;
use serde_json::json;

use super::super::source;
use super::*;
use crate::test_support::{self, fixtures};

#[test]
fn a_partial_period_or_a_changed_pair_must_not_widen_the_scope() {
    let mut bindings = period();
    let mut filters = dates();
    let fields = fields();
    let resolve = |bindings: &MetricBindings, filters: &[DashboardFilter]| {
        scope::resolve(&fields, bindings, filters)
    };
    bindings.to = None;
    assert!(resolve(&bindings, &filters).is_err());
    assert!(resolve(&period(), &filters[..1]).is_err());
    filters[1].multiple = true;
    assert!(resolve(&period(), &filters).is_err());
    filters[1].multiple = false;
    filters[0].range_to = None;
    assert!(resolve(&period(), &filters).is_err());
    assert!(resolve(&period(), &dates()).is_ok());
}

fn period() -> MetricBindings {
    MetricBindings {
        date_field: Some("day".into()),
        from: Some("start".into()),
        to: Some("end".into()),
        ..MetricBindings::default()
    }
}

fn dates() -> [DashboardFilter; 2] {
    ["start", "end"].map(|name| DashboardFilter {
        name: name.into(),
        label: name.into(),
        kind: bi_store::json_fields::FilterKind::Date,
        multiple: false,
        allowed_values: vec![],
        default_values: vec![],
        values_query: None,
        range_to: (name == "start").then(|| "end".into()),
        depends_on: None,
    })
}

fn fields() -> [ModelField; 5] {
    [
        ("gross", "amount", Meaning::Money, "decimal"),
        ("returns", "refund", Meaning::Money, "bigint"),
        ("discounts", "rebate", Meaning::Money, "int"),
        ("branch", "city", Meaning::Dimension, "varchar"),
        ("day", "sale_day", Meaning::Date, "date"),
    ]
    .map(|(key, column, meaning, data_type)| ModelField {
        key: key.into(),
        column: column.into(),
        label: key.into(),
        description: String::new(),
        data_type: data_type.into(),
        unit: (meaning == Meaning::Money).then(|| "riyal".into()),
        meaning,
        stamp: key.into(),
    })
}

fn formula() -> MetricFormula {
    MetricFormula {
        unit: "riyal".into(),
        gross: "gross".into(),
        returns: "returns".into(),
        discounts: None,
    }
}

fn proposal() -> MetricFormula {
    MetricFormula {
        discounts: Some("discounts".into()),
        ..formula()
    }
}

fn rows() -> BuilderDef {
    serde_json::from_value(json!({
        "version": 1, "table": "sales", "joins": [], "conditions": [], "computed": [],
        "columns": [], "measures": [], "breakdowns": [], "sort": [], "limit": null
    }))
    .unwrap()
}

#[tokio::test]
async fn both_versions_read_one_filtered_source_even_when_operands_change() {
    use sqlx::{Connection, SqliteConnection};

    let mut db = SqliteConnection::connect("sqlite::memory:").await.unwrap();
    let mut proposal = proposal();
    let mut bindings = MetricBindings::default();
    for (branch, expected) in [
        (None, (19_000, 18_000)),
        (Some("Riyadh"), (11_200, 10_600)),
        (Some("Jeddah"), (7_800, 7_400)),
    ] {
        bindings.branch_field = branch.map(|_| "branch".into());
        bindings.branch_value = branch.map(str::to_owned);
        let sql = render(&proposal, &bindings, &[], &FilterValues::new());
        assert_eq!(sql.sql.matches("FROM `sales`").count(), 1);
        assert_eq!(sql.sql.matches("SUM(").count(), 3);
        let query = format!(
            "WITH sales(city, amount, refund, rebate) AS (
              VALUES ('Riyadh', 12000, 800, 600), ('Jeddah', 8000, 200, 400)
             ) {}",
            sql.sql
        );
        let mut statement = sqlx::query_as::<_, (i64, i64)>(sqlx::AssertSqlSafe(query));
        if let Some(city) = branch {
            assert_eq!(sql.binds, [BindValue::Text(city.into())]);
            statement = statement.bind(city);
        }
        assert_eq!(statement.fetch_one(&mut db).await.unwrap(), expected);
    }
    proposal.returns = "discounts".into();
    proposal.discounts = None;
    let changed = render(&proposal, &bindings, &[], &FilterValues::new());
    assert_eq!(changed.sql.matches("SUM(").count(), 3);
}

fn render(
    after: &MetricFormula,
    bindings: &MetricBindings,
    filters: &[DashboardFilter],
    values: &FilterValues,
) -> template::Rendered {
    let fields = fields();
    let scope = scope::resolve(&fields, bindings, filters).unwrap();
    let def = definition(&rows(), &fields, Some(&formula()), after, &scope).unwrap();
    let sql = bi_store::builder::generate_sql(&def).unwrap();
    let variables = scope.variables(filters, values).unwrap();
    let rendered = template::render(&sql, &variables).unwrap();
    bi_engine::guard::check(&rendered.sql, "demo").unwrap();
    rendered
}

#[test]
fn a_dashboard_value_cannot_overwrite_the_branch_or_change_the_query() {
    let branch = "A' OR 1=1 -- {{end}}";
    let bindings = MetricBindings {
        from: Some("metric_branch".into()),
        branch_field: Some("branch".into()),
        branch_value: Some(branch.into()),
        ..period()
    };
    let mut filters = dates();
    filters[0].name = "metric_branch".into();
    let values = FilterValues::from([
        ("metric_branch".into(), vec!["2026-12-01".into()]),
        ("end".into(), vec!["2026-12-31".into()]),
    ]);
    let rendered = render(&proposal(), &bindings, &filters, &values);
    assert!(!rendered.sql.contains(branch));
    assert!(rendered.sql.contains("`metric_source`.`sale_day` >= ?"));
    assert!(
        rendered
            .sql
            .contains("`metric_source`.`sale_day` < ? + INTERVAL 1 DAY")
    );
    assert!(rendered.sql.contains("`metric_source`.`city` IN (?)"));
    assert_eq!(
        rendered.binds,
        [
            BindValue::Date("2026-12-01".into()),
            BindValue::Date("2026-12-31".into()),
            BindValue::Text(branch.into())
        ]
    );
    let all_time = render(&proposal(), &bindings, &filters, &FilterValues::new());
    assert_eq!(all_time.binds, [BindValue::Text(branch.into())]);
}

#[test]
fn missing_or_repurposed_fields_fail_in_either_version() {
    let mut fields = fields();
    let scope = scope::resolve(&fields, &MetricBindings::default(), &[]).unwrap();
    let valid = |fields: &[ModelField], before: Option<&MetricFormula>, after: &MetricFormula| {
        definition(&rows(), fields, before, after, &scope).is_ok()
    };
    assert!(valid(&fields[..2], None, &formula()));
    assert!(!valid(&fields[..2], Some(&formula()), &proposal()));
    assert!(!valid(&fields[..2], Some(&proposal()), &formula()));
    fields[2].unit = Some("halala".into());
    assert!(!valid(&fields, None, &proposal()));
    fields[0].data_type = "double".into();
    assert!(!valid(&fields, None, &formula()));
    fields[0].data_type = "int".into();
    fields[1].meaning = Meaning::Quantity;
    assert!(!valid(&fields, None, &formula()));
}

#[test]
fn a_branch_requires_a_dimension_and_a_single_exact_value() {
    let mut fields = fields();
    let mut bindings = MetricBindings {
        branch_field: Some("branch".into()),
        ..MetricBindings::default()
    };
    assert!(scope::resolve(&fields, &bindings, &[]).is_err());
    for value in ["", "   ", "x\ny"] {
        bindings.branch_value = Some(value.into());
        assert!(scope::resolve(&fields, &bindings, &[]).is_err());
    }
    fields[3].data_type = "bigint".into();
    bindings.branch_value = Some("9007199254740993".into());
    let scope = scope::resolve(&fields, &bindings, &[]).unwrap();
    let values = FilterValues::new();
    let vars = scope.variables(&[], &values).unwrap();
    let rendered = template::render("{{metric_branch}}", &vars).unwrap();
    assert_eq!(rendered.binds, [BindValue::Int(9_007_199_254_740_993)]);
    bindings.branch_value = Some("1.5".into());
    assert!(scope::resolve(&fields, &bindings, &[]).is_err());
    bindings.branch_field = Some("gross".into());
    assert!(scope::resolve(&fields, &bindings, &[]).is_err());
}

async fn approved(state: &AppState) -> (Model, Source) {
    let project = fixtures::project(&state.pool, "sales", true).await;
    let fields = fields().to_vec();
    let columns = fields
        .iter()
        .map(|f| source::Output {
            name: f.column.clone(),
            data_type: f.data_type.clone(),
            stamp: f.stamp.clone(),
        })
        .collect();
    let model = Model {
        id: 1,
        project_id: project.id,
        question_id: 2,
        revision: 1,
        active: true,
        definition: ModelDefinition {
            name: "Sales".into(),
            description: String::new(),
            grain: "Daily".into(),
            row_stamp: "rows".into(),
            fields,
        },
    };
    let source = Source {
        project,
        def: rows(),
        row_stamp: "rows".into(),
        columns,
    };
    (model, source)
}

#[tokio::test]
async fn binding_never_falls_back_to_names_after_a_source_change() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (mut model, mut source) = approved(&state).await;
    let bind_card =
        |source: &Source, model: &Model| bind(source, model, &formula(), &period(), &dates());
    let bound = bind_card(&source, &model).unwrap();
    assert!(!bound.sql.contains("before_net_sales"));
    source.columns[2].stamp = "changed".into();
    assert!(bind_card(&source, &model).is_ok());
    assert!(bind(&source, &model, &proposal(), &period(), &dates()).is_err());
    source.columns[4].stamp = "changed".into();
    assert!(bind_card(&source, &model).is_err());
    source.columns[4].stamp = "day".into();
    model.active = false;
    assert!(bind_card(&source, &model).is_err());
    model.active = true;
    source.row_stamp = "other".into();
    assert!(bind_card(&source, &model).is_err());
}

#[tokio::test]
async fn a_viewer_or_revoked_admin_cannot_execute_a_review() {
    use axum::extract::FromRequestParts;
    use axum::http::Method;
    use bi_store::models::Role;
    use bi_store::repos::sessions;

    let (_dir, state) = test_support::state().await.unwrap();
    let (model, source) = approved(&state).await;
    let current = formula();
    for (role, email) in [
        (Role::Viewer, "viewer@example.test"),
        (Role::Admin, "admin@example.test"),
    ] {
        let (_, cookie) = test_support::signed_in(&state.pool, email, role, 3600)
            .await
            .unwrap();
        let req = test_support::api_request(Method::POST, "/", Some(&cookie), None);
        let browser = BrowserAccess::from_request_parts(&mut req.into_parts().0, &state)
            .await
            .unwrap();
        if role == Role::Admin {
            sessions::delete(&state.pool, &browser.review_owner().unwrap())
                .await
                .unwrap();
        }
        let input = Preview {
            source: &source,
            model: &model,
            before: Some(&current),
            after: &proposal(),
            bindings: &MetricBindings::default(),
            filters: &[],
            values: &FilterValues::new(),
        };
        let result = preview(&state, &browser, input).await;
        if role == Role::Admin {
            assert!(matches!(result, Err(AppError::Unauthenticated)));
        } else {
            assert!(matches!(result, Err(AppError::Forbidden)));
        }
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }
}

#[tokio::test]
async fn the_two_metric_stages_must_fit_within_the_builder_depth_limit() {
    let (_dir, state) = test_support::state().await.unwrap();
    let (model, mut source) = approved(&state).await;
    let bindings = MetricBindings::default();
    for depth in 1..=4 {
        let result = bind(&source, &model, &formula(), &bindings, &[]);
        assert_eq!(result.is_ok(), depth <= 3);
        source.def = BuilderDef {
            table: format!("step_{depth}"),
            source: Some(Box::new(source.def)),
            ..rows()
        };
    }
}
