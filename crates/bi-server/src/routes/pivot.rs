//! Compile a direct pivot only after the authoring grant and project have
//! been resolved. The saved query and the editor use the same schema checks.

mod schema;
#[cfg(test)]
mod tests;

use bi_engine::EngineError;
use bi_engine::explorer::{self, Catalog};
use bi_engine::source::{ProjectSource, SourceKind};
use bi_store::builder::{self, BuilderDef};
use bi_store::json_fields::{DashboardFilter, VisualConfig};
use bi_store::models::{ChartType, Project};
use bi_store::widget_rules::visual_config_fits;

use super::input::require;
use crate::auth::BrowserAccess;
use crate::error::AppError;
use crate::state::AppState;
use crate::{query, rbac};

/// The caller has checked the source and locks, and commits at the writer's revision.
pub(crate) async fn written(
    state: &AppState,
    project: &Project,
    def: &BuilderDef,
    visual: &VisualConfig,
) -> Result<String, AppError> {
    let source = query::runnable_source(state, project)?;
    validate(&source, def, visual)?;
    let catalog = explorer::schema(&state.sources, &state.limiter, &source).await?;
    generate(def, visual, &catalog)
}

pub(super) async fn preview_sql(
    state: &AppState,
    access: &BrowserAccess,
    source: &ProjectSource,
    def: &BuilderDef,
    visual: &VisualConfig,
    filters: &[DashboardFilter],
) -> Result<String, AppError> {
    validate(source, def, visual)?;
    require(schema::bindings_fit(def, filters))?;
    let catalog = explorer::schema_unless_down_checked(
        &state.sources,
        &state.limiter,
        source,
        source.query_timeout,
        access.recheck(&state.pool),
    )
    .await;
    // A revocation during discovery must take priority even over schema errors.
    access.recheck(&state.pool).await?;
    let catalog = catalog?.ok_or(EngineError::SourceUnavailable)?;
    generate(def, visual, &catalog)
}

fn validate(
    source: &ProjectSource,
    def: &BuilderDef,
    visual: &VisualConfig,
) -> Result<(), AppError> {
    if source.kind != SourceKind::MySql {
        return Err(EngineError::SourceKindUnsupported.into());
    }
    require(
        visual.pivot_levels.is_some()
            && visual_config_fits(ChartType::Pivot, visual)
            && def.source.is_none()
            && def.joins.is_empty()
            && rbac::structured(def)
            && builder::validate(def).is_ok(),
    )
}

fn generate(
    def: &BuilderDef,
    visual: &VisualConfig,
    catalog: &Catalog,
) -> Result<String, AppError> {
    require(schema::fits(def, catalog))?;
    builder::generate_pivot_sql(def, visual).map_err(|_| AppError::InvalidInput)
}
