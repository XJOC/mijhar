//! Which runs a request is about, and the group each one belongs to. Every
//! read of the log builds its `WHERE` here, so a filter means one thing.

use std::fmt;

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{QueryBuilder, Sqlite};

use crate::models::{QuerySource, QueryStatus};

/// The groups of runs that have no card, one per database. Runs of these
/// sources keep to their own; any other source without a card is a run whose
/// card is gone (or a filter's list of values, which never had one).
const OWN_GROUP: [(QuerySource, &str); 4] = [
    (QuerySource::Explorer, "explorer"),
    (QuerySource::Export, "export"),
    (QuerySource::Editor, "editor"),
    (QuerySource::Question, "question"),
];
const CARD_PREFIX: &str = "w";
const DELETED_PREFIX: &str = "deleted";

/// The group of a run as SQL, over `query_logs l`. It writes what
/// `GroupKey` prints.
pub(super) const GROUP_KEY: &str = "CASE WHEN l.widget_id IS NOT NULL THEN 'w' || l.widget_id \
     WHEN l.source IN ('explorer', 'export', 'editor', 'question') \
     THEN l.source || ':' || l.project_id \
     ELSE 'deleted:' || l.project_id END";

/// What one group holds: a card's runs, or the runs of one database that have
/// no card.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GroupKey {
    Card(i64),
    /// Table browsing, table exports, editor previews and runs of saved
    /// questions from their own page, by database.
    Own(QuerySource, i64),
    Deleted(i64),
}

impl GroupKey {
    pub fn parse(text: &str) -> Option<Self> {
        if let Some(id) = text.strip_prefix(CARD_PREFIX) {
            return id.parse().ok().map(Self::Card);
        }
        let (prefix, id) = text.split_once(':')?;
        let id = id.parse().ok()?;
        if prefix == DELETED_PREFIX {
            return Some(Self::Deleted(id));
        }
        OWN_GROUP
            .iter()
            .find(|(_, name)| *name == prefix)
            .map(|(source, _)| Self::Own(*source, id))
    }

    /// The group of a run, as the SQL above names it.
    pub(super) fn of(widget_id: Option<i64>, source: QuerySource, project_id: i64) -> Self {
        match widget_id {
            Some(id) => Self::Card(id),
            None if OWN_GROUP.iter().any(|(own, _)| *own == source) => {
                Self::Own(source, project_id)
            }
            None => Self::Deleted(project_id),
        }
    }

    /// The source a group without a card is named after; `None` for a card,
    /// whose runs come from many.
    pub fn source(self) -> Option<QuerySource> {
        match self {
            Self::Card(_) => None,
            Self::Own(source, _) => Some(source),
            Self::Deleted(_) => Some(QuerySource::Dashboard),
        }
    }

    /// Adds `AND` this group's runs. The conditions name the column each
    /// index starts with, so the group is found without a scan; the `+`
    /// keeps SQLite from picking the card index for "no card".
    pub(super) fn push(self, query: &mut QueryBuilder<Sqlite>) {
        let (source, project_id) = match self {
            Self::Card(id) => {
                query.push(" AND l.widget_id = ").push_bind(id);
                return;
            }
            Self::Own(source, project_id) => (Some(source), project_id),
            Self::Deleted(project_id) => (None, project_id),
        };
        query.push(" AND +l.widget_id IS NULL AND l.project_id = ");
        query.push_bind(project_id);
        match source {
            Some(source) => {
                query.push(" AND l.source = ").push_bind(source);
            }
            None => {
                let own = OWN_GROUP.iter().map(|(source, _)| *source);
                push_list(query, " AND l.source NOT IN ", own);
            }
        }
    }
}

