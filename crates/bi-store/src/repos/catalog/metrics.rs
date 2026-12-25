//! A widget follows one published metric. The revision belongs to the
//! definition, never to the individual placements.

mod placements;

use sqlx::{Connection, FromRow, SqliteConnection};

use super::{MAX_ENTRIES, Meaning, Metric, Model, encode_definition};
use crate::widget_rules::not_blank;
use crate::{StoreError, json_fields};

pub(crate) use placements::place_metric;
pub use placements::{MetricPlacement, metric_placements_in, metric_use_in, place_metric_in};

#[derive(FromRow)]
struct MetricRow {
    id: i64,
    model_id: i64,
    revision: i64,
    active: bool,
    name: String,
    formula_json: String,
}

impl MetricRow {
    fn decode(self) -> Result<Metric, StoreError> {
        Ok(Metric {
            id: self.id,
            model_id: self.model_id,
            revision: self.revision,
            name: self.name,
            formula: json_fields::decode(&self.formula_json)?,
        })
    }
}

/// The caller still verifies the source's live schema, field stamps and grants.
pub async fn metric_in(conn: &mut SqliteConnection, metric_id: i64) -> Result<Metric, StoreError> {
    sqlx::query_as::<_, MetricRow>(
        "SELECT t.* FROM catalog_metrics t
         JOIN catalog_live_models m ON m.id = t.model_id
         WHERE t.id = ? AND t.active = 1 AND m.active = 1",
    )
    .bind(metric_id)
    .fetch_one(conn)
    .await?
    .decode()
}

pub async fn metrics_in(
    conn: &mut SqliteConnection,
    model_id: i64,
) -> Result<Vec<Metric>, StoreError> {
    list(conn, model_id, false).await
}

/// Includes stopped definitions so a model review cannot overlook their users.
/// Never use these rows to run a card or offer a new placement.
pub async fn metrics_for_review_in(
    conn: &mut SqliteConnection,
    model_id: i64,
) -> Result<Vec<Metric>, StoreError> {
    list(conn, model_id, true).await
}

async fn list(
    conn: &mut SqliteConnection,
    model_id: i64,
    review: bool,
) -> Result<Vec<Metric>, StoreError> {
    Ok(metrics_with_status_in(conn, model_id, review)
        .await?
        .into_iter()
        .map(|(metric, _)| metric)
        .collect())
}

/// Read the flag and revision together. Only publishers may list stopped
/// definitions. Execution and placement still require `metric_in`.
pub async fn metrics_with_status_in(
    conn: &mut SqliteConnection,
    model_id: i64,
    include_stopped: bool,
) -> Result<Vec<(Metric, bool)>, StoreError> {
    let rows = sqlx::query_as::<_, MetricRow>(
        "SELECT t.* FROM catalog_metrics t
         JOIN catalog_live_models m ON m.id = t.model_id
         WHERE t.model_id = ? AND (? OR (t.active = 1 AND m.active = 1))
         ORDER BY t.id LIMIT ?",
    )
    .bind(model_id)
    .bind(include_stopped)
    .bind(MAX_ENTRIES + 1)
    .fetch_all(conn)
    .await?;
    if rows.len() > MAX_ENTRIES as usize {
        return Err(StoreError::InvalidInput);
    }
    rows.into_iter()
        .map(|row| {
            let active = row.active;
            Ok((row.decode()?, active))
        })
        .collect()
}

// These are references into the approved definition. Checking the live
// source and compiling the calculation remain the publisher's responsibility.
async fn checked_model(
    conn: &mut SqliteConnection,
    metric: &Metric,
    model_revision: i64,
) -> Result<Model, StoreError> {
    let model = match super::model(conn, metric.model_id).await {
        Ok(model) if model.active && model.revision == model_revision => model,
        Ok(_) | Err(StoreError::NotFound) => return Err(StoreError::Conflict),
        Err(err) => return Err(err),
    };
    let formula = &metric.formula;
    let approved = |key: &str| {
        model.definition.fields.iter().any(|field| {
            field.key == key
                && field.meaning == Meaning::Money
                && field.unit.as_deref() == Some(formula.unit.as_str())
        })
    };
    if formula.gross == formula.returns
        || !approved(&formula.gross)
        || !approved(&formula.returns)
        || formula
            .discounts
            .as_ref()
            .is_some_and(|key| key == &formula.gross || key == &formula.returns || !approved(key))
    {
        return Err(StoreError::InvalidInput);
    }
    Ok(model)
}

/// Publish inside the writer transaction that checked the review and its
/// audience. The catalog triggers advance the access revision in that write.
pub async fn save_metric_in(
    conn: &mut SqliteConnection,
    metric: &Metric,
    model_revision: i64,
) -> Result<Metric, StoreError> {
    let formula = encode_definition(&metric.formula)?;
    if !not_blank(&metric.name)
        || metric.name.chars().count() > 500
        || metric.name.contains(char::is_control)
    {
        return Err(StoreError::InvalidInput);
    }
    let mut tx = conn.begin().await?;
    checked_model(&mut tx, metric, model_revision).await?;
    let row = match (metric.id, metric.revision) {
        (0, 0) => {
            sqlx::query_as::<_, MetricRow>(
                "INSERT INTO catalog_metrics (model_id, revision, active, name, formula_json)
                 SELECT ?1, 1, 1, ?2, ?3
                 WHERE (SELECT COUNT(*) FROM catalog_metrics WHERE model_id = ?1) < ?4
                 RETURNING *",
            )
            .bind(metric.model_id)
            .bind(&metric.name)
            .bind(formula)
            .bind(MAX_ENTRIES)
            .fetch_optional(&mut *tx)
            .await?
        }
        (id, revision) if id > 0 && (1..i64::MAX).contains(&revision) => {
            sqlx::query_as::<_, MetricRow>(
                "UPDATE catalog_metrics
                 SET name = ?, formula_json = ?, revision = revision + 1, active = 1
                 WHERE id = ? AND model_id = ? AND revision = ? RETURNING *",
            )
            .bind(&metric.name)
            .bind(formula)
            .bind(id)
            .bind(metric.model_id)
            .bind(revision)
            .fetch_optional(&mut *tx)
            .await?
        }
        _ => return Err(StoreError::InvalidInput),
    };
    let saved = row.ok_or(StoreError::Conflict)?.decode()?;
    tx.commit().await?;
    Ok(saved)
}

/// Keep every reference, including cards on boards awaiting restoration.
pub async fn stop_metric_in(
    conn: &mut SqliteConnection,
    metric_id: i64,
    revision: i64,
) -> Result<(), StoreError> {
    let changed = sqlx::query(
        "UPDATE catalog_metrics SET active = 0, revision = revision + 1
         WHERE id = ? AND revision = ? AND active = 1 AND revision < ?",
    )
    .bind(metric_id)
    .bind(revision)
    .bind(i64::MAX)
    .execute(conn)
    .await?;
    if changed.rows_affected() != 1 {
        return Err(StoreError::Conflict);
    }
    Ok(())
}
