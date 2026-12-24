use axum::response::Response;
use bi_engine::EngineError;
use bi_engine::executor::{self, Format, Query};
use bi_engine::json::JsonWriter;
use bi_engine::limits::{Limits, Output};
use bi_engine::source::{SourceKind, Sources};
use bi_store::decimal::Decimal;
use bi_store::models::{ChartType, QuerySource};
use bi_store::repos::widgets::{self, WidgetInput};
use sqlx::types::chrono::NaiveDate;

use super::calendar::{self, Plan, Segment};
use super::source::Daily;
use super::{private, sql};
use crate::auth::BrowserAccess;
use crate::dates;
use crate::error::AppError;
use crate::query;
use crate::query::filters::{self, FilterValues};
use crate::query::log::RunContext;
use crate::query::scan::{self, Cell, Handlers};
use crate::query::slot::hold;
use crate::routes::input::require;
use crate::routes::widgets::Target;
use crate::state::AppState;

pub(crate) async fn run(
    state: &AppState,
    access: BrowserAccess,
    target: &Target,
    values: &FilterValues,
) -> Result<Response, AppError> {
    let card = &target.widget;
    require(
        card.chart_type == ChartType::Kpi
            && card.rows_sql.is_none()
            && card.question.is_none()
            && target.source.kind == SourceKind::MySql,
    )?;
    let period = card
        .visual_config
        .period
        .as_ref()
        .ok_or(AppError::InvalidInput)?;
    let now = dates::now();
    let offset = calendar::offset(&period.time_zone)?;
    let resolved = filters::resolve_relative(&target.filters, values, now, offset)?;
    let vars = target.variables(&resolved)?;
    let plan = calendar::plan(period, &resolved, now)?;
    let slot = target.checked_slot(state, &access, &resolved).await?;
    let input = definition(state, target).await?;
    let verify = || current(state, target, &access, &input);
    let daily = Daily::check(&input, &target.filters)?;
    let extra = metadata(&plan)?;
    let limits = limits(target.source.limits, &extra)?;
    let output = if plan.segments.is_empty() {
        Ok(JsonWriter::new(limits, daily.columns)?.finish())
    } else {
        let sources = daily.verify(state, &target.source, verify()).await;
        target.check_filters(state, &access, &resolved).await?;
        let sources = sources?;
        let statement = sql::compile(&daily, &plan.segments, &vars)?;
        let mut vars = vars;
        vars.extend(statement.bindings());
        let query = Query {
            sql: &statement.sql,
            vars: &vars,
            format: Format::Json,
        };
        execute(
            state,
            &sources,
            target,
            &query,
            limits,
            access.user.id,
            verify(),
        )
        .await
    };
    verify().await?;
    target.check_filters(state, &access, &resolved).await?;
    let output = output?;
    check_output(&output, daily.columns, &plan.segments)?;
    let response = hold(answer(output, extra)?, slot);
    access.deliver(&state.pool, response).await
}

// Edits on an unprotected board need not advance the session revision.
async fn current(
    state: &AppState,
    target: &Target,
    access: &BrowserAccess,
    input: &WidgetInput,
) -> Result<(), AppError> {
    access.recheck(&state.pool).await?;
    let fresh = Target::open(state, &access.user, target.widget.id).await?;
    if fresh.widget != target.widget
        || fresh.filters != target.filters
        || fresh.source != target.source
        || definition(state, target).await?.builder != input.builder
    {
        return Err(AppError::Conflict);
    }
    Ok(())
}

/// Target::open omits the builder. Never mix a newer definition with an
/// already authorized placement, even on unprotected dashboards.
async fn definition(state: &AppState, target: &Target) -> Result<WidgetInput, AppError> {
    let card = &target.widget;
    private(state, card.dashboard_id).await?;
    let mut current = widgets::get_with_builder(&state.pool, card.id)
        .await?
        .widget;
    let builder = current.builder.take();
    if current != *card {
        return Err(AppError::Conflict);
    }
    Ok(WidgetInput {
        question_id: current.question.map(|q| q.id),
        tab_id: current.tab_id,
        title: current.title,
        chart_type: current.chart_type,
        sql_query: current.sql_query,
        body: current.body,
        visual_config: current.visual_config,
        rows_sql: current.rows_sql,
        position: current.position,
        width: current.width,
        height: current.height,
        project_id: current.project_id,
        builder,
    })
}

async fn execute(
    state: &AppState,
    sources: &Sources,
    target: &Target,
    query: &Query<'_>,
    limits: Limits,
    user_id: i64,
    check: impl Future<Output = Result<(), AppError>>,
) -> Result<Output, AppError> {
    let context = RunContext {
        user_id: Some(user_id),
        project_id: target.project_id,
        widget_id: Some(target.widget.id),
        source: QuerySource::Dashboard,
    };
    let mut source = target.source.clone();
    source.limits = limits;
    let execution =
        executor::execute_checked(sources, &state.limiter, &source, query, check).await?;
    query::logged(state, context, execution).await
}

