use std::time::Duration;

use bi_store::builder::{BuilderDef, generate_pivot_sql};
use bi_store::repos::widgets::WidgetInput;

use super::*;

fn pivot_input(board: &Board) -> QuestionInput {
    let visual_config = serde_json::from_value(json!({
        "click":"off","x":"region","col_col":"channel","y":["buyers"],
        "pivot_levels":{"children":["city"],"measures":[{"as":"buyers","fn":"distinct"}]}
    }))
    .unwrap();
    let builder: BuilderDef = serde_json::from_value(json!({
        "version":1,"table":"orders","joins":[],"columns":[],"computed":[],
        "conditions":[],"sort":[],"limit":null,
        "breakdowns":[
            {"column":{"table":"orders","name":"region"},"as":"region"},
            {"column":{"table":"orders","name":"city"},"as":"city"},
            {"column":{"table":"orders","name":"channel"},"as":"channel"}
        ],
        "measures":[{"fn":"distinct","column":{"table":"orders","name":"buyer"},"as":"buyers"}]
    }))
    .unwrap();
    QuestionInput {
        chart_type: ChartType::Pivot,
        sql_query: generate_pivot_sql(&builder, &visual_config).unwrap(),
        builder: Some(builder),
        visual_config,
        ..board.question()
    }
}

async fn place(state: &AppState, board: &Board, input: QuestionInput) -> Widget {
    let saved = questions::create(&state.pool, &input).await.unwrap();
    let placement = WidgetInput::placing(saved.id, None, 0, 2, 2);
    questions::add_to_dashboard(&state.pool, board.dashboard, &placement, &[])
        .await
        .unwrap()
}

fn result() -> Value {
    json!({
        "columns":["__level","__all","region","city","channel","buyers"],
        "rows":[[0,1,null,null,null,876543],[2,0,"A","B","web",2]],
        "truncated":false
    })
}

