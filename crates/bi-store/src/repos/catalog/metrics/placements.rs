//! A metric card has an inert private question so an unavailable metric can
//! never fall back to an old copy of its calculation.

use serde::Serialize;
use sqlx::{Connection, Row, SqliteConnection};

use super::{checked_model, metric_in};
use crate::StoreError;
use crate::json_fields::{self, KpiMode};
use crate::models::{ChartType, Widget};
use crate::repos::arrangement::Spot;
use crate::repos::catalog::{
    MAX_ENTRIES, Meaning, Metric, MetricBindings, MetricUse, Model, encode_definition,
};
use crate::repos::tabs::TabError;
use crate::repos::widgets::{self, WidgetInput};
use crate::widget_rules;

/// Only a missing reference means an ordinary card. Do not join through a
/// live model, dashboard or source, or treat unreadable bindings as absent.
pub async fn metric_use_in(
    conn: &mut SqliteConnection,
    widget_id: i64,
) -> Result<Option<MetricUse>, StoreError> {
    let row: Option<(i64, String)> =
        sqlx::query_as("SELECT metric_id, bindings_json FROM metric_uses WHERE widget_id = ?")
            .bind(widget_id)
            .fetch_optional(conn)
            .await?;
    row.map(|(metric_id, json)| {
        Ok(MetricUse {
            widget_id,
            metric_id,
            bindings: json_fields::decode(&json)?,
        })
    })
    .transpose()
}

/// Internal review state. Even a move within a tab changes the fingerprint.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct MetricPlacement {
    pub widget_id: i64,
    pub dashboard_id: i64,
    pub folder_id: i64,
    pub title: String,
    pub trashed: bool,
    pub tab_id: Option<i64>,
    pub bindings: MetricBindings,
    question_id: i64,
    position: i64,
    width: i64,
    height: i64,
    grid_col: Option<i64>,
    grid_row: Option<i64>,
}

pub async fn metric_placements_in(
    conn: &mut SqliteConnection,
    metric_id: i64,
) -> Result<Vec<MetricPlacement>, StoreError> {
    let rows = sqlx::query(
        "SELECT u.widget_id, u.bindings_json, w.question_id, w.dashboard_id, w.tab_id,
                w.position, w.width, w.height, w.grid_col, w.grid_row,
                d.folder_id, d.title, d.trashed_at IS NOT NULL AS trashed
         FROM metric_uses u
         LEFT JOIN widgets w ON w.id = u.widget_id
         LEFT JOIN dashboards_all d ON d.id = w.dashboard_id
         WHERE u.metric_id = ? ORDER BY w.dashboard_id, u.widget_id LIMIT ?",
    )
    .bind(metric_id)
    .bind(MAX_ENTRIES + 1)
    .fetch_all(conn)
    .await?;
    if rows.len() > MAX_ENTRIES as usize {
        return Err(StoreError::InvalidInput);
    }
    rows.into_iter()
        .map(|row| {
            Ok(MetricPlacement {
                widget_id: row.try_get("widget_id")?,
                dashboard_id: row.try_get("dashboard_id")?,
                folder_id: row
                    .try_get::<Option<i64>, _>("folder_id")?
                    .ok_or(StoreError::InvalidInput)?,
                title: row.try_get("title")?,
                trashed: row.try_get("trashed")?,
                tab_id: row.try_get("tab_id")?,
                bindings: json_fields::decode(row.try_get("bindings_json")?)?,
                question_id: row
                    .try_get::<Option<i64>, _>("question_id")?
                    .ok_or(StoreError::InvalidInput)?,
                position: row.try_get("position")?,
                width: row.try_get("width")?,
                height: row.try_get("height")?,
                grid_col: row.try_get("grid_col")?,
                grid_row: row.try_get("grid_row")?,
            })
        })
        .collect()
}

fn private_kpi(input: &WidgetInput) -> bool {
    input.question_id.is_none()
        && input.chart_type == ChartType::Kpi
        && input.sql_query.is_empty()
        && input.builder.is_none()
        && input.rows_sql.is_none()
        && input.body.is_none()
        && widget_rules::not_blank(&input.title)
        && input.visual_config.kpi_mode != Some(KpiMode::Series)
        && input.visual_config.board_link.is_none()
        && widget_rules::visual_config_fits(input.chart_type, &input.visual_config)
}

fn valid_bindings(model: &Model, bindings: &MetricBindings) -> bool {
    let has = |key: &str, meaning| {
        model
            .definition
            .fields
            .iter()
            .any(|field| field.key == key && field.meaning == meaning)
    };
    let branch = match (&bindings.branch_field, &bindings.branch_value) {
        (None, None) => true,
        (Some(key), Some(value)) => has(key, Meaning::Dimension) && widget_rules::not_blank(value),
        _ => false,
    };
    let period = match (&bindings.date_field, &bindings.from, &bindings.to) {
        (None, None, None) => true,
        (Some(key), Some(from), Some(to)) => {
            has(key, Meaning::Date)
                && widget_rules::not_blank(from)
                && widget_rules::not_blank(to)
                && from != to
        }
        _ => false,
    };
    branch && period
}

/// The caller checks the destination, locks, live source and bindings before
/// calling this in its writer transaction. A savepoint also rolls back the
/// private question and widget if the final reference cannot be inserted.
pub async fn place_metric_in(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    input: &WidgetInput,
    metric: &Metric,
    model_revision: i64,
    bindings: &MetricBindings,
) -> Result<Widget, TabError> {
    let approved = (metric, model_revision);
    place_metric(conn, dashboard_id, input, None, approved, bindings).await
}

/// `place_metric_in` of a card that keeps the place it had on another board,
/// when `spot` says so, instead of arriving at the end of its tab.
pub(crate) async fn place_metric(
    conn: &mut SqliteConnection,
    dashboard_id: i64,
    input: &WidgetInput,
    spot: Option<Spot>,
    (metric, model_revision): (&Metric, i64),
    bindings: &MetricBindings,
) -> Result<Widget, TabError> {
    if !private_kpi(input) {
        return Err(StoreError::InvalidInput.into());
    }
    let json = encode_definition(bindings)?;
    let mut tx = conn.begin().await?;
    let model = checked_model(&mut tx, metric, model_revision).await?;
    if input.project_id != Some(model.project_id) || !valid_bindings(&model, bindings) {
        return Err(StoreError::InvalidInput.into());
    }
    match metric_in(&mut tx, metric.id).await {
        Ok(current) if current == *metric => {}
        Ok(_) | Err(StoreError::NotFound) => return Err(StoreError::Conflict.into()),
        Err(err) => return Err(err.into()),
    }
    let widget = match spot {
        Some(spot) => widgets::insert(&mut tx, dashboard_id, input, spot).await?,
        None => widgets::create_in(&mut tx, dashboard_id, input).await?,
    };
    let saved = sqlx::query(
        "INSERT INTO metric_uses (widget_id, metric_id, bindings_json)
         SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM metric_uses WHERE metric_id = ?2) < ?4",
    )
    .bind(widget.id)
    .bind(metric.id)
    .bind(json)
    .bind(MAX_ENTRIES)
    .execute(&mut *tx)
    .await?;
    if saved.rows_affected() != 1 {
        return Err(StoreError::Conflict.into());
    }
    tx.commit().await?;
    Ok(widget)
}
