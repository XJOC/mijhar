use bi_engine::source::resolve_env_url;
use bi_store::builder::generate_sql;
use bi_store::models::{ChartType, Dashboard};
use bi_store::repos::catalog::Model;
use bi_store::repos::dashboards::{self, DashboardInput};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::roles::{self, RoleDatabase, RoleFolder, RoleGrants, RoleInput};
use serde_json::{Value, json};
use sqlx::mysql::MySqlConnectOptions;
use sqlx::{Connection, Executor, MySqlConnection, SqlitePool};

use super::{DECEMBER, Session};
use crate::state::AppState;
use crate::test_support::{self, fixtures};

fn local_options(key: &str, account: &str, schema: &str) -> MySqlConnectOptions {
    let url = resolve_env_url(key).expect("missing test-db fixture");
    assert!(
        url.starts_with(&format!("mysql://{account}:"))
            && url.ends_with(&format!("/{schema}"))
            && !url.contains('?'),
        "unexpected test-db fixture"
    );
    let options = url
        .parse::<MySqlConnectOptions>()
        .unwrap_or_else(|_| panic!("invalid test-db fixture"));
    assert!(options.get_host() == "127.0.0.1", "expected local test-db");
    options
}

async fn seed() {
    let writer = local_options("MIJHAR_TEST_DDL_URL", "projection_ddl", "projection_race");
    let reader = local_options("MIJHAR_TEST_URL", "reader", "mijhar_test");
    assert_eq!(writer.get_port(), reader.get_port());
    let mut db = MySqlConnection::connect_with(&writer)
        .await
        .unwrap_or_else(|_| panic!("test-db fixture connection failed"));
    let (schema, account): (String, String) =
        sqlx::query_as("SELECT DATABASE(), SUBSTRING_INDEX(CURRENT_USER(), '@', 1)")
            .fetch_one(&mut db)
            .await
            .unwrap();
    assert!(schema == "projection_race" && account == "projection_ddl");

    // A literal view needs no shared seed rows and stays out of the base-table
    // catalog being reviewed by field-access tests on the same disposable schema.
    db.execute(
        "CREATE SQL SECURITY INVOKER VIEW metric_live_daily_sales AS
         SELECT DATE '2026-12-05' AS sale_day, 'الرياض' AS branch,
                12000 AS gross, 800 AS refund, 600 AS discount
         UNION ALL SELECT DATE '2026-12-05', 'جدة', 8000, 200, 400
         UNION ALL SELECT DATE '2026-10-31', 'الرياض', 75, 20, 5
         UNION ALL SELECT DATE '2027-01-01', 'الرياض', 350, 10, NULL
         UNION ALL SELECT DATE '2027-01-02', 'الرياض', 100, 100, 0",
    )
    .await
    .unwrap();
}

pub(super) async fn model_draft(pool: &SqlitePool) -> Value {
    seed().await;
    let project = fixtures::live_project(pool, 100).await;
    sqlx::query("UPDATE projects SET db_name = 'projection_race' WHERE id = ?")
        .bind(project.id)
        .execute(pool)
        .await
        .unwrap();
    let folder = fixtures::folder(pool, "Sources", 0).await;
    let builder = serde_json::from_value(json!({
        "version":1, "table":"metric_live_daily_sales", "joins":[], "computed":[],
        "conditions":[], "measures":[], "breakdowns":[], "columns":[], "sort":[], "limit":null
    }))
    .unwrap();
    let input = QuestionInput {
        folder_id: folder.id,
        project_id: project.id,
        title: "Daily sales".into(),
        chart_type: ChartType::Table,
        sql_query: generate_sql(&builder).unwrap(),
        builder: Some(builder),
        rows_sql: None,
        visual_config: Default::default(),
        filters: vec![],
    };
    let question = questions::create(pool, &input).await.unwrap();
    let money = |column: &str| {
        json!({
            "column":column, "label":column, "description":"Before tax",
            "meaning":"money", "unit":"riyal"
        })
    };
    json!({
        "question_id":question.id, "project_id":project.id, "folder_id":folder.id, "revision":0,
        "name":"Daily sales", "description":"Sales in SAR", "grain":"One branch per day",
        "fields":[
            {"column":"sale_day","label":"Day","description":"Posting date","meaning":"date"},
            {"column":"branch","label":"Branch","description":"Location","meaning":"dimension"},
            money("gross"), money("refund"), money("discount")
        ]
    })
}

pub(super) async fn board(pool: &SqlitePool, title: &str, order: i64) -> Dashboard {
    let folder = fixtures::folder(pool, title, order).await;
    let mut start = fixtures::date_filter("start");
    let mut end = fixtures::date_filter("end");
    start.range_to = Some(end.name.clone());
    start.default_values.push(DECEMBER.0.into());
    end.default_values.push(DECEMBER.1.into());
    let input = DashboardInput {
        title: title.into(),
        description: String::new(),
        filters: vec![start, end],
    };
    dashboards::create(pool, folder.id, &input).await.unwrap()
}

pub(super) async fn author<'a>(
    state: &'a AppState,
    model: &Model,
    sales: &Dashboard,
    branches: &Dashboard,
) -> Session<'a> {
    let pool = &state.pool;
    let source = questions::get(pool, model.question_id).await.unwrap();
    let folders = [source.folder_id, sales.folder_id, branches.folder_id];
    let input = RoleInput {
        name: "Metric authors".into(),
        grants: RoleGrants {
            folders: folders
                .into_iter()
                .map(|folder_id| RoleFolder {
                    folder_id,
                    can_build: true,
                })
                .collect(),
            databases: vec![RoleDatabase {
                project_id: model.project_id,
                builder_only: true,
            }],
        },
    };
    let role = roles::create(pool, &input).await.unwrap();
    let (_, cookie) = test_support::roles::holder(pool, "author@example.test", role.id).await;
    Session { state, cookie }
}
