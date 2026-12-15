//! Resolve field positions only within the user-selected projection.
use super::{grant::Bound, policy};
use crate::error::AppError;
use crate::routes::admin::{draft_import, questions, widgets::WidgetUpdate};
use crate::routes::input::require;
use bi_engine::source::SourceKind;
use bi_store::json_fields::VisualConfig;
use bi_store::models::ChartType;
use bi_store::repos::assistant::{Field, Operation};
use bi_store::repos::draft_import::{DraftCard, MAX_CARDS};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Proposal {
    version: u8,
    link: String,
    questions: Vec<Question>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Question {
    metric: usize,
    dimension: Option<usize>,
    chart_type: ChartType,
}

impl Bound {
    fn field(&self, id: usize, is_dimension: bool) -> Result<&Field, AppError> {
        self.scope
            .fields
            .get(id)
            .and_then(|&pos| self.policy.fields.get(pos))
            .filter(|f| policy::dimension(f.operation) == is_dimension)
            .ok_or(AppError::InvalidInput)
    }

    pub(super) fn cards(&self, draft: &Proposal) -> Result<Vec<DraftCard>, AppError> {
        if draft.link != self.scope.link {
            return Err(AppError::Forbidden);
        }
        require(draft.version == 3 && (1..=MAX_CARDS).contains(&draft.questions.len()))?;
        let kind = SourceKind::from_name(&self.db.kind).map_err(|_| AppError::InvalidInput)?;
        draft
            .questions
            .iter()
            .enumerate()
            .map(|(i, q)| self.card(kind, i, q))
            .collect()
    }

    fn card(&self, kind: SourceKind, i: usize, q: &Question) -> Result<DraftCard, AppError> {
        let metric = self.field(q.metric, false)?;
        let dimension = q.dimension.map(|id| self.field(id, true)).transpose()?;
        require(match dimension {
            None => q.chart_type == ChartType::Kpi,
            Some(_) => matches!(
                q.chart_type,
                ChartType::Bar | ChartType::Line | ChartType::Pie
            ),
        })?;
        let title = match dimension {
            Some(d) => format!("{} · {}", metric.label, d.label),
            None => metric.label.to_owned(),
        };
        let sql_query = query(kind, &self.policy.table, metric, dimension)?;
        let content = WidgetUpdate {
            title,
            chart_type: q.chart_type,
            sql_query,
            visual_config: VisualConfig::default(),
            position: 0,
            width: 12,
            height: 2,
            project_id: Some(self.db.id),
            tab_id: None,
            body: None,
            rows_sql: None,
            builder: None,
        };
        let question = questions::validated_fields(self.policy.folder_id, Vec::new(), content)?;
        draft_import::check_sql(&question, kind, &self.db.db_name)?;
        Ok(DraftCard {
            question,
            tab: None,
            position: i as i64,
            width: 12,
            height: 2,
        })
    }
}

fn query(
    kind: SourceKind,
    table: &str,
    metric: &Field,
    dimension: Option<&Field>,
) -> Result<String, AppError> {
    let quote = |id: &str| match kind {
        SourceKind::Postgres => format!("\"{id}\""),
        SourceKind::MySql | SourceKind::Sqlite => format!("`{id}`"),
    };
    let aggregate = match metric.operation {
        Operation::Sum => "SUM",
        Operation::Average => "AVG",
        Operation::Count => "COUNT",
        _ => return Err(AppError::InvalidInput),
    };
    let value = format!(
        "{aggregate}({}) AS total FROM {}",
        quote(&metric.column),
        quote(table)
    );
    let Some(d) = dimension else {
        return Ok(format!("SELECT {value}"));
    };
    let column = quote(&d.column);
    let bucket = match (d.operation, kind) {
        (Operation::Group, _) => column,
        (Operation::Month, SourceKind::MySql) => format!("DATE_FORMAT({column}, '%Y-%m')"),
        (Operation::Month, SourceKind::Postgres) => format!("TO_CHAR({column}, 'YYYY-MM')"),
        (Operation::Month, SourceKind::Sqlite) => format!("strftime('%Y-%m', {column})"),
        _ => return Err(AppError::InvalidInput),
    };
    Ok(format!(
        "SELECT {bucket} AS bucket, {value} GROUP BY 1 ORDER BY 1"
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_generated_template_passes_its_engine_guard() {
        let field = |column: &str, operation| Field {
            column: column.to_owned(),
            label: "Shared".to_owned(),
            operation,
        };
        for (kind, month) in [
            (SourceKind::Postgres, "TO_CHAR"),
            (SourceKind::MySql, "DATE_FORMAT"),
            (SourceKind::Sqlite, "strftime"),
        ] {
            for op in [Operation::Sum, Operation::Average, Operation::Count] {
                let metric = field("total amount", op);
                for dim in [
                    None,
                    Some(field("group", Operation::Group)),
                    Some(field("date", Operation::Month)),
                ] {
                    let sql = query(kind, "order", &metric, dim.as_ref()).unwrap();
                    assert_eq!(
                        sql.contains(month),
                        dim.is_some_and(|f| f.operation == Operation::Month)
                    );
                    bi_engine::guard::check_for(&sql, "main", kind).unwrap();
                }
            }
        }
    }
}
