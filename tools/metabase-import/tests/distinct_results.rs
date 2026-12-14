//! Compare the values of a shared MBQL question after import, including
//! dashboard filter bindings. This query uses SQL common to MySQL and SQLite.

mod common;

use std::{fs, path::Path, process::Command};

use bi_engine::template::{self, BindValue, VarKind, Variable};
use bi_store::json_fields::{DashboardFilter, FilterKind};
use bi_store::models::ChartType;
use bi_store::repos::{dashboards, widgets};
use common::questions::{Mijhar, shows};
use common::{TestResult, stdout};
use serde_json::json;
use sqlx::{Connection, SqliteConnection};

const TITLE: &str = "Customers by status";

fn export(dir: &Path) -> TestResult<()> {
    let columns = [
        (8, "customer_id", "type/Integer"),
        (3, "status", "type/Text"),
        (14, "channel", "type/Text"),
    ];
    let fields = columns.map(|(id, name, ty)| {
        json!({
            "id":id, "name":name, "base_type":ty, "table_id":10,
            "table":{"name":"orders", "schema":null}
        })
    });
    let tables = json!([{"id":10, "name":"orders", "db_id":2, "schema":null}]);
    let cards = json!([{
        "id":73, "name":TITLE, "display":"bar", "database_id":2,
        "dataset_query":{"lib/type":"mbql/query", "database":2, "stages":[{
            "lib/type":"mbql.stage/mbql", "source-table":10,
            "aggregation":[["distinct",{"lib/uuid":"d"},["field",{"base-type":"type/Integer"},8]]],
            "breakout":[["field",{"base-type":"type/Text"},3]]
        }]}
    }]);
    fs::write(dir.join("fields.json"), serde_json::to_vec(&fields)?)?;
    fs::write(dir.join("tables.json"), tables.to_string())?;
    fs::write(dir.join("cards.json"), cards.to_string())?;

    let boards = dir.join("dashboards");
    fs::create_dir(&boards)?;
    let mut board = json!({
        "id":81, "name":"Overview", "parameters":[],
        "dashcards":[{"card_id":73, "size_x":12, "size_y":6}]
    });
    fs::write(boards.join("81.json"), board.to_string())?;
    board["id"] = json!(82);
    board["name"] = json!("By channel");
    board["parameters"] = json!([{
        "id":"p", "name":"Channel", "slug":"channel", "type":"string/=", "isMultiSelect":true,
        "default":["web"]
    }]);
    board["dashcards"][0]["parameter_mappings"] = json!([{
        "parameter_id":"p",
        "target":["dimension",["field",14,{"base-type":"type/Text"}],{"stage-number":0}]
    }]);
    fs::write(boards.join("82.json"), board.to_string())?;
    Ok(())
}

// A second import must leave existing boards alone even if the source changed.
fn change_source(dir: &Path) -> TestResult<()> {
    let file = dir.join("dashboards/82.json");
    let mut source: serde_json::Value = serde_json::from_slice(&fs::read(&file)?)?;
    source["parameters"][0]["default"] = json!(["store"]);
    fs::write(file, source.to_string())?;
    Ok(())
}

async fn orders() -> TestResult<SqliteConnection> {
    let mut data = SqliteConnection::connect("sqlite::memory:").await?;
    sqlx::raw_sql(
        "CREATE TABLE orders(status TEXT, customer_id INTEGER, channel TEXT);
        INSERT INTO orders VALUES
            ('A',1,'web'), ('A',1,'web'), ('A',1,'store'), ('A',2,'store'),
            ('B',1,'web'), ('B',3,'store'), ('B',NULL,'web'), ('C',NULL,'web');",
    )
    .execute(&mut data)
    .await?;
    Ok(data)
}

async fn check_counts(
    data: &mut SqliteConnection,
    sql: &str,
    filters: &[DashboardFilter],
    channels: &[String],
    expected: &[(&str, i64)],
) -> TestResult<()> {
    assert_eq!(filters.len(), 1);
    let filter = &filters[0];
    assert_eq!(filter.name, "channel");
    assert_eq!(filter.kind, FilterKind::Text);
    let channel = Variable {
        name: &filter.name,
        kind: VarKind::Text,
        multiple: filter.multiple,
        values: channels,
    };
    let rendered = template::render(sql, &[channel])?;
    // The importer generated this statement from the fixed fixture above.
    let mut query = sqlx::query_as::<_, (String, i64)>(sqlx::AssertSqlSafe(rendered.sql));
    for value in rendered.binds {
        let BindValue::Text(channel) = value else {
            return Err("expected a channel name".into());
        };
        query = query.bind(channel);
    }
    // The in-memory fixture has exactly three possible groups.
    let rows = query.fetch_all(data).await?;
    let actual: Vec<_> = rows.iter().map(|(name, n)| (name.as_str(), *n)).collect();
    assert_eq!(actual, expected);
    Ok(())
}

fn import_board(app: &Mijhar, dir: &Path) -> TestResult<String> {
    stdout(
        Command::new(env!("CARGO_BIN_EXE_metabase-import"))
            .arg("--export")
            .arg(dir)
            .arg("--db")
            .arg(&app.db)
            .args(["--map", "2=shop", "--apply"])
            .output(),
    )
}

#[tokio::test]
async fn a_shared_distinct_count_keeps_its_groups_and_optional_filter() -> TestResult<()> {
    let app = Mijhar::new().await?;
    let dir = tempfile::tempdir()?;
    export(dir.path())?;
    let import = || import_board(&app, dir.path());
    let report = import()?;
    assert!(report.contains("«Channel» تُنقل قيمته الافتراضية"));
    let overview = &app.cards("Overview").await?[TITLE];
    let filtered = &app.cards("By channel").await?[TITLE];
    assert!(shows(overview).is_some());
    assert_eq!(shows(overview), shows(filtered));
    assert!(app.filters("Overview").await?.is_empty());
    let board = dashboards::get(&app.pool, filtered.dashboard_id).await?;
    assert_eq!(board.filters[0].default_values, ["web"]);
    assert_eq!(filtered.chart_type, ChartType::Bar);
    assert_eq!(filtered.visual_config.x.as_deref(), Some("status"));
    assert_eq!(filtered.visual_config.y, ["count"]);

    let mut data = orders().await?;
    let all = [("A", 2), ("B", 2), ("C", 0)];
    // Widget runs declare filters absent from the dashboard as unset.
    let own = widgets::get(&app.pool, overview.id).await?.question_filters;
    assert!(own[0].default_values.is_empty());
    check_counts(&mut data, &overview.sql_query, &own, &[], &all).await?;
    check_counts(
        &mut data,
        &filtered.sql_query,
        &board.filters,
        &board.filters[0].default_values,
        &[("A", 1), ("B", 1), ("C", 0)],
    )
    .await?;
    for (channels, expected) in [
        (vec![], all),
        (vec!["web".to_owned()], [("A", 1), ("B", 1), ("C", 0)]),
        (vec!["web".to_owned(), "store".to_owned()], all),
    ] {
        check_counts(
            &mut data,
            &filtered.sql_query,
            &board.filters,
            &channels,
            &expected,
        )
        .await?;
    }

    change_source(dir.path())?;
    import()?;
    let again = dashboards::get(&app.pool, filtered.dashboard_id).await?;
    assert_eq!(again.filters, board.filters);
    let saved = app.saved().await?;
    assert_eq!(saved.len(), 1);
    assert_eq!(Some(saved[0].1.id), shows(overview));
    assert_eq!(
        shows(&app.cards("By channel").await?[TITLE]),
        shows(overview)
    );
    Ok(())
}
