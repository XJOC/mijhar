use bi_store::StoreError;
use bi_store::models::{ChartType, Dashboard, Question};
use bi_store::repos::edit_reviews::{self, Placement};
use bi_store::repos::{dashboards, locks, questions};
use bi_store::repos::{folders, permissions::content};
use bi_store::widget_rules::visual_config_fits;
use futures_util::TryStreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::SqliteConnection;
use std::collections::BTreeSet;

use crate::auth::hex;
use crate::error::AppError;
use crate::rbac;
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
        let deps = content::dependencies_in(conn).await?;
        let mut audience = Audience::default();
        audience.add(q.folder_id, deps.questions.get(&q.id))?;
        let mut last = None;
        for row in &rows {
            if last != Some(row.dashboard_id) {
                audience.add(row.folder_id, deps.dashboards.get(&row.dashboard_id))?;
                last = Some(row.dashboard_id);
            }
        }
        let rights = audience.check(conn, user).await?;
        let mut review = comparison(user, q, d, rows, valid)?;
        review.state_hash = digest(&(review.state_hash, rights, revision(conn).await?))?;
        Ok(review)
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

pub(in crate::routes::admin) async fn revision(
    conn: &mut SqliteConnection,
) -> Result<i64, AppError> {
    Ok(
        sqlx::query_scalar("SELECT write_revision FROM field_state WHERE id=1")
            .fetch_one(conn)
            .await
            .map_err(StoreError::from)?,
    )
}

// Keep each folder paired with its own sources. Viewers of another placement
// need no grant for a filter that exists only on this dashboard.
#[derive(Default)]
pub(in crate::routes::admin) struct Audience(BTreeSet<(i64, i64)>);

impl Audience {
    pub(in crate::routes::admin) fn add(
        &mut self,
        folder: i64,
        sources: Option<&BTreeSet<i64>>,
    ) -> Result<(), AppError> {
        if let Some(ids) = sources {
            if ids.is_empty() {
                return Err(AppError::Forbidden);
            }
            // Bounded by the store's dependency map or the draft card limit.
            self.0.extend(ids.iter().map(|&id| (folder, id)));
        }
        Ok(())
    }

    pub(in crate::routes::admin) async fn check(
        &self,
        conn: &mut SqliteConnection,
        user: &BuildUser,
    ) -> Result<Option<String>, AppError> {
        if self.0.is_empty() {
            return Ok(None);
        }
        if self.0.iter().any(|&(_, id)| !user.uses(id)) {
            return Err(AppError::Forbidden);
        }
        let tree = folders::tree(&mut *conn).await?;
        let mut hash = digest(&(user.user.role_id, &self.0))?;
        // Stream identities and effective grants instead of retaining a list
        // of every viewer of every placement.
        let mut pairs = self.0.iter();
        loop {
            let batch: Vec<_> = pairs
                .by_ref()
                .take(64)
                .map(|&(folder, id)| (folder, id, rbac::grants_that_show(&tree, folder)))
                .collect();
            if batch.is_empty() {
                break;
            }
            if batch.iter().any(|(_, _, path)| path.is_empty()) {
                return Err(AppError::Forbidden);
            }
            let input = serde_json::to_string(&batch)
                .map_err(|_| AppError::Internal("audience encoding"))?;
            let mut rows = sqlx::query_as::<_, Viewer>(VIEWERS)
                .bind(input)
                .fetch(&mut *conn);
            while let Some(v) = rows.try_next().await.map_err(StoreError::from)? {
                if !v.ready {
                    return Err(AppError::Forbidden);
                }
                if !rbac::sees_holding(v.role, v.build.is_some()) {
                    continue;
                }
                if !rbac::is_admin(v.role) && (!v.full || !matches!(v.level, Some(0 | 1))) {
                    return Err(AppError::Forbidden);
                }
                hash = digest(&(
                    hash,
                    v.folder,
                    v.project,
                    v.source_revision,
                    v.id,
                    v.role_id,
                    rbac::is_admin(v.role),
                    v.build,
                    v.level,
                ))?;
            }
        }
        Ok(Some(hash))
    }
}

#[derive(sqlx::FromRow)]
struct Viewer {
    folder: i64,
    project: i64,
    source_revision: Option<i64>,
    id: i64,
    role_id: i64,
    role: bi_store::models::Role,
    build: Option<bool>,
    level: Option<i64>,
    ready: bool,
    full: bool,
}

const VIEWERS: &str = "
WITH targets AS (
    SELECT json_extract(value,'$[0]') AS folder, json_extract(value,'$[1]') AS project,
           json_extract(value,'$[2]') AS path FROM json_each(?)
)
SELECT t.folder, t.project, f.source_revision, u.id, u.role_id, u.role,
       (SELECT max(r.can_build) FROM role_folders r
        WHERE r.role_id=u.role_id AND r.folder_id IN (SELECT value FROM json_each(t.path))) AS build,
       p.builder_only AS level, (f.suspended IS 0 AND f.source_revision>0 AND d.is_active IS 1) AS ready,
       (s.mode IS 'all' AND s.selection_json IS NULL) AS full
FROM targets t CROSS JOIN user_accounts u
LEFT JOIN projects d ON d.id=t.project
LEFT JOIN field_sources f ON f.project_id=t.project
LEFT JOIN role_projects p ON p.project_id=t.project AND p.role_id=u.role_id
LEFT JOIN role_field_scopes s ON s.project_id=t.project AND s.role_id=u.role_id
WHERE u.is_active ORDER BY t.folder,t.project,u.id";
