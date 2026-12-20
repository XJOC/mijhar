use axum::body::Bytes;
use axum::response::Response;
use bi_engine::executor::{self, Format, Query};
use bi_engine::limits::Output;
use bi_engine::source::Sources;
use bi_store::builder::{BuilderDef, ColumnRef, TableColumn};
use bi_store::models::QuerySource;
use bi_store::repos::catalog::ModelField;

use super::super::source::Source;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::query::{self, log::RunContext};
use crate::routes::build;
use crate::state::AppState;

const ROWS: u32 = 10;

pub(super) async fn run(
    state: &AppState,
    browser: &BrowserAccess,
    source: &Source,
    fields: &[ModelField],
) -> Result<Output, AppError> {
    let mut project = query::capped_to_page(query::runnable_source(state, &source.project)?);
    project.limits.max_rows = project.limits.max_rows.min(u64::from(ROWS));
    let sql = build::written(&stage(source.def.clone(), fields), &source.project)?;
    let query = Query {
        sql: &sql,
        vars: &[],
        format: Format::Json,
    };
    let run = RunContext {
        user_id: Some(browser.user.id),
        project_id: project.id,
        widget_id: None,
        source: QuerySource::Editor,
    };
    browser.recheck(&state.pool).await?;
    // Use the reviewed target even if a connection change is still evicting
    // the old pool for this project id.
    let execution = executor::execute_checked(
        &Sources::new(),
        &state.limiter,
        &project,
        &query,
        browser.recheck(&state.pool),
    )
    .await?;
    let output = query::logged(state, run, execution).await;
    browser.recheck(&state.pool).await?;
    output
}

// The source may project more fields than the administrator chose to review.
pub(super) fn stage(source: BuilderDef, fields: &[ModelField]) -> BuilderDef {
    let table = String::from("sample");
    let columns = fields
        .iter()
        .map(|field| {
            ColumnRef::Table(TableColumn {
                table: table.clone(),
                name: field.column.clone(),
            })
        })
        .collect();
    BuilderDef {
        version: 1,
        table,
        source: Some(Box::new(source)),
        columns,
        limit: Some(ROWS),
        any_of: None,
        bin_width: None,
        running: false,
        joins: vec![],
        computed: vec![],
        conditions: vec![],
        measures: vec![],
        breakdowns: vec![],
        sort: vec![],
    }
}

// Only the engine can supply the nested JSON. Never parse or buffer its cells again.
pub(super) fn response(
    review_id: &str,
    affected: &[String],
    output: Output,
) -> Result<Response, AppError> {
    let encoding = |_| AppError::Internal("cannot encode model review");
    let mut prefix = br#"{"review_id":"#.to_vec();
    serde_json::to_writer(&mut prefix, review_id).map_err(encoding)?;
    prefix.extend_from_slice(br#","affected":"#);
    serde_json::to_writer(&mut prefix, affected).map_err(encoding)?;
    prefix.extend_from_slice(br#","sample":"#);
    let chunks = std::iter::once(Bytes::from(prefix))
        .chain(output.chunks.into_iter().map(Bytes::from))
        .chain([Bytes::from_static(b"}")])
        .collect();
    Ok(query::json_response(chunks))
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use bi_engine::limits::QueryLimiter;
    use bi_store::models::Role;
    use bi_store::repos::sessions;
    use serde_json::json;

    use super::super::tests::{columns, draft};
    use super::super::{ModelDraft, definition};
    use super::{AppError, Source, run};
    use crate::routes::catalog::calculation::preflight::{access, queued};
    use crate::test_support::{self, fixtures};

    #[tokio::test]
    async fn logout_while_the_model_sample_waits_prevents_the_read() {
        let (_dir, mut state) = test_support::state().await.unwrap();
        state.limiter = Arc::new(QueryLimiter::new(1));
        let pool = &state.pool;
        let mut project = fixtures::project(pool, "shipments", true).await;
        project.env_url_key = None;
        project.db_host = Some("generated".into());
        project.db_port = Some(1);
        project.db_user = Some("reader".into());
        let source = Source {
            project,
            def: serde_json::from_value(json!({
                "version":1, "table":"shipments", "columns":[], "conditions":[], "joins":[],
                "computed":[], "breakdowns":[], "measures":[], "sort":[], "limit":null
            }))
            .unwrap(),
            row_stamp: "rows".into(),
            columns: columns(),
        };
        let draft: ModelDraft = serde_json::from_value(draft()).unwrap();
        let model = definition::build(&draft, None, &source.row_stamp, &source.columns).unwrap();
        let (_, cookie) = test_support::signed_in(pool, "admin@example.test", Role::Admin, 3600)
            .await
            .unwrap();
        let browser = access(&state, &cookie).await;
        let pending = run(&state, &browser, &source, &model.fields);
        tokio::pin!(pending);
        queued(&state.limiter, pending.as_mut()).await;
        sessions::delete(pool, &browser.review_owner().unwrap())
            .await
            .unwrap();
        assert!(matches!(pending.await, Err(AppError::Unauthenticated)));
        assert!(fixtures::query_logs(pool).await.is_empty());
    }
}
