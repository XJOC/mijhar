//! The same transaction that issues or consumes a review enumerates every use.

use bi_store::StoreError;
use bi_store::repos::catalog::{
    self, Meaning, Metric, MetricPlacement, Model, ModelDefinition, ModelField, ModelQuestion,
    ModelStep, Operation,
};
use serde::Serialize;
use sqlx::SqliteConnection;

use crate::error::AppError;
use crate::rbac::content::ContentAccess;
use crate::routes::build::BuildUser;
use crate::routes::input::require;

const MAX_ENTRIES: usize = 500;

#[derive(Default, Serialize)]
pub(super) struct Impact {
    pub(super) affected: Vec<String>,
    derived: Vec<ModelQuestion>,
    metrics: Vec<(Metric, Vec<MetricPlacement>)>,
    stop: Vec<(i64, i64)>,
}

impl Impact {
    pub(super) async fn load(
        conn: &mut SqliteConnection,
        user: &BuildUser,
        access: &ContentAccess,
        old: &Model,
        next: &ModelDefinition,
    ) -> Result<Self, AppError> {
        let changes = Changes { old, next };
        let derived = catalog::derived_for_model(&mut *conn, old.id).await?;
        let metrics = catalog::metrics_for_review_in(conn, old.id).await?;
        require(derived.len() + metrics.len() <= MAX_ENTRIES)?;
        let mut affected = Vec::new();
        for question in &derived {
            user.require_folder(question.folder_id)?;
            if changes.question(&question.step)? {
                affected.push(question.name.clone());
            }
        }

        let mut uses = derived.len();
        let mut impact = Self {
            derived,
            affected,
            ..Self::default()
        };
        let active = if metrics.is_empty() {
            Vec::new()
        } else {
            catalog::metrics_in(conn, old.id).await?
        };
        for metric in metrics {
            let placements = catalog::metric_placements_in(conn, metric.id).await?;
            uses += placements.len();
            require(uses <= MAX_ENTRIES)?;
            for placement in &placements {
                user.require_folder(placement.folder_id)?;
                if !access.dashboard(placement.dashboard_id) {
                    return Err(StoreError::NotFound.into());
                }
            }
            if changes.metric(&metric, &placements)? {
                impact.affected.push(metric.name.clone());
                if active.iter().any(|m| m.id == metric.id) {
                    impact.stop.push((metric.id, metric.revision));
                }
            }
            impact.metrics.push((metric, placements));
        }
        Ok(impact)
    }

    // A model review has no per-board amounts. Only the metric's own impact
    // review can authorize a changed calculation on its existing boards.
    pub(super) async fn withdraw_metrics(
        &self,
        conn: &mut SqliteConnection,
    ) -> Result<(), AppError> {
        for &(id, revision) in &self.stop {
            catalog::stop_metric_in(conn, id, revision).await?;
        }
        Ok(())
    }
}

struct Changes<'a> {
    old: &'a Model,
    next: &'a ModelDefinition,
}

impl Changes<'_> {
    fn rows(&self) -> bool {
        !self.old.active
            || self.old.definition.row_stamp != self.next.row_stamp
            || self.old.definition.grain != self.next.grain
    }

    // Never orphan a saved key. The administrator can explicitly rebind it,
    // even when its physical output is no longer in the source.
    fn binding(&self, key: &str) -> Result<(&ModelField, &ModelField), AppError> {
        Ok((field(&self.old.definition, key)?, field(self.next, key)?))
    }

    fn question(&self, step: &ModelStep) -> Result<bool, AppError> {
        let mut affected = self.rows();
        match (step.operation, step.field.as_deref()) {
            (Operation::Count, None) => {}
            (Operation::Sum, Some(key)) => {
                let (before, after) = self.binding(key)?;
                require(matches!(after.meaning, Meaning::Quantity | Meaning::Money))?;
                affected |= changed(before, after);
            }
            _ => return Err(AppError::Conflict),
        }
        match (&step.filter_field, &step.filter_value) {
            (None, None) => {}
            (Some(key), Some(_)) => {
                let (before, after) = self.binding(key)?;
                // A saved literal has no independent unit or type to convert from.
                require(before.data_type == after.data_type && before.unit == after.unit)?;
                affected |= changed(before, after);
            }
            _ => return Err(AppError::Conflict),
        }
        Ok(affected)
    }

    fn metric(&self, metric: &Metric, placements: &[MetricPlacement]) -> Result<bool, AppError> {
        let formula = &metric.formula;
        let operands = [
            Some(&formula.gross),
            Some(&formula.returns),
            formula.discounts.as_ref(),
        ];
        let scope = placements.iter().flat_map(|placement| {
            let bindings = &placement.bindings;
            [bindings.branch_field.as_ref(), bindings.date_field.as_ref()]
        });
        let mut affected = self.rows();
        for key in operands.into_iter().chain(scope).flatten() {
            let (before, after) = self.binding(key)?;
            affected |= changed(before, after);
        }
        Ok(affected)
    }
}

fn field<'a>(definition: &'a ModelDefinition, key: &str) -> Result<&'a ModelField, AppError> {
    definition
        .fields
        .iter()
        .find(|field| field.key == key)
        .ok_or(AppError::Conflict)
}

fn changed(before: &ModelField, after: &ModelField) -> bool {
    before.column != after.column
        || before.stamp != after.stamp
        || before.data_type != after.data_type
        || before.meaning != after.meaning
        || before.unit != after.unit
}