impl fmt::Display for GroupKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Card(id) => write!(f, "{CARD_PREFIX}{id}"),
            Self::Own(source, project_id) => {
                let name = OWN_GROUP.iter().find(|(own, _)| own == source);
                // `Own` is only built from the sources of `OWN_GROUP`.
                let name = name.map_or(DELETED_PREFIX, |(_, name)| name);
                write!(f, "{name}:{project_id}")
            }
            Self::Deleted(project_id) => write!(f, "{DELETED_PREFIX}:{project_id}"),
        }
    }
}

impl TryFrom<String> for GroupKey {
    type Error = String;

    fn try_from(text: String) -> Result<Self, String> {
        Self::parse(&text).ok_or_else(|| format!("not a group key: {text}"))
    }
}

/// Whose runs: one person's, or those of users since deleted.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UserFilter {
    Id(i64),
    Deleted,
}

/// One part of a filter. A count of its values leaves that part out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Part {
    Status,
    Source,
    User,
    Project,
}

#[derive(Debug, Clone)]
pub struct LogFilter {
    /// Runs older than this are outside the period.
    pub since: NaiveDateTime,
    /// Empty means every status, and so for sources.
    pub statuses: Vec<QueryStatus>,
    pub sources: Vec<QuerySource>,
    pub user: Option<UserFilter>,
    /// The database.
    pub project_id: Option<i64>,
    pub group: Option<GroupKey>,
}

impl LogFilter {
    /// Everything since `since`.
    pub fn since(since: NaiveDateTime) -> Self {
        Self {
            since,
            statuses: Vec::new(),
            sources: Vec::new(),
            user: None,
            project_id: None,
            group: None,
        }
    }

    /// Adds `WHERE` the runs of `query_logs l` this filter lets through,
    /// leaving `without` out of it.
    pub(super) fn push(&self, query: &mut QueryBuilder<Sqlite>, without: Option<Part>) {
        let wanted = |part: Part| without != Some(part);
        query.push(" WHERE l.created_at >= ").push_bind(self.since);
        if wanted(Part::Status) && !self.statuses.is_empty() {
            push_list(query, " AND l.status IN ", self.statuses.iter().copied());
        }
        if wanted(Part::Source) && !self.sources.is_empty() {
            push_list(query, " AND l.source IN ", self.sources.iter().copied());
        }
        match self.user.filter(|_| wanted(Part::User)) {
            Some(UserFilter::Id(id)) => {
                query.push(" AND l.user_id = ").push_bind(id);
            }
            Some(UserFilter::Deleted) => {
                query.push(" AND l.user_id IS NULL");
                let nobody = QuerySource::WITHOUT_USER.into_iter();
                push_list(query, " AND l.source NOT IN ", nobody);
            }
            None => {}
        }
        if let Some(id) = self.project_id.filter(|_| wanted(Part::Project)) {
            query.push(" AND l.project_id = ").push_bind(id);
        }
        if let Some(group) = self.group {
            group.push(query);
        }
    }
}

/// `{clause}(?, ?, ...)`, one bound value each. `values` is never empty.
pub(super) fn push_list<T>(
    query: &mut QueryBuilder<Sqlite>,
    clause: &str,
    values: impl Iterator<Item = T>,
) where
    T: for<'q> sqlx::Encode<'q, Sqlite> + sqlx::Type<Sqlite>,
{
    query.push(clause).push("(");
    let mut list = query.separated(", ");
    for value in values {
        list.push_bind(value);
    }
    list.push_unseparated(")");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_group_key_reads_back_as_it_prints() {
        let keys = [
            GroupKey::Card(31),
            GroupKey::Own(QuerySource::Explorer, 2),
            GroupKey::Own(QuerySource::Export, 2),
            GroupKey::Own(QuerySource::Editor, 2),
            GroupKey::Own(QuerySource::Question, 2),
            GroupKey::Deleted(2),
        ];
        for key in keys {
            assert_eq!(GroupKey::parse(&key.to_string()), Some(key));
        }
        for text in ["", "w", "31", "drill:2", "dashboard:2", "explorer:"] {
            assert_eq!(GroupKey::parse(text), None, "{text}");
        }
    }
}