fn check_output(output: &Output, columns: [&str; 2], segments: &[Segment]) -> Result<(), AppError> {
    if output.truncated {
        return Err(EngineError::OutputTooSmall.into());
    }
    let mut matched = false;
    let mut last = None;
    let mut count = 0;
    let handlers = Handlers {
        on_columns: |actual: Vec<String>| {
            matched = actual == columns;
            matched.then_some(()).ok_or(())
        },
        on_row: |row: Vec<Cell>| {
            let [Cell::Text(day), amount] = row.as_slice() else {
                return Err(());
            };
            let date = NaiveDate::parse_from_str(day, "%Y-%m-%d").map_err(|_| ())?;
            if date.to_string() != *day
                || last.is_some_and(|previous| previous >= date)
                || !segments
                    .iter()
                    .any(|s| s.start <= *day && *day < s.end_exclusive)
            {
                return Err(());
            }
            match amount {
                Cell::Null => {}
                Cell::Number(value) | Cell::Text(value) if Decimal::parse(value).is_some() => {}
                _ => return Err(()),
            }
            last = Some(date);
            count += 1;
            Ok(())
        },
    };
    if scan::scan(&output.chunks, handlers) != Some(false) || !matched || count != output.rows {
        return Err(EngineError::ColumnUnreadable.into());
    }
    Ok(())
}

fn metadata(plan: &Plan) -> Result<Vec<u8>, AppError> {
    let mut extra = br#","period":"#.to_vec();
    serde_json::to_writer(&mut extra, &plan.options)
        .map_err(|_| AppError::Internal("period metadata"))?;
    extra.push(b'}');
    Ok(extra)
}

fn limits(mut limits: Limits, extra: &[u8]) -> Result<Limits, AppError> {
    // Two 800-day windows. Even a float printed without an exponent fits
    // in 384 bytes per row including its date and JSON delimiters.
    limits.max_rows = limits.max_rows.min(1600);
    limits.max_bytes = limits
        .max_bytes
        .min(640 * 1024)
        .checked_sub(extra.len().saturating_sub(1))
        .ok_or(EngineError::OutputTooSmall)?;
    Ok(limits)
}

fn answer(mut output: Output, extra: Vec<u8>) -> Result<Response, AppError> {
    // Keep the engine's exact DECIMAL spelling and all its existing chunks.
    if output.chunks.last_mut().and_then(Vec::pop) != Some(b'}') {
        return Err(AppError::Internal("period output"));
    }
    output.chunks.push(extra);
    Ok(query::json_output(output))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::tests::{card, example};
    use super::{FilterValues, calendar};

    fn february() -> calendar::Plan {
        let (_, visual, _) = example();
        let values = FilterValues::from([
            ("first".into(), vec!["2024-02-01".into()]),
            ("last".into(), vec!["2024-02-29".into()]),
        ]);
        let at = "2024-02-29T21:30:00".parse().unwrap();
        calendar::plan(visual.period.as_ref().unwrap(), &values, at).unwrap()
    }

    #[test]
    fn a_partial_duplicate_or_out_of_window_result_is_never_delivered() {
        use bi_engine::limits::Output;

        let plan = february();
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
                super::check_output(&output, ["day", "total"], &plan.segments).is_ok(),
                valid
            );
        }
    }

    #[tokio::test]
    async fn empty_output_includes_the_period_even_at_the_exact_byte_limit() {
        use bi_engine::json::JsonWriter;
        use bi_engine::limits::Limits;

        let plan = february();
        let mut limits = Limits {
            max_rows: 1,
            max_bytes: 1024,
        };
        let output = JsonWriter::new(limits, ["day", "total"]).unwrap().finish();
        let extra = super::metadata(&plan).unwrap();
        let size = output.chunks.iter().map(Vec::len).sum::<usize>() + extra.len() - 1;
        limits.max_bytes = size;
        let limited = super::limits(limits, &extra).unwrap();
        assert!(JsonWriter::new(limited, ["day", "total"]).is_ok());
        let response = super::answer(output, extra).unwrap();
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

    #[tokio::test]
    async fn a_conflicting_alert_stops_period_reads_only_on_its_own_dashboard() {
        use axum::http::{Method, StatusCode};
        use bi_store::json_fields::PeriodComparison;
        use bi_store::models::Role;
        use bi_store::repos::widgets;

        use crate::test_support::{self, call, fixtures, locks, signed_in};

        let (_dir, state) = test_support::state().await.unwrap();
        let pool = &state.pool;
        let (admin, cookie) = signed_in(pool, "admin@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let project = fixtures::project(pool, "period", true).await;
        let folder = fixtures::folder(pool, "Costs", 0).await;
        let (def, mut visual, filters) = example();
        visual.period.as_mut().unwrap().comparison = PeriodComparison::Year;
        let mut input = card(&def, &visual);
        input.project_id = Some(project.id);
        let pinned = fixtures::dashboard_with_filters(pool, folder.id, filters.clone()).await;
        let free = fixtures::dashboard_with_filters(pool, folder.id, filters).await;
        let watched = fixtures::widget(pool, pinned.id, project.id, "Watched", 0).await;
        locks::alert_on(pool, watched.id, admin.id).await;

        // Simulate conflicting stored data without passing through the save guard.
        for (id, status) in [
            (pinned.id, StatusCode::CONFLICT),
            (free.id, StatusCode::OK),
        ] {
            let period = widgets::create(pool, id, &input).await.unwrap();
            let uri = format!("/api/v1/widgets/{}/run", period.id);
            let leap = json!({"filters":{"first":["2024-02-29"],"last":["2024-02-29"]}});
            let sent = call(&state, Method::POST, &uri, &cookie, Some(leap))
                .await
                .unwrap();
            assert_eq!(sent.status, status, "{sent:?}");
            if id == pinned.id {
                assert_eq!(sent.body, json!({"code":"board_shared"}));
            }
        }
        assert!(fixtures::query_logs(pool).await.is_empty());
    }
}
