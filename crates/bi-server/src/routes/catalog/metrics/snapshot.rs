use bi_store::StoreError;
use bi_store::json_fields::DashboardFilter;
use bi_store::models::Project;
use bi_store::repos::catalog::{self, Metric, MetricPlacement, Model};
use bi_store::repos::{dashboards, locks, projects, questions};
use sqlx::SqliteConnection;
use sqlx::types::chrono::NaiveDateTime;

use super::{MetricDraft, source};
use crate::auth::BrowserAccess;
use crate::dates::UtcOffset;
use crate::error::AppError;
use crate::query::cache;
use crate::query::filters::{self, FilterValues};
use crate::routes::input::require;
use crate::state::AppState;

pub(super) struct Snapshot {
    pub(super) model: Model,
    folder_id: i64,
    pub(super) previous: Option<Metric>,
    pub(super) placements: Vec<MetricPlacement>,
    pub(super) stamp: [u8; 32],
}

impl Snapshot {
    pub(super) async fn resolve(
        &self,
        state: &AppState,
        browser: &BrowserAccess,
    ) -> Result<source::Source, AppError> {
        source::for_author(
            state,
            browser,
            self.model.question_id,
            self.model.project_id,
            self.folder_id,
        )
        .await
    }

    pub(super) async fn read(
        conn: &mut SqliteConnection,
        draft: &MetricDraft,
        now: NaiveDateTime,
        offset: UtcOffset,
    ) -> Result<Self, AppError> {
        let model = catalog::model(&mut *conn, draft.model_id).await?;
        let question = questions::get(&mut *conn, model.question_id).await?;
        let project = projects::get(&mut *conn, model.project_id).await?;
        if !model.active || !project.is_active || question.project_id != project.id {
            return Err(AppError::Conflict);
        }
        let (stored, active, placements) = match draft.id {
            None => (None, false, vec![]),
            Some(id) => {
                let (metric, active) = previous(conn, id, draft).await?;
                let placements = catalog::metric_placements_in(conn, id)
                    .await
                    .map_err(|_| AppError::Conflict)?;
                (Some(metric), active, placements)
            }
        };
        let mut stamp = cache::definition(
            &project,
            (
                &model,
                question.folder_id,
                question.title,
                question.builder,
                question.filters,
                project.query_timeout_ms,
                &stored,
                active,
            ),
        )?;
        // Placements are ordered by board then widget, including trash.
        // Hash one board at a time instead of retaining hundreds of filter lists.
        let mut last = None;
        for item in &placements {
            if item.trashed {
                return Err(AppError::Conflict);
            }
            if last != Some(item.dashboard_id) {
                let board = board_stamp(conn, item.dashboard_id, &project, now, offset)
                    .await
                    .map_err(|_| AppError::Conflict)?;
                stamp = cache::definition(&project, (stamp, board))?;
                last = Some(item.dashboard_id);
            }
            stamp = cache::definition(&project, (stamp, item))?;
        }
        Ok(Self {
            model,
            folder_id: question.folder_id,
            previous: stored.filter(|_| active),
            placements,
            stamp,
        })
    }
}

async fn previous(
    conn: &mut SqliteConnection,
    id: i64,
    draft: &MetricDraft,
) -> Result<(Metric, bool), AppError> {
    let (metric, active) = match catalog::metric_in(conn, id).await {
        Ok(metric) => (metric, true),
        Err(StoreError::NotFound) => {
            // A withdrawn definition can be reviewed for explicit reapproval,
            // but must never run as the published side of the comparison.
            let stopped = catalog::metrics_for_review_in(conn, draft.model_id)
                .await?
                .into_iter()
                .find(|metric| metric.id == id)
                .ok_or(AppError::Conflict)?;
            (stopped, false)
        }
        Err(error) => return Err(error.into()),
    };
    if metric.model_id != draft.model_id || metric.revision != draft.revision {
        return Err(AppError::Conflict);
    }
    require(metric.formula.unit == draft.formula.unit)?;
    Ok((metric, active))
}

async fn board_stamp(
    conn: &mut SqliteConnection,
    id: i64,
    project: &Project,
    now: NaiveDateTime,
    offset: UtcOffset,
) -> Result<[u8; 32], AppError> {
    let board = dashboards::get(&mut *conn, id).await?;
    if locks::of_dashboard_in(conn, id).await?.has_pins() {
        return Err(AppError::Conflict);
    }
    let values = defaults(&board.filters, now, offset)?;
    let mut stamp = cache::definition(project, (id, &board.filters, values))?;
    for filter in &board.filters {
        if let Some(query) = &filter.values_query {
            let database = projects::get(&mut *conn, query.project_id).await?;
            stamp = cache::definition(&database, (stamp, database.is_active))?;
        }
    }
    Ok(stamp)
}

pub(super) fn defaults(
    defined: &[DashboardFilter],
    now: NaiveDateTime,
    offset: UtcOffset,
) -> Result<FilterValues, AppError> {
    require(filters::names_are_valid(defined) && filters::values_queries_are_valid(defined))?;
    let mut values = FilterValues::new();
    for filter in defined {
        if !filter.default_values.is_empty() {
            require(filter.accepts_defaults(&filter.default_values))?;
            values.insert(filter.name.clone(), filter.default_values.clone());
        }
    }
    let resolved = filters::resolve_relative(defined, &values, now, offset)?;
    filters::variables(defined, &resolved)?;
    Ok(resolved)
}
