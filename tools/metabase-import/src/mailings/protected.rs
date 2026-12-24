//! Which dashboards depend on a source protected by field permissions. No
//! alert or report is saved on one, so the plan must not promise any.

use std::collections::{BTreeSet, HashSet};

use bi_store::StoreError;
use bi_store::repos::permissions::{self, content};
use sqlx::SqliteConnection;

use crate::plan::{PlannedDashboard, PlannedQuestion};

#[derive(Debug, Default)]
pub(crate) struct Protection {
    /// The databases under field protection.
    sources: HashSet<i64>,
    /// The saved questions in mijhar that depend on one.
    questions: HashSet<i64>,
    /// The dashboards in mijhar that do.
    pub(super) boards: BTreeSet<i64>,
}

impl Protection {
    /// `user` only names whose grants come with the list of sources.
    pub(super) async fn read(conn: &mut SqliteConnection, user: i64) -> Result<Self, StoreError> {
        let sources = permissions::for_user_in(conn, user).await?.field_sources;
        let depending = content::dependencies_in(conn).await?;
        Ok(Self {
            sources: sources.into_keys().collect(),
            questions: depending.questions.into_keys().collect(),
            boards: depending.dashboards.into_keys().collect(),
        })
    }

    /// The same question about a dashboard this run has yet to write: its
    /// filters' queries, its cards, and the saved questions they show.
    pub(super) fn covers(&self, board: &PlannedDashboard, planned: &[PlannedQuestion]) -> bool {
        if self.sources.is_empty() {
            return false;
        }
        let protected = |id: &i64| self.sources.contains(id);
        let mut queries = board
            .input
            .filters
            .iter()
            .filter_map(|f| f.values_query.as_ref());
        queries.any(|query| protected(&query.project_id))
            || board.cards().any(|card| match card.question_id {
                None => card.project_id.as_ref().is_some_and(protected),
                // A placeholder is negative; mijhar's own are answered above.
                Some(id) if id > 0 => self.questions.contains(&id),
                Some(id) => planned.iter().filter(|q| q.id == id).any(|question| {
                    let mut queries = question
                        .filters
                        .iter()
                        .filter_map(|f| f.values_query.as_ref());
                    question.content.project_id.as_ref().is_some_and(protected)
                        || queries.any(|query| protected(&query.project_id))
                }),
            })
    }
}
