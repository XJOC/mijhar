//! The destination of a manual map decides which translation is safe.
mod common;

use std::fs;
use std::path::Path;
use std::process::Command;

use bi_store::repos::projects::{self, ConnectionInput, ProjectInput};
use common::{TestResult, create_project, stdout};
use serde_json::{Value, json};
use sqlx::SqlitePool;

const NATIVE: &str = "SELECT COUNT(*) AS n FROM orders";
const QUOTED: &str = "SELECT DATE_FORMAT(`created_at`, '%Y-%m') FROM `orders`";

fn monthly(id: i64, database: i64) -> Value {
    json!({
        "id": id, "name": format!("Monthly {id}"), "database_id": database,
        "display":"table", "collection_id":5,
        "dataset_query":{"database":database, "stages":[{
            "lib/type":"mbql.stage/mbql", "source-table": database,
            "aggregation":[["count",{"lib/uuid":"count"}]],
            "breakout":[["field",{"temporal-unit":"month","base-type":"type/DateTime"},database]]
        }]}
    })
}

fn export(path: &Path, mixed: bool) -> TestResult<()> {
    // The second stage translates to SQL without a builder definition.
    let mut loose = monthly(109, 7);
    loose["dataset_query"]["stages"]
        .as_array_mut()
        .ok_or("monthly fixture is missing its query stages")?
        .push(json!({"lib/type":"mbql.stage/mbql","limit":5}));
    let mut cards = vec![monthly(102, 7), loose];
    let mut ids = vec![102];
    if mixed {
        cards.extend([
            monthly(106, 8),
            json!({"id":101, "name":"Count", "database_id":7, "collection_id":5,
                "display":"table", "dataset_query":{"type":"native","native":{"query":NATIVE}}}),
            json!({"id":103, "name":"Quoted", "database_id":7, "collection_id":5,
                "display":"table", "dataset_query":{"type":"native","native":{"query":QUOTED}}}),
            json!({"id":107, "name":"By date", "database_id":7, "collection_id":5,
            "display":"table","dataset_query":{"type":"native","native":{
                "query":"SELECT COUNT(*) FROM orders WHERE {{dates}}",
                "template-tags":{"dates":{"type":"dimension","widget-type":"date/range",
                    "dimension":["field",7,null]}}
            }}}),
        ]);
        ids.extend([101, 103, 106, 107]);
    }
    let placements: Vec<_> = ids
        .iter()
        .enumerate()
        .map(|(row, id)| json!({"card_id":id,"row":row,"size_x":12,"size_y":6}))
        .collect();
    let board = json!({"id":55,"name":"Sales","collection_id":5,
        "collection":{"name":"Sales"},"dashcards":placements});
    let tables = [7, 8].map(|id| json!({"id":id,"name":"orders","db_id":id}));
    let fields = [7, 8].map(|id| {
        json!({"id":id,"name":"created_at","base_type":"type/DateTime",
        "table_id":id,"table":{"name":"orders"}})
    });
    fs::create_dir(path.join("dashboards"))?;
    fs::write(path.join("cards.json"), serde_json::to_vec(&cards)?)?;
    fs::write(path.join("tables.json"), serde_json::to_vec(&tables)?)?;
    fs::write(path.join("fields.json"), serde_json::to_vec(&fields)?)?;
    fs::write(path.join("dashboards/55.json"), board.to_string())?;
    Ok(())
}

async fn project(pool: &SqlitePool, kind: &str) -> TestResult<()> {
    let input = ProjectInput {
        name: "Other".to_owned(),
        slug: "other".to_owned(),
        kind: kind.to_owned(),
        connection: ConnectionInput::EnvUrl("OTHER_DB_URL".to_owned()),
        db_name: if kind == "sqlite" { "main" } else { "public" }.to_owned(),
        max_connections: 3,
        max_rows: 5_000,
        max_bytes: 8_388_608,
        query_timeout_ms: 10_000,
        is_active: true,
    };
    projects::create(pool, &input).await?;
    Ok(())
}

fn run(dir: &Path, args: &[&str]) -> TestResult<String> {
    stdout(
        Command::new(env!("CARGO_BIN_EXE_metabase-import"))
            .arg("--export")
            .arg(dir)
            .arg("--db")
            .arg(dir.join("store.db"))
            .args(args)
            .output(),
    )
}

async fn counts(pool: &SqlitePool) -> TestResult<(i64, i64, i64)> {
    Ok(sqlx::query_as(
        "SELECT (SELECT COUNT(*) FROM questions_all), (SELECT COUNT(*) FROM widgets),
                (SELECT COUNT(*) FROM dashboards_all)",
    )
    .fetch_one(pool)
    .await?)
}