#[tokio::test]
async fn cached_intersections_are_validated_on_signed_and_public_reads_of_a_saved_card() {
    let (_dir, state) = test_support::state().await.unwrap();
    let board = Board::new(&state).await;
    let id = place(&state, &board, pivot_input(&board)).await.id;
    let token = board.link(&state).await;
    let target = Target::open(&state, &board.admin, id).await.unwrap();
    let path = format!("widgets/{id}/run");
    let read = || board.post(&state, &path, json!({"filters":{}}));
    let mut duplicate = result();
    duplicate["rows"][1] = json!([0, 1, null, null, null, 9]);
    let mut cut = result();
    cut["truncated"] = json!(true);
    for (data, code) in [(duplicate, "invalid_input"), (cut, "pivot_too_large")] {
        warm(&state, &target, data).await;
        for sent in [read().await, public_run(&state, &token, id).await] {
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY);
            assert_eq!(sent.body, json!({"code":code}));
        }
    }
    warm(&state, &target, result()).await;
    for sent in [read().await, public_run(&state, &token, id).await] {
        assert_eq!(sent.status, StatusCode::OK);
        assert_eq!(sent.body, result());
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_public_hit_after_waiting_for_another_visitor_is_checked_too() {
    let (_dir, state) = test_support::state().await.unwrap();
    let board = Board::new(&state).await;
    let id = place(&state, &board, pivot_input(&board)).await.id;
    let token = board.link(&state).await;
    let target = Target::open(&state, &board.admin, id).await.unwrap();
    let held = state.public_turn.take().await.unwrap();
    let waiting = public_run(&state, &token, id);
    tokio::pin!(waiting);
    assert!(
        tokio::time::timeout(Duration::from_millis(100), &mut waiting)
            .await
            .is_err()
    );
    let mut data = result();
    data["rows"][0] = json!([0, 1, "not-a-total", null, null, 2]);
    warm(&state, &target, data).await;
    drop(held);
    assert_eq!(waiting.await.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn no_drill_or_first_row_summary_of_a_multilevel_pivot() {
    let (_dir, state) = test_support::state().await.unwrap();
    let board = Board::new(&state).await;
    let id = place(&state, &board, pivot_input(&board)).await.id;
    let target = Target::open(&state, &board.admin, id).await.unwrap();
    warm(&state, &target, result()).await;
    no_drill(&board, &state, id).await;
    no_mail(&state, &board, id).await;
}

#[tokio::test]
async fn substituted_sql_cannot_supply_rows_to_a_saved_pivot_or_its_exports() {
    let (_dir, state) = test_support::state().await.unwrap();
    let board = Board::new(&state).await;
    let mut input = pivot_input(&board);
    input.sql_query = "SELECT buyer FROM orders".into();
    let widget = place(&state, &board, input).await;
    let question = widget.question.unwrap().id;
    let id = widget.id;
    for path in [
        format!("questions/{question}/run"),
        format!("questions/{question}/export.csv"),
        format!("questions/{question}/export.xlsx"),
        format!("questions/{question}/export.json"),
        format!("widgets/{id}/run"),
        format!("widgets/{id}/export.csv"),
        format!("widgets/{id}/export.xlsx"),
        format!("dashboards/{}/export.xlsx", board.dashboard),
    ] {
        let sent = board.post(&state, &path, json!({"filters":{}})).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{path}");
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_saved_pivot_changed_in_the_queue_cannot_run_its_old_scope() {
    let (_dir, mut state) = test_support::state().await.unwrap();
    state.slots = crate::query::slot::Slots::new(1);
    let board = Board::new(&state).await;
    let input = pivot_input(&board);
    for route in ["run", "export.csv", "export.xlsx", "export.json"] {
        let question = questions::create(&state.pool, &input).await.unwrap();
        let held = state.slots.take().await.unwrap();
        let path = format!("questions/{}/{route}", question.id);
        let waiting = board.post(&state, &path, json!({"filters":{}}));
        tokio::pin!(waiting);
        assert!(
            tokio::time::timeout(Duration::from_millis(100), &mut waiting)
                .await
                .is_err()
        );
        questions::update(&state.pool, question.id, &board.question())
            .await
            .unwrap();
        drop(held);
        assert_eq!(waiting.await.status, StatusCode::CONFLICT, "{route}");
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn the_project_row_limit_is_only_lowered_and_a_pivot_cannot_be_a_mail_query() {
    let (_dir, state) = test_support::state().await.unwrap();
    let board = Board::new(&state).await;
    let id = place(&state, &board, pivot_input(&board)).await.id;
    for (max, expected) in [(20_000_i64, 12_525), (7, 7)] {
        sqlx::query("UPDATE projects SET max_rows = ? WHERE id = ?")
            .bind(max)
            .bind(board.project)
            .execute(&state.pool)
            .await
            .unwrap();
        let target = Target::open(&state, &board.admin, id).await.unwrap();
        assert_eq!(target.source.limits.max_rows, expected);
        for source in [
            QuerySource::Alert,
            QuerySource::Schedule,
            QuerySource::Drill,
        ] {
            let values = FilterValues::new();
            let denied = target
                .execute_as(&state, None, source, &values, Format::Json)
                .await;
            assert!(denied.is_err());
        }
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

fn amount_visual() -> VisualConfig {
    serde_json::from_value(json!({
        "click":"off","x":"region","col_col":"channel","y":["amount"],
        "pivot_levels":{"children":["city"],"measures":[{"as":"amount","fn":"sum"}]}
    }))
    .unwrap()
}

#[test]
fn pivot_csv_checks_the_same_rows_and_never_returns_a_partial_file() {
    use bi_engine::limits::Limits;

    let visual = amount_visual();
    let mut data = result();
    data["columns"][5] = json!("amount");
    data["rows"][1] = json!([2, 0, "=1+1", "B", "web", "-1234567890123456.78"]);
    let export = |data: &Value, max_bytes| {
        let json = Output {
            chunks: vec![serde_json::to_vec(data).unwrap()],
            rows: 2,
            truncated: false,
        };
        let limits = Limits {
            max_bytes,
            max_rows: 2,
        };
        super::super::analytics_export::write(&visual, limits, json, None)
    };
    let csv = export(&data, 4096).unwrap();
    let text = String::from_utf8(csv.chunks.concat()).unwrap();
    assert!(text.contains("__level,__all,region,city,channel,amount\r\n"));
    assert!(text.contains("2,0,'=1+1,B,web,-1234567890123456.78\r\n"));
    assert!(export(&data, 80).is_err());
    data["rows"][1] = json!([0, 1, null, null, null, 8]);
    assert!(export(&data, 4096).is_err());
}

fn amount_result() -> Output {
    let data = r#"{"columns":["__level","__all","region","city","channel","amount"],
        "rows":[[0,1,null,null,null,876543],[2,0,"=1+1","B","web","-1234567890123456.78"]],
        "truncated":false}"#;
    Output {
        chunks: data.as_bytes().chunks(11).map(<[u8]>::to_vec).collect(),
        rows: 2,
        truncated: false,
    }
}

#[test]
fn excel_charges_the_checked_chunks_and_cells_to_the_same_budget() {
    use bi_engine::limits::Limits;
    use bi_engine::xlsx::Book;

    let dir = tempfile::tempdir_in(".").unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    let header = "__level__allregioncitychannelamount";
    let cells = "0187654320=1+1Bweb-1234567890123456.78";
    let bytes = header.len() + cells.len();
    let retained: usize = amount_result().chunks.iter().map(Vec::len).sum();
    let mut export = |max_rows, max_bytes| {
        let mut sheet = book.sheet("Orders").unwrap();
        let limits = Limits {
            max_rows,
            max_bytes,
        };
        let result = super::super::analytics_export::write(
            &amount_visual(),
            limits,
            amount_result(),
            Some(&mut sheet),
        );
        (sheet.bytes(), result)
    };
    let (charged, output) = export(2, retained + bytes);
    let output = output.unwrap();
    assert_eq!(charged, bytes);
    assert_eq!(output.rows, 2);
    assert!(!output.truncated);
    assert!(output.chunks.is_empty());
    assert!(export(2, retained + bytes - 1).1.is_err());
    assert!(export(1, retained + bytes).1.is_err());
}

#[test]
fn excel_checks_the_last_intersection_before_writing_even_the_header() {
    use bi_engine::limits::Limits;
    use bi_engine::xlsx::Book;

    let dir = tempfile::tempdir_in(".").unwrap();
    let mut book = Book::new(dir.path()).unwrap();
    let limits = Limits {
        max_bytes: 4096,
        max_rows: 2,
    };
    let mut cut = amount_result();
    cut.truncated = true;
    let mut duplicate = result();
    duplicate["columns"][5] = json!("amount");
    duplicate["rows"][1] = json!([0, 1, null, null, null, 5]);
    let invalid = |data: Value| Output {
        chunks: vec![serde_json::to_vec(&data).unwrap()],
        rows: 2,
        truncated: false,
    };
    let mut flagged = result();
    flagged["columns"][5] = json!("amount");
    flagged["truncated"] = json!(true);
    for (json, code) in [
        (cut, "invalid_input"),
        (invalid(duplicate), "invalid_input"),
        (invalid(flagged), "pivot_too_large"),
    ] {
        let mut sheet = book.sheet("Invalid").unwrap();
        let result =
            super::super::analytics_export::write(&amount_visual(), limits, json, Some(&mut sheet));
        assert_eq!(result.unwrap_err().code(), code);
        assert_eq!(sheet.bytes(), 0);
    }
}

#[tokio::test]
async fn excel_tries_one_fresh_export_per_pivot_even_with_a_warm_result() {
    let (dir, mut state) = test_support::state().await.unwrap();
    state.exports.dir = dir.path().to_owned();
    let board = Board::new(&state).await;
    let id = place(&state, &board, pivot_input(&board)).await.id;
    let target = Target::open(&state, &board.admin, id).await.unwrap();
    warm(&state, &target, result()).await;
    let public = Target::open_public(&state, board.dashboard, id)
        .await
        .unwrap();
    let values = FilterValues::new();
    let denied = public
        .export_pivot(&state, board.admin.id, &values, None)
        .await;
    assert!(matches!(denied, Err(crate::error::AppError::InvalidInput)));
    assert!(fixtures::query_logs(&state.pool).await.is_empty());

    // An unconfigured test project fails at the engine. A cache hit or
    // fallback would change the response or the number of logged attempts.
    let requests = [
        (format!("widgets/{id}/export.xlsx"), "source_not_configured"),
        (
            format!("dashboards/{}/export.xlsx", board.dashboard),
            "export_all_failed",
        ),
    ];
    for (index, (path, code)) in requests.into_iter().enumerate() {
        let sent = board.post(&state, &path, json!({"filters":{}})).await;
        assert_eq!(sent.body, json!({"code":code}));
        let logs = fixtures::query_logs(&state.pool).await;
        assert_eq!(logs.len(), index + 1);
        let log = &logs[index];
        assert_eq!(log.widget_id, Some(id));
        assert_eq!(log.user_id, Some(board.admin.id));
        assert_eq!(log.source, "export");
        assert_eq!(log.error_code.as_deref(), Some("source_not_configured"));
    }
}
