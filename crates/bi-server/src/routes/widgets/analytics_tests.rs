//! Exercise the actual routes with generated cards and an already warm cache.

use axum::http::{Method, StatusCode};
use bi_engine::executor::Format;
use bi_engine::limits::Output;
use bi_store::StoreError;
use bi_store::json_fields::{AlertValue, NoColumn, PublicFilters, VisualConfig};
use bi_store::models::{ChartType, QuerySource, Role, User, Widget};
use bi_store::repos::alerts::{AlertInput, Frequency, Op, Repeat};
use bi_store::repos::questions::{self, QuestionInput};
use bi_store::repos::widgets;
use serde_json::{Value, json};

use super::{FilterValues, Target, cache};
use crate::error::AppError;
use crate::routes::card::Card;
use crate::state::AppState;
use crate::test_support::{self, Sent, call, fixtures, signed_in};
use crate::{alerts, reports};

struct Board {
    admin: User,
    cookie: String,
    folder: i64,
    project: i64,
    dashboard: i64,
}

impl Board {
    async fn new(state: &AppState) -> Self {
        let pool = &state.pool;
        let (admin, cookie) = signed_in(pool, "author@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let folder = fixtures::folder(pool, "A", 0).await.id;
        let project = fixtures::project(pool, "orders", true).await.id;
        let dashboard = fixtures::dashboard(pool, folder, "Orders").await.id;
        Self {
            admin,
            cookie,
            folder,
            project,
            dashboard,
        }
    }

    async fn post(&self, state: &AppState, path: &str, body: Value) -> Sent {
        let uri = format!("/api/v1/{path}");
        call(state, Method::POST, &uri, &self.cookie, Some(body))
            .await
            .unwrap()
    }

    async fn link(&self, state: &AppState) -> String {
        let path = format!("admin/dashboards/{}/public-links", self.dashboard);
        let result = self.post(state, &path, json!({"filters":{}})).await;
        assert_eq!(result.status, StatusCode::CREATED);
        result.body["token"].as_str().unwrap().to_owned()
    }

    fn question(&self) -> QuestionInput {
        QuestionInput {
            folder_id: self.folder,
            project_id: self.project,
            title: "Orders".into(),
            chart_type: ChartType::Table,
            sql_query: "SELECT 1".into(),
            builder: None,
            rows_sql: None,
            visual_config: VisualConfig::default(),
            filters: vec![],
        }
    }

    async fn private_card(&self, state: &AppState, metric: bool) -> Widget {
        let pool = &state.pool;
        let widget = fixtures::widget(pool, self.dashboard, self.project, "Total", 1).await;
        let id = widget.id;
        let mut input = fixtures::input_of(widget);
        input.chart_type = ChartType::Kpi;
        if metric {
            input.sql_query.clear();
            input.visual_config = serde_json::from_value(json!({
                "x":null,"y":["net_sales"],"click":"off","money":["net_sales"]
            }))
            .unwrap();
        } else {
            input.visual_config = period();
        }
        let widget = widgets::update(pool, id, &input).await.unwrap();
        if metric {
            self.stopped_metric(state, id).await;
        }
        widget
    }

    async fn stopped_metric(&self, state: &AppState, id: i64) {
        let pool = &state.pool;
        let question = questions::create(pool, &self.question()).await.unwrap();
        let model: i64 = sqlx::query_scalar(
            r#"INSERT INTO catalog_models(question_id,project_id,revision,definition_json)
               VALUES (?,?,1,'{"fields":[{}]}') RETURNING id"#,
        )
        .bind(question.id)
        .bind(self.project)
        .fetch_one(pool)
        .await
        .unwrap();
        let metric: i64 = sqlx::query_scalar(
            r#"INSERT INTO catalog_metrics(model_id,revision,name,formula_json)
               VALUES (?,1,'Net','{"unit":"riyal","gross":"g","returns":"r"}') RETURNING id"#,
        )
        .bind(model)
        .fetch_one(pool)
        .await
        .unwrap();
        sqlx::query("INSERT INTO metric_uses(widget_id,metric_id,bindings_json) VALUES (?,?,'{}')")
            .bind(id)
            .bind(metric)
            .execute(pool)
            .await
            .unwrap();
        sqlx::query("UPDATE catalog_models SET active = 0 WHERE id = ?")
            .bind(model)
            .execute(pool)
            .await
            .unwrap();
    }
}

fn period() -> VisualConfig {
    serde_json::from_value(json!({
        "x":"day","y":["total"],"kpi_mode":"series","click":"off",
        "period":{"from":"first","to":"last","time_zone":"UTC","comparison":"previous",
                  "coverage_start":"2023-01-01","coverage_end":"2024-12-31"}
    }))
    .unwrap()
}

fn stale_result() -> Value {
    json!({"columns":["net_sales"],"rows":[[876543]],"truncated":false})
}

async fn warm(state: &AppState, target: &Target, data: Value) {
    let revision = cache::generation(&state.pool).await.unwrap();
    // Simulate a stale writer even for cards that must never have a cache key.
    let key = cache::widget_key(&FilterValues::new(), &target.definition).unwrap();
    let output = Output {
        rows: data["rows"].as_array().unwrap().len() as u64,
        chunks: serde_json::to_vec(&data)
            .unwrap()
            .chunks(11)
            .map(<[u8]>::to_vec)
            .collect(),
        truncated: false,
    };
    state
        .cache
        .keep_at(revision, target.owner(), key.clone(), output);
    assert!(
        state
            .cache
            .get_at(revision, target.widget.id, &key)
            .is_some()
    );
}

#[tokio::test]
async fn missing_period_and_withdrawn_metric_cannot_use_sql_or_a_warm_result() {
    for metric in [false, true] {
        let (_dir, state) = test_support::state().await.unwrap();
        let board = Board::new(&state).await;
        let card = board.private_card(&state, metric).await;
        let target = Target::open(&state, &board.admin, card.id).await.unwrap();
        warm(&state, &target, stale_result()).await;
        let path = format!("widgets/{}/run", card.id);
        let sent = board.post(&state, &path, json!({"filters":{}})).await;
        let expected = if metric {
            StatusCode::CONFLICT
        } else {
            StatusCode::UNPROCESSABLE_ENTITY
        };
        assert_eq!(sent.status, expected, "{sent:?}");
        let values = FilterValues::new();
        assert!(target.signed_key(&board.admin, &values).is_err());
        assert!(target.cache_values(&values).is_err());
        let revision = cache::generation(&state.pool).await.unwrap();
        let key = cache::widget_key(&values, &target.definition).unwrap();
        assert!(target.cached(&state, revision, &key).is_err());
        for format in [Format::Csv, Format::Json] {
            let denied = target
                .execute_as(&state, None, QuerySource::Public, &values, format)
                .await;
            assert!(denied.is_err());
        }
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }
}

async fn no_drill(board: &Board, state: &AppState, id: i64) {
    let link = format!("widgets/{id}/board-link");
    let click = json!({"filters":{},"column":"n","value":"1"});
    let reply = board.post(state, &link, click).await;
    assert_eq!(reply.status, StatusCode::NOT_FOUND);
    for suffix in ["rows", "rows.csv"] {
        let path = format!("widgets/{id}/{suffix}");
        let body = json!({"filters":{},"by":{"column":"n","value":"1"}});
        let reply = board.post(state, &path, body).await;
        assert_eq!(reply.status, StatusCode::NOT_FOUND);
    }
}

#[tokio::test]
async fn private_cards_block_public_runs_and_every_download_before_the_first_sheet() {
    for metric in [false, true] {
        let (_dir, state) = test_support::state().await.unwrap();
        let board = Board::new(&state).await;
        fixtures::widget(&state.pool, board.dashboard, board.project, "First", 0).await;
        let token = board.link(&state).await;
        let card = board.private_card(&state, metric).await;
        let id = card.id;
        let target = Target::open(&state, &board.admin, id).await.unwrap();
        warm(&state, &target, stale_result()).await;
        assert!(
            Target::open_public(&state, board.dashboard, id)
                .await
                .is_err()
        );
        let public = public_run(&state, &token, id).await;
        assert_eq!(public.status, StatusCode::NOT_FOUND);
        no_drill(&board, &state, id).await;
        for path in [
            format!("widgets/{id}/export.csv"),
            format!("widgets/{id}/export.xlsx"),
            format!("dashboards/{}/export.xlsx", board.dashboard),
        ] {
            let sent = board.post(&state, &path, json!({"filters":{}})).await;
            assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{path}");
        }
        assert!(fixtures::query_logs(&state.pool).await.is_empty());
    }
}

async fn public_run(state: &AppState, token: &str, id: i64) -> Sent {
    let uri = format!("/api/v1/public/{token}/widgets/{id}/run");
    let request = test_support::api_request(Method::POST, &uri, None, None);
    test_support::send(state, request).await.unwrap()
}

async fn no_mail(state: &AppState, board: &Board, id: i64) {
    let card = Card::load(&state.pool, id).await.unwrap();
    let target = Target::of(state, &card).await;
    assert!(matches!(target, Err(AppError::InvalidInput)));
    let signed = Target::open(state, &board.admin, id).await.unwrap();
    for source in [QuerySource::Alert, QuerySource::Schedule] {
        let values = FilterValues::new();
        let denied = crate::query::unattended::run(state, &signed, source, &values, 1).await;
        assert!(matches!(denied, Err(AppError::InvalidInput)));
    }
    let now = test_support::reports::at("2026-01-01 12:00:00");
    let alert = AlertInput {
        widget_id: id,
        name: "Count".into(),
        value: AlertValue::Card(NoColumn {}),
        op: Op::Rows,
        limit: None,
        filters: PublicFilters::default(),
        frequency: Frequency::Hourly,
        hour: None,
        repeat: Repeat::Once,
        paused: false,
        next_check_at: now,
        recipients: vec![board.admin.id],
    };
    let preview = alerts::preview_draft(state, &alert, &card, "Author", now).await;
    assert!(matches!(preview, Err(AppError::InvalidInput)));

    let visible = reports::load(&state.pool, board.dashboard, &[]).await;
    let hidden = reports::load(&state.pool, board.dashboard, &[id]).await;
    if signed.widget.visual_config.pivot_levels.is_some() {
        assert!(matches!(visible, Err(AppError::InvalidInput)));
        let loaded = hidden.unwrap();
        assert!(loaded.cards.is_empty());
        let rendered = report::preview(state, board, &loaded, vec![id])
            .await
            .unwrap();
        assert!(!rendered.html.contains("876543"));
        assert!(!rendered.text.contains("876543"));
    } else {
        for load in [visible, hidden] {
            assert!(matches!(
                load,
                Err(AppError::Store(StoreError::InvalidInput))
            ));
        }
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn mail_cannot_read_cached_private_results_or_execute_their_sql() {
    for metric in [false, true] {
        let (_dir, state) = test_support::state().await.unwrap();
        let board = Board::new(&state).await;
        fixtures::widget(&state.pool, board.dashboard, board.project, "First", 0).await;
        let card = board.private_card(&state, metric).await;
        let target = Target::open(&state, &board.admin, card.id).await.unwrap();
        warm(&state, &target, stale_result()).await;
        no_mail(&state, &board, card.id).await;
    }
}

#[tokio::test]
async fn saved_questions_cannot_run_a_private_period_as_an_ordinary_query() {
    let (_dir, state) = test_support::state().await.unwrap();
    let board = Board::new(&state).await;
    let input = QuestionInput {
        chart_type: ChartType::Kpi,
        visual_config: period(),
        ..board.question()
    };
    let question = questions::create(&state.pool, &input).await.unwrap();
    for route in ["run", "export.csv", "export.xlsx", "export.json"] {
        let path = format!("questions/{}/{route}", question.id);
        let sent = board.post(&state, &path, json!({"filters":{}})).await;
        assert_eq!(sent.status, StatusCode::UNPROCESSABLE_ENTITY, "{route}");
    }
    assert!(fixtures::query_logs(&state.pool).await.is_empty());
}

#[tokio::test]
async fn a_card_loaded_before_a_period_edit_cannot_supply_a_report_hit() {
    let (_dir, state) = test_support::state().await.unwrap();
    let board = Board::new(&state).await;
    let pool = &state.pool;
    let widget = fixtures::widget(pool, board.dashboard, board.project, "Orders", 0).await;
    let id = widget.id;
    let old = Card::load(pool, id).await.unwrap();
    let target = Target::of(&state, &old).await.unwrap();
    warm(&state, &target, stale_result()).await;

    let mut input = fixtures::input_of(widget);
    input.chart_type = ChartType::Kpi;
    input.visual_config = period();
    widgets::update(pool, id, &input).await.unwrap();
    assert!(Target::of(&state, &old).await.is_err());
    assert!(fixtures::query_logs(pool).await.is_empty());
}

#[path = "analytics_pivot_tests.rs"]
mod pivot;
#[path = "analytics_report_tests.rs"]
mod report;
