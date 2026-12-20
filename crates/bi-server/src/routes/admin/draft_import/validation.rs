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
use crate::routes::admin::{dashboards, questions, tabs};
use crate::routes::input::require;

// Version-specific text fields may be omitted. Explicit null must not
// bypass the same version checks that the portable file goes through.
fn optional_text<'de, D: serde::Deserializer<'de>>(de: D) -> Result<Option<String>, D::Error> {
    String::deserialize(de).map(Some)
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Draft {
    version: u8,
    grid: i64,
    #[serde(
        default,
        deserialize_with = "optional_text",
        skip_serializing_if = "Option::is_none"
    )]
    engine: Option<String>,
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
    #[serde(
        default,
        deserialize_with = "optional_text",
        skip_serializing_if = "Option::is_none"
    )]
    source: Option<String>,
    #[serde(
        default,
        deserialize_with = "optional_text",
        skip_serializing_if = "Option::is_none"
    )]
    engine: Option<String>,
    #[serde(flatten)]
    body: questions::QuestionBody,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Placement {
    dashboard_ref: String,
    question_ref: String,
    tab_id: Option<i64>,
    #[serde(
        default,
        deserialize_with = "optional_text",
        skip_serializing_if = "Option::is_none"
    )]
    tab: Option<String>,
    position: i64,
    width: i64,
    height: i64,
}

#[derive(PartialEq)]
pub(super) struct Binding<'a> {
    pub(super) source: Option<&'a str>,
    pub(super) project_id: i64,
    pub(super) engine: &'a str,
}

fn valid_name(name: &str) -> bool {
    tabs::name_is_valid(name) && name.trim() == name && !name.contains(char::is_control)
}

impl Draft {
    pub(super) fn destinations(&self) -> Result<(i64, Vec<Binding<'_>>), AppError> {
        require(self.grid == COLUMNS && (1..=MAX_CARDS).contains(&self.questions.len()))?;
        require(self.placements.len() == self.questions.len())?;
        let mut targets: Vec<Binding<'_>> = Vec::new();
        for question in &self.questions {
            let source = question.source.as_deref();
            let engine = match (
                self.version,
                self.engine.as_deref(),
                source,
                question.engine.as_deref(),
            ) {
                (1, Some(engine), None, None) => engine,
                (2, None, Some(name), Some(engine)) if valid_name(name) => engine,
                _ => return Err(AppError::InvalidInput),
            };
            let project_id = question.body.project_id;
            let binding = Binding {
                source,
                project_id,
                engine,
            };
            if let Some(previous) = targets
                .iter()
                .find(|b| b.source == source || b.project_id == project_id)
            {
                require(previous == &binding)?;
            } else {
                targets.push(binding);
            }
        }
        Ok((self.dashboard.folder_id, targets))
    }

    pub(super) fn validate(
        self,
        projects: &HashMap<i64, Project>,
    ) -> Result<(DashboardInput, Vec<DraftCard>), AppError> {
        let dashboard = self.dashboard;
        require(not_blank(&dashboard.reference))?;
        let mut places = placements(self.placements, &dashboard.reference, self.version)?;
        check_filters(&dashboard.filters)?;
        let board =
            dashboards::validate(dashboard.title, dashboard.description, dashboard.filters)?;
        let mut cards = Vec::with_capacity(self.questions.len());
        for named in self.questions {
            let place = places
                .remove(&named.reference)
                .ok_or(AppError::InvalidInput)?;
            let project = projects
                .get(&named.body.project_id)
                .ok_or(AppError::InvalidInput)?;
            let kind = SourceKind::from_name(&project.kind).map_err(|_| AppError::InvalidInput)?;
            let (folder, filters, content) = named.body.split();
            require(folder == dashboard.folder_id)?;
            require(
                content.rows_sql.is_none()
                    && content.builder.is_none()
                    && content.visual_config.pivot_levels.is_none(),
            )?;
            check_filters(&filters)?;
            require(filters.iter().all(|filter| board.filters.contains(filter)))?;
            let question = questions::validated_fields(folder, filters, content)?;
            check_sql(&question, kind, &project.db_name)?;
            cards.push(DraftCard {
                question,
                tab: place.tab,
                position: place.position,
                width: place.width,
                height: place.height,
            });
        }
        Ok((board, cards))
    }
}

fn placements(
    items: Vec<Placement>,
    board: &str,
    version: u8,
) -> Result<HashMap<String, Placement>, AppError> {
    let mut places = HashMap::with_capacity(items.len());
    let mut positions = HashSet::with_capacity(items.len());
    let mut tabs = HashSet::new();
    for item in &items {
        if let Some(name) = item.tab.as_deref() {
            require(version == 2 && valid_name(name))?;
            tabs.insert(name);
        }
        require(item.position >= 0 && positions.insert((item.tab.as_deref(), item.position)))?;
    }
    require(tabs.is_empty() || (tabs.len() >= 2 && items.iter().all(|item| item.tab.is_some())))?;
    for item in items {
        require(item.dashboard_ref == board && item.tab_id.is_none())?;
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
                    && filter.depends_on.is_none()
                    && filter.allowed_values.len() <= 100
                    && not_blank(&filter.label)
            }),
    )
}

// Check both the initial dashboard and the SQL with its optional blocks present.
// A required variable can legitimately make the initial render wait for input.
pub(in crate::routes::admin) fn check_sql(
    question: &QuestionInput,
    kind: SourceKind,
    db: &str,
) -> Result<(), AppError> {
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

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::test_support::{self, fixtures};

    #[tokio::test]
    async fn portable_sql_cannot_claim_a_generated_pivot_or_a_board_mapping() {
        let (_dir, state) = test_support::state().await.unwrap();
        let project = fixtures::project(&state.pool, "sales", true).await;
        let mut body = json!({
            "version":1, "grid":24, "engine":"mysql",
            "dashboard":{"ref":"b", "folder_id":1, "title":"Sales", "description":"", "filters":[]},
            "questions":[{
                "ref":"q","folder_id":1,"project_id":project.id,
                "title":"Count","chart_type":"pivot",
                "sql_query":"SELECT 1 AS region, 2 AS channel, 3 AS orders",
                "visual_config":{"x":"region","col_col":"channel","y":["orders"],"click":"off"},
                "filters":[]
            }],
            "placements":[{
                "dashboard_ref":"b","question_ref":"q","position":0,"width":6,"height":2
            }]
        });
        let projects = HashMap::from([(project.id, project)]);
        let validate = |value| {
            serde_json::from_value::<Draft>(value)
                .unwrap()
                .validate(&projects)
        };
        assert!(validate(body.clone()).is_ok());
        for (field, value) in [
            (
                "pivot_levels",
                json!({"children":["city"],"measures":[{"as":"orders","fn":"count"}]}),
            ),
            (
                "board_link",
                json!({"dashboard_id":2,"column":"region","target":"area","filters":[]}),
            ),
        ] {
            let mut changed = body.clone();
            changed["questions"][0]["visual_config"][field] = value;
            assert!(matches!(validate(changed), Err(AppError::InvalidInput)));
        }
        let mut child = fixtures::text_filter("city");
        child.depends_on = Some("region".into());
        body["dashboard"]["filters"] = json!([child]);
        assert!(matches!(validate(body), Err(AppError::InvalidInput)));
    }
}
