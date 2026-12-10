//! The counts behind the filter menus: how many runs each value of a filter
//! has under the other filters.

use sqlx::{FromRow, QueryBuilder, Sqlite, SqliteConnection};

use super::filter::{LogFilter, Part, push_list};
use crate::error::StoreError;
use crate::models::{QuerySource, QueryStatus};

/// Runs of one person; `id` 0 stands for the users since deleted.
#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct UserRuns {
    pub id: i64,
    pub name: Option<String>,
    pub email: Option<String>,
    pub runs: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, FromRow)]
pub struct DatabaseRuns {
    pub id: i64,
    pub name: String,
    pub runs: i64,
}

#[derive(Debug, Clone)]
pub struct Facets {
    /// Values with no run are left out of each list.
    pub statuses: Vec<(QueryStatus, i64)>,
    pub sources: Vec<(QuerySource, i64)>,
    /// Most runs first, the deleted users last.
    pub users: Vec<UserRuns>,
    pub databases: Vec<DatabaseRuns>,
}

pub(super) async fn read(
    conn: &mut SqliteConnection,
    filter: &LogFilter,
) -> Result<Facets, StoreError> {
    let mut statuses = QueryBuilder::new("");
    push_statuses(&mut statuses, filter);
    let mut sources = QueryBuilder::new("");
    push_sources(&mut sources, filter);
    let mut users = QueryBuilder::new("");
    push_users(&mut users, filter);
    let mut databases = QueryBuilder::new("");
    push_databases(&mut databases, filter);
    Ok(Facets {
        statuses: statuses.build_query_as().fetch_all(&mut *conn).await?,
        sources: sources.build_query_as().fetch_all(&mut *conn).await?,
        users: users.build_query_as().fetch_all(&mut *conn).await?,
        databases: databases.build_query_as().fetch_all(&mut *conn).await?,
    })
}

// The `+` in each `GROUP BY` stops SQLite from walking a whole index to get
// the groups in order, and keeps it on the period.
pub(super) fn push_statuses(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter) {
    query.push("SELECT l.status, COUNT(*) FROM query_logs l");
    filter.push(query, Some(Part::Status));
    query.push(" GROUP BY +l.status");
}

pub(super) fn push_sources(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter) {
    query.push("SELECT l.source, COUNT(*) FROM query_logs l");
    filter.push(query, Some(Part::Source));
    query.push(" GROUP BY +l.source");
}

/// A run without a user counts for the deleted users, unless nobody signed in
/// made it: that one is in no list.
pub(super) fn push_users(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter) {
    query.push(
        "SELECT c.who AS id, u.name, u.email, c.runs FROM \
         (SELECT COALESCE(l.user_id, ",
    );
    let nobody = QuerySource::WITHOUT_USER.into_iter();
    push_list(query, "IIF(l.source IN ", nobody);
    query.push(", NULL, 0)) AS who, COUNT(*) AS runs FROM query_logs l");
    filter.push(query, Some(Part::User));
    query.push(
        " GROUP BY who) c LEFT JOIN users u ON u.id = c.who WHERE c.who IS NOT NULL \
         ORDER BY c.who = 0, c.runs DESC, c.who",
    );
}

pub(super) fn push_databases(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter) {
    query.push(
        "SELECT p.id, p.name, c.runs FROM \
         (SELECT l.project_id AS id, COUNT(*) AS runs FROM query_logs l",
    );
    filter.push(query, Some(Part::Project));
    query.push(
        " GROUP BY +l.project_id) c CROSS JOIN projects p ON p.id = c.id \
         ORDER BY c.runs DESC, p.id",
    );
}
