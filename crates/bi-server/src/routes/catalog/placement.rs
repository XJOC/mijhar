//! A placement owns its layout and scope. Only the live catalog can supply
//! the calculation, so its private question carries no executable content.

mod access;
mod copy;
#[cfg(test)]
mod page_tests;
#[cfg(test)]
mod route_tests;
mod run;
#[cfg(test)]
mod tests;

use axum::Json;
use axum::extract::State;
use axum::http::{StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use bi_store::StoreError;
use bi_store::json_fields::{Click, VisualConfig};
use bi_store::models::{ChartType, Dashboard};
use bi_store::repos::catalog::{self, Metric, Model};
use bi_store::repos::tabs::TabError;
use bi_store::repos::widgets::WidgetInput;
use bi_store::repos::{edit_reviews, locks, trash};
use bi_store::widget_rules::{COLUMNS, visual_config_fits};
use sqlx::{SqliteConnection, SqlitePool};

pub(crate) use self::copy::{CopiedMetric, check_copy, recheck_copy};
pub(crate) use self::run::{is_metric, run};
use super::{NewPlacement, Placed, calculation, source};
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::rbac::locks::require_unshared;
use crate::routes::build::BuildUser;
use crate::routes::input::{JsonBody, require};
use crate::state::AppState;

#[derive(PartialEq)]
struct Publication {
    metric: Metric,
    model: Model,
}

impl Publication {
    async fn load(conn: &mut SqliteConnection, id: i64) -> Result<Self, AppError> {
        let metric = catalog::metric_in(conn, id).await?;
        let model = catalog::model(conn, metric.model_id).await?;
        if !model.active || metric.model_id != model.id {
            return Err(AppError::Conflict);
        }
        Ok(Self { metric, model })
    }
}

// Pinning is a restriction on the delivery channel, even for an administrator.
async fn require_private(conn: &mut SqliteConnection, id: i64) -> Result<(), AppError> {
    require_unshared(locks::of_dashboard_in(conn, id).await?.has_pins())
}

pub(crate) async fn place(
    browser: BrowserAccess,
    builder: BuildUser,
    State(state): State<AppState>,
    uri: Uri,
    JsonBody(draft): JsonBody<NewPlacement>,
) -> Result<Response, AppError> {
    let pool = &state.pool;
    let board = builder.dashboard(pool, draft.dashboard_id).await?;
    let published = {
        let mut conn = pool.acquire().await.map_err(StoreError::from)?;
        require_private(&mut conn, board.id).await?;
        require(uri.query().is_none())?;
        validate(&draft)?;
        Publication::load(&mut conn, draft.metric_id).await?
    };
    let model = &published.model;
    let source = source::for_author(
        &state,
        &browser,
        model.question_id,
        model.project_id,
        board.folder_id,
    )
    .await?;
    let (placed, revision) = save(
        pool, &browser, &builder, &board, &draft, &published, &source,
    )
    .await?;
    state.cache.forget_dashboard(board.id);
    let current = browser.after_write(pool).await?;
    if trash::access_revision(pool).await? != revision {
        return Err(AppError::Conflict);
    }
    let response = (StatusCode::CREATED, Json(placed)).into_response();
    current.deliver(pool, response).await
}

async fn save(
    pool: &SqlitePool,
    browser: &BrowserAccess,
    builder: &BuildUser,
    board: &Dashboard,
    draft: &NewPlacement,
    published: &Publication,
    source: &source::Source,
) -> Result<(Placed, i64), AppError> {
    if draft.dashboard_id != board.id
        || draft.revision != published.metric.revision
        || draft.metric_id != published.metric.id
    {
        return Err(AppError::Conflict);
    }
    let model = &published.model;
    access::check_linked(pool, builder, board, model.project_id).await?;
    calculation::bind(
        source,
        model,
        &published.metric.formula,
        &draft.bindings,
        &board.filters,
    )?;

    // Do not hold the SQLite writer during the live schema check.
    browser.recheck(pool).await?;
    let mut tx = edit_reviews::begin(pool).await?;
    let authorized = (builder.revision(), board.folder_id);
    access::recheck(&mut tx, browser, authorized, board, model, source).await?;
    let placed = insert(&mut tx, board, draft, published).await?;
    // Inserting the reference itself advances access. Do not sign the new
    // widget id under a different authorization that arrives after commit.
    let revision = sqlx::query_scalar("SELECT write_revision FROM field_state WHERE id = 1")
        .fetch_one(&mut *tx)
        .await
        .map_err(StoreError::from)?;
    tx.commit().await.map_err(StoreError::from)?;
    Ok((placed, revision))
}

fn validate(draft: &NewPlacement) -> Result<(), AppError> {
    let title = draft.title.as_str();
    require(
        draft.metric_id > 0
            && draft.revision > 0
            && draft.tab_id.is_none_or(|id| id > 0)
            && (1..=120).contains(&title.chars().count())
            && title.trim() == title
            && !title.chars().any(char::is_control),
    )
}

async fn insert(
    conn: &mut SqliteConnection,
    board: &Dashboard,
    draft: &NewPlacement,
    published: &Publication,
) -> Result<Placed, AppError> {
    // The store assigns the next grid row for arranged tabs. Flowing tabs
    // keep the supplied position, so append within the same writer lock.
    let last: Option<i64> = sqlx::query_scalar(
        "SELECT MAX(position) FROM widgets WHERE dashboard_id = ? AND tab_id IS ?",
    )
    .bind(board.id)
    .bind(draft.tab_id)
    .fetch_one(&mut *conn)
    .await
    .map_err(StoreError::from)?;
    let position = last.map_or(0, |n| n.saturating_add(1));
    let metric = &published.metric;
    let input = card_input(
        draft,
        published.model.project_id,
        &metric.formula.unit,
        position,
    )?;
    let widget = catalog::place_metric_in(
        conn,
        board.id,
        &input,
        metric,
        published.model.revision,
        &draft.bindings,
    )
    .await
    .map_err(|error| match error {
        TabError::Refused(_) => AppError::InvalidInput,
        TabError::Store(error) => error.into(),
    })?;
    Ok(Placed {
        widget_id: widget.id,
    })
}

fn visual(unit: &str) -> Result<VisualConfig, AppError> {
    let money = match unit {
        "riyal" => vec!["net_sales".to_owned()],
        "halala" => Vec::new(),
        _ => return Err(AppError::Conflict),
    };
    Ok(VisualConfig {
        y: vec!["net_sales".to_owned()],
        money,
        click: Some(Click::Off),
        ..VisualConfig::default()
    })
}

fn card_input(
    draft: &NewPlacement,
    project_id: i64,
    unit: &str,
    position: i64,
) -> Result<WidgetInput, AppError> {
    let visual_config = visual(unit)?;
    require(visual_config_fits(ChartType::Kpi, &visual_config))?;
    Ok(WidgetInput {
        question_id: None,
        tab_id: draft.tab_id,
        project_id: Some(project_id),
        title: draft.title.clone(),
        chart_type: ChartType::Kpi,
        sql_query: String::new(),
        builder: None,
        body: None,
        rows_sql: None,
        visual_config,
        position,
        width: COLUMNS / 2,
        height: 1,
    })
}
