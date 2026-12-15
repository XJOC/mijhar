use bi_store::StoreError;
use bi_store::models::{ChartType, Dashboard, Question};
use bi_store::repos::edit_reviews::{self, Placement};
use bi_store::repos::{dashboards, locks, questions};
use bi_store::widget_rules::visual_config_fits;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::SqliteConnection;

use crate::auth::hex;
use crate::error::AppError;
use crate::rbac::locks::{edit_lock, question_lock, require_unlocked};
use crate::routes::build::BuildUser;

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Edit {
    pub question_id: i64,
    pub dashboard_id: i64,
    draft: Proposal,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Proposal {
    version: u8,
    question: QuestionEdit,
    dashboard: DashboardEdit,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct QuestionEdit {
    title: String,
    chart_type: ChartType,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct DashboardEdit {
    description: String,
}

#[derive(Serialize)]
pub(super) struct Comparison {
    pub title: String,
    pub chart_type: ChartType,
    pub dashboard_title: String,
    pub description: String,
    dashboards: Vec<VisibleBoard>,
    hidden_dashboards: usize,
    trashed_dashboards: usize,
}

#[derive(Serialize)]
struct VisibleBoard {
    id: i64,
    title: String,
}

pub(super) struct Review {
    pub before: Comparison,
    pub state_hash: String,
    pub cards: Vec<i64>,
    pub valid: bool,
}

pub(super) fn digest(value: &impl Serialize) -> Result<String, AppError> {
    let bytes =
        serde_json::to_vec(value).map_err(|_| AppError::Internal("edit review encoding"))?;
    Ok(hex::encode(&Sha256::digest(bytes)))
}

fn valid_text(value: &str, limit: usize) -> bool {
    !value.is_empty()
        && value == value.trim()
        && value.chars().count() <= limit
        && !value.chars().any(char::is_control)
}

impl Edit {
    pub fn question_change(&self, before: &Comparison) -> Option<(i64, &str, ChartType)> {
        let after = &self.draft.question;
        (before.title != after.title || before.chart_type != after.chart_type).then_some((
            self.question_id,
            &after.title,
            after.chart_type,
        ))
    }

    pub fn dashboard_change(&self, before: &Comparison) -> Option<(i64, &str)> {
        let description = self.draft.dashboard.description.as_str();
        (before.description != description).then_some((self.dashboard_id, description))
    }

    pub async fn review(
        &self,
        conn: &mut SqliteConnection,
        user: &BuildUser,
    ) -> Result<Review, AppError> {
        let q = questions::get(&mut *conn, self.question_id).await?;
        require_build(user, q.folder_id)?;
        let d = dashboards::get(&mut *conn, self.dashboard_id).await?;
        require_build(user, d.folder_id)?;
        let role = user.user.role;
        if !user.is_admin() {
            let question = locks::of_question(&mut *conn, q.id).await?;
            let board = locks::of_dashboard_in(conn, d.id).await?;
            require_unlocked(
                question_lock(role, &question).is_some() || edit_lock(role, &board).is_some(),
            )?;
        }
        let rows = edit_reviews::placements(conn, q.id).await?;
        if !rows.iter().any(|row| row.dashboard_id == d.id) {
            return Err(AppError::Conflict);
        }

        let question = &self.draft.question;
        let valid = self.draft.version == 1
            && valid_text(&question.title, 120)
            && valid_text(&self.draft.dashboard.description, 240)
            && !question.chart_type.is_text()
            && visual_config_fits(question.chart_type, &q.visual_config);
        comparison(user, q, d, rows, valid)
    }
}

fn require_build(user: &BuildUser, folder: i64) -> Result<(), AppError> {
    if !user.access().sees(folder) {
        return Err(StoreError::NotFound.into());
    }
    user.require_folder(folder)
}

fn comparison(
    user: &BuildUser,
    q: Question,
    d: Dashboard,
    rows: Vec<Placement>,
    valid: bool,
) -> Result<Review, AppError> {
    // The content is part of the private fingerprint, including changes
    // within the same second. Neither SQL nor filter values leave this call.
    let mut before = Comparison {
        title: q.title,
        chart_type: q.chart_type,
        dashboard_title: d.title,
        description: d.description,
        dashboards: Vec::new(),
        hidden_dashboards: 0,
        trashed_dashboards: 0,
    };
    let mut last = None;
    for row in &rows {
        if last == Some(row.dashboard_id) {
            continue;
        }
        last = Some(row.dashboard_id);
        if row.trashed {
            before.trashed_dashboards += 1;
        } else if user.access().sees(row.folder_id) {
            before.dashboards.push(VisibleBoard {
                id: row.dashboard_id,
                title: row.title.clone(),
            });
        } else {
            before.hidden_dashboards += 1;
        }
    }
    let state_hash = digest(&(
        &before,
        &rows,
        q.folder_id,
        q.project_id,
        q.sql_query,
        q.builder,
        q.rows_sql,
        q.visual_config,
        q.filters,
        q.updated_at.to_string(),
        d.folder_id,
        d.filters,
        d.updated_at.to_string(),
    ))?;
    Ok(Review {
        before,
        valid,
        state_hash,
        cards: rows.into_iter().map(|row| row.widget_id).collect(),
    })
}
