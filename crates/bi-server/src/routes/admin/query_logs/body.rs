//! A run, its user, database and card, as the log routes write them.

use bi_store::models::{ChartType, QuerySource, QueryStatus};
use bi_store::repos::query_logs::{CardRef, DatabaseRef, Run, Tick};
use serde::Serialize;

use crate::dates::timestamp;

/// One tick of a run strip: id, time, status and duration.
pub type TickBody = (i64, String, QueryStatus, i64);

pub fn tick(tick: Tick) -> TickBody {
    let at = timestamp(tick.created_at);
    (tick.id, at, tick.status, tick.duration_ms)
}

#[derive(Debug, Serialize)]
pub struct UserBody {
    id: i64,
    name: String,
    email: String,
}

/// A database; `project` is its name in this API.
#[derive(Debug, Serialize)]
pub struct DatabaseBody {
    id: i64,
    name: String,
    query_timeout_ms: i64,
}

impl From<DatabaseRef> for DatabaseBody {
    fn from(database: DatabaseRef) -> Self {
        Self {
            id: database.project_id,
            name: database.project_name,
            query_timeout_ms: database.query_timeout_ms,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct CardBody {
    id: i64,
    title: String,
    chart_type: ChartType,
    dashboard_id: i64,
    dashboard_title: String,
    folder_name: String,
    updated_at: String,
}

impl From<CardRef> for CardBody {
    fn from(card: CardRef) -> Self {
        Self {
            id: card.id,
            title: card.title,
            chart_type: card.chart_type,
            dashboard_id: card.dashboard_id,
            dashboard_title: card.dashboard_title,
            folder_name: card.folder_name,
            updated_at: timestamp(card.updated_at),
        }
    }
}

#[derive(Debug, Serialize)]
pub struct RunBody {
    id: i64,
    created_at: String,
    status: QueryStatus,
    error_code: Option<String>,
    source: QuerySource,
    duration_ms: i64,
    row_count: i64,
    user: Option<UserBody>,
    project: DatabaseBody,
    card: Option<CardBody>,
}

impl From<Run> for RunBody {
    fn from(run: Run) -> Self {
        let user = run.user_id.zip(run.user_name).zip(run.user_email);
        Self {
            id: run.id,
            created_at: timestamp(run.created_at),
            status: run.status,
            error_code: run.error_code,
            source: run.source,
            duration_ms: run.duration_ms,
            row_count: run.row_count,
            user: user.map(|((id, name), email)| UserBody { id, name, email }),
            project: run.database.into(),
            card: run.card.card().map(Into::into),
        }
    }
}