#[tokio::test]
async fn a_mixed_board_keeps_safe_native_sql_and_the_mysql_builder() -> TestResult<()> {
    let tmp = tempfile::tempdir()?;
    let dir = tmp.path();
    export(dir, true)?;
    let pool = bi_store::db::open(&dir.join("store.db")).await?;
    project(&pool, "postgres").await?;
    create_project(&pool, "shop").await?;
    let preview = run(dir, &["--map", "7=other", "--map", "8=shop"])?;
    assert_eq!(counts(&pool).await?, (0, 0, 0));
    let apply = || run(dir, &["--map", "7=other", "--map", "8=shop", "--apply"]);
    let report = apply()?;
    for text in [&preview, &report] {
        assert!(text.contains("بطاقات جديدة: 2"), "{text}");
        assert!(text.contains("أسئلة محفوظة جديدة: 2"), "{text}");
        assert!(
            text.contains("بطاقات لم تُنقل بسبب Field Filter: 1"),
            "{text}"
        );
        assert!(text.contains("بطاقات رُفضت: 2"), "{text}");
        assert!(
            text.lines()
                .any(|line| line.contains("بطاقة رقم 103 ") && line.contains("رفضها فحص SQL")),
            "{text}"
        );
        for id in [102, 107, 109] {
            assert!(
                text.lines()
                    .any(|line| line.contains(&format!("بطاقة رقم {id} "))
                        && line.contains("PostgreSQL")),
                "{text}"
            );
        }
    }
    assert_eq!(counts(&pool).await?, (2, 2, 1));
    let moved: Vec<(String, String, String)> = sqlx::query_as(
        "SELECT p.kind,q.title,q.sql_query FROM widgets w JOIN questions q ON q.id=w.question_id
         JOIN projects p ON p.id=q.project_id WHERE q.folder_id IS NOT NULL ORDER BY q.title",
    )
    .fetch_all(&pool)
    .await?;
    assert_eq!(moved.len(), 2);
    assert_eq!(moved[0], ("postgres".into(), "Count".into(), NATIVE.into()));
    assert_eq!(moved[1].0, "mysql");
    assert_eq!(moved[1].1, "Monthly 106");
    assert!(moved[1].2.contains("DATE_FORMAT"));
    apply()?;
    assert_eq!(counts(&pool).await?, (2, 2, 1));
    Ok(())
}

#[tokio::test]
async fn only_refused_builders_leave_no_empty_dashboard_or_loose_question() -> TestResult<()> {
    for kind in ["postgres", "sqlite"] {
        let tmp = tempfile::tempdir()?;
        let dir = tmp.path();
        export(dir, false)?;
        let pool = bi_store::db::open(&dir.join("store.db")).await?;
        project(&pool, kind).await?;
        let report = run(dir, &["--map", "7=other", "--apply"])?;
        assert!(
            report.contains(if kind == "postgres" {
                "PostgreSQL"
            } else {
                "SQLite"
            }),
            "{report}"
        );
        assert_eq!(counts(&pool).await?, (0, 0, 0));
    }
    Ok(())
}

#[tokio::test]
async fn manual_mysql_keeps_quoted_sql_filters_and_a_builder_without_a_definition() -> TestResult<()>
{
    let tmp = tempfile::tempdir()?;
    let dir = tmp.path();
    export(dir, true)?;
    let pool = bi_store::db::open(&dir.join("store.db")).await?;
    create_project(&pool, "shop").await?;
    let report = run(dir, &["--map", "7=shop", "--apply"])?;
    assert!(
        report.contains("بطاقات جديدة حُوِّل فيها Field Filter: 1"),
        "{report}"
    );
    assert_eq!(counts(&pool).await?, (5, 4, 1));
    let rows: Vec<(String, String, bool)> = sqlx::query_as(
        "SELECT title,sql_query,builder_json IS NOT NULL FROM questions_all ORDER BY title",
    )
    .fetch_all(&pool)
    .await?;
    assert_eq!(rows[0].0, "By date");
    assert!(rows[0].1.contains("INTERVAL 1 DAY"));
    assert_eq!(rows[2].0, "Monthly 102");
    assert!(rows[2].2);
    assert_eq!(rows[3].0, "Monthly 109");
    assert!(rows[3].1.contains("LIMIT 5"));
    assert!(!rows[3].2);
    assert_eq!(rows[4].1, QUOTED);
    Ok(())
}

#[tokio::test]
async fn automatic_mysql_keeps_its_builder_while_an_unmapped_database_stays_unmapped()
-> TestResult<()> {
    let tmp = tempfile::tempdir()?;
    let dir = tmp.path();
    export(dir, true)?;
    let databases = json!([{"id":8,"name":"Shop","engine":"mysql","host":"db.example.com",
        "port":null,"dbname":"shop","user":"reader","ssl":false,"tunnel":false}]);
    fs::write(dir.join("databases.json"), databases.to_string())?;
    let pool = bi_store::db::open(&dir.join("store.db")).await?;
    let report = run(dir, &["--apply"])?;
    assert!(
        report.lines().any(
            |line| line.contains("بطاقة رقم 102 ") && line.contains("رقم 7، ولا خيار --map لها")
        ),
        "{report}"
    );
    assert_eq!(counts(&pool).await?, (1, 1, 1));
    let saved: (String, String, String) = sqlx::query_as(
        "SELECT p.kind,q.title,q.sql_query FROM questions_all q JOIN projects p ON p.id=q.project_id",
    )
    .fetch_one(&pool)
    .await?;
    assert_eq!(saved.0, "mysql");
    assert_eq!(saved.1, "Monthly 106");
    assert!(saved.2.contains("DATE_FORMAT"));
    run(dir, &["--apply"])?;
    assert_eq!(counts(&pool).await?, (1, 1, 1));
    Ok(())
}
