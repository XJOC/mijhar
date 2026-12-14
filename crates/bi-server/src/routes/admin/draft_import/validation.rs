use std::collections::{HashMap, HashSet};

use bi_engine::EngineError;
use bi_engine::source::SourceKind;
use bi_engine::template::{self, VarKind};
use bi_store::json_fields::DashboardFilter;
use bi_store::models::Project;
use bi_store::repos::dashboards::DashboardInput;
use bi_store::repos::draft_import::{DraftCard, MAX_CARDS};
use bi_store::repos::questions::QuestionInput;
use bi_store::widget_rules::{COLUMNS, HEIGHTS, WIDTHS, not_blank};
use serde::{Deserialize, Serialize};

use crate::error::AppError;
use crate::query::filters::without_values;
use crate::routes::admin::{dashboards, questions};
use crate::routes::input::require;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Draft {
    version: u8,
    grid: i64,
    pub(super) engine: String,
    dashboard: Dashboard,
    questions: Vec<Question>,
    placements: Vec<Placement>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Dashboard {
    #[serde(rename = "ref")]
    reference: String,
    folder_id: i64,
    title: String,
    description: String,
    filters: Vec<DashboardFilter>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Question {
    #[serde(rename = "ref")]
    reference: String,
    #[serde(flatten)]
    body: questions::QuestionBody,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Placement {
    dashboard_ref: String,
    question_ref: String,
    tab_id: Option<i64>,
    position: i64,
    width: i64,
    height: i64,
}

impl Draft {
    pub(super) fn destination(&self) -> Result<(i64, i64), AppError> {
        require(self.version == 1 && self.grid == COLUMNS)?;
        require((1..=MAX_CARDS).contains(&self.questions.len()))?;
        require(self.placements.len() == self.questions.len())?;
        let first = self.questions.first().ok_or(AppError::InvalidInput)?;
        Ok((self.dashboard.folder_id, first.body.project_id))
    }

    pub(super) fn validate(
        self,
        project: &Project,
    ) -> Result<(DashboardInput, Vec<DraftCard>), AppError> {
        let kind = SourceKind::from_name(&project.kind).map_err(|_| AppError::InvalidInput)?;
        let dashboard = self.dashboard;
        require(not_blank(&dashboard.reference))?;
        let mut places = placements(self.placements, &dashboard.reference)?;
        check_filters(&dashboard.filters)?;
        let board =
            dashboards::validate(dashboard.title, dashboard.description, dashboard.filters)?;
        let mut cards = Vec::with_capacity(self.questions.len());
        for named in self.questions {
            let place = places
                .remove(&named.reference)
                .ok_or(AppError::InvalidInput)?;
            let (folder, filters, content) = named.body.split();
            require(folder == dashboard.folder_id && content.project_id == Some(project.id))?;
            require(content.rows_sql.is_none() && content.builder.is_none())?;
            check_filters(&filters)?;
            require(filters.iter().all(|filter| board.filters.contains(filter)))?;
            let question = questions::validated_fields(folder, filters, content)?;
            check_sql(&question, kind, &project.db_name)?;
            cards.push(DraftCard {
                question,
                position: place.position,
                width: place.width,
                height: place.height,
            });
        }
        Ok((board, cards))
    }
}

fn placements(items: Vec<Placement>, board: &str) -> Result<HashMap<String, Placement>, AppError> {
    let mut places = HashMap::with_capacity(items.len());
    let mut positions = HashSet::with_capacity(items.len());
    for item in items {
        require(item.dashboard_ref == board && item.tab_id.is_none())?;
        require(item.position >= 0 && positions.insert(item.position))?;
        require(WIDTHS.contains(&item.width) && HEIGHTS.contains(&item.height))?;
        require(not_blank(&item.question_ref) && item.question_ref != board)?;
        require(places.insert(item.question_ref.clone(), item).is_none())?;
    }
    Ok(places)
}

fn check_filters(filters: &[DashboardFilter]) -> Result<(), AppError> {
    require(
        filters.len() <= 24
            && filters.iter().all(|filter| {
                filter.values_query.is_none()
                    && filter.allowed_values.len() <= 100
                    && not_blank(&filter.label)
            }),
    )
}

// Check both the initial dashboard and the SQL with its optional blocks present.
// A required variable can legitimately make the initial render wait for input.
fn check_sql(question: &QuestionInput, kind: SourceKind, db: &str) -> Result<(), AppError> {
    let mut vars: Vec<_> = without_values(&question.filters).collect();
    let check =
        |sql: &str| bi_engine::guard::check_for(sql, db, kind).map_err(|_| AppError::InvalidInput);
    match template::render_for(&question.sql_query, &vars, kind) {
        Ok(rendered) => check(&rendered.sql)?,
        Err(EngineError::TemplateMissingValue) => (),
        Err(_) => return Err(AppError::InvalidInput),
    }
    if !vars.is_empty() {
        let date = ["2000-01-01".to_owned()];
        let value = ["1".to_owned()];
        for var in &mut vars {
            var.values = if var.kind == VarKind::Date {
                &date
            } else {
                &value
            };
        }
        let rendered = template::render_for(&question.sql_query, &vars, kind)
            .map_err(|_| AppError::InvalidInput)?;
        check(&rendered.sql)?;
    }
    Ok(())
}
