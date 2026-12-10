//! The log by group: each card, and each kind of run without one, with its
//! figures, its last runs and the failures since its last success.
//!
//! SQLite does the counting. What comes back is bounded: `MAX_GROUPS` rows of
//! figures, at most `STRIP` ticks for each, and one row for each source and
//! error code of a group.

use std::collections::{BTreeMap, HashMap};

use sqlx::types::chrono::NaiveDateTime;
use sqlx::{FromRow, QueryBuilder, Sqlite, SqliteConnection};

use super::filter::{GROUP_KEY, GroupKey, LogFilter, Part, push_list};
use super::row::{CARD_COLUMNS, CARD_JOINS, CardColumns, DatabaseRef, Tick};
use crate::error::StoreError;
use crate::json_fields;
use crate::models::{QuerySource, QueryStatus};

/// The most groups one answer holds. Past it, those that may need attention
/// stay and the rest go, least recently or least often run first.
const MAX_GROUPS: u32 = 500;
/// Ticks of a run strip.
pub(super) const STRIP: u32 = 40;

/// A group's figures over the period, under every filter but status.
#[derive(Debug, Clone, FromRow)]
pub struct Figures {
    #[sqlx(rename = "group_key", try_from = "String")]
    pub key: GroupKey,
    pub runs: i64,
    pub failed: i64,
    pub timeouts: i64,
    pub truncated: i64,
    /// Time of the runs that gave a result, `runs - failed` of them.
    pub ok_ms: i64,
    pub max_ms: i64,
    pub users: i64,
    pub last_run_at: NaiveDateTime,
    pub last_ok_at: Option<NaiveDateTime>,
    pub last_failure_at: Option<NaiveDateTime>,
    pub last_timeout_at: Option<NaiveDateTime>,
    /// Whether any run has a status the filter asks for.
    pub matches_status: bool,
    /// A card's database as it is now, else the one the runs used.
    #[sqlx(flatten)]
    pub database: DatabaseRef,
    #[sqlx(flatten)]
    pub card: CardColumns,
}

#[derive(Debug, Clone)]
pub struct Group {
    pub figures: Figures,
    /// The last `STRIP` runs, oldest first.
    pub strip: Vec<Tick>,
    /// Failed runs since the last success, and when they began.
    pub streak: i64,
    pub streak_started_at: Option<NaiveDateTime>,
    pub sources: BTreeMap<QuerySource, i64>,
    pub error_codes: BTreeMap<String, i64>,
}

pub(super) async fn read(
    conn: &mut SqliteConnection,
    filter: &LogFilter,
) -> Result<Vec<Group>, StoreError> {
    let mut query = QueryBuilder::new("");
    push_figures(&mut query, filter);
    let figures: Vec<Figures> = query.build_query_as().fetch_all(&mut *conn).await?;
    let mut groups: Vec<Group> = figures.into_iter().map(Group::new).collect();
    let places: HashMap<String, usize> = groups
        .iter()
        .enumerate()
        .map(|(place, group)| (group.figures.key.to_string(), place))
        .collect();
    let keys = keys_of(&groups, |_| true)?;
    add_strips(&mut *conn, filter, &keys, &places, &mut groups).await?;
    add_long_streaks(&mut *conn, filter, &places, &mut groups).await?;
    add_tallies(&mut *conn, filter, &keys, &places, &mut groups).await?;
    Ok(groups)
}

impl Group {
    fn new(figures: Figures) -> Self {
        Self {
            figures,
            strip: Vec::new(),
            streak: 0,
            streak_started_at: None,
            sources: BTreeMap::new(),
            error_codes: BTreeMap::new(),
        }
    }

    /// Reads the streak off the strip. `false` when every tick failed and
    /// there are older runs: the streak may go further back.
    fn count_streak(&mut self) -> bool {
        let failed =
            |tick: &&Tick| !matches!(tick.status, QueryStatus::Ok | QueryStatus::Truncated);
        let run: Vec<&Tick> = self.strip.iter().rev().take_while(failed).collect();
        self.streak = i64::try_from(run.len()).unwrap_or(i64::MAX);
        self.streak_started_at = run.last().map(|tick| tick.created_at);
        run.len() < self.strip.len() || self.streak == self.figures.runs
    }
}

/// The keys of the groups `wanted`, as the JSON list the queries below take.
fn keys_of(groups: &[Group], wanted: impl Fn(&Group) -> bool) -> Result<String, StoreError> {
    let keys: Vec<String> = groups
        .iter()
        .filter(|group| wanted(group))
        .map(|group| group.figures.key.to_string())
        .collect();
    json_fields::encode(&keys)
}

/// `FROM` the runs of the groups in `keys`, under every filter but status.
fn push_runs_of(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter, keys: &str) {
    query.push(" FROM query_logs l");
    filter.push(query, Some(Part::Status));
    query.push(" AND ").push(GROUP_KEY);
    query.push(" IN (SELECT value FROM json_each(");
    query.push_bind(keys.to_owned()).push("))");
}

/// The window that orders a group's runs from the newest.
fn push_newest_first(query: &mut QueryBuilder<Sqlite>) {
    query.push(" OVER (PARTITION BY ").push(GROUP_KEY);
    query.push(" ORDER BY l.created_at DESC, l.id DESC)");
}

pub(super) fn push_figures(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter) {
    // Every attention rule needs a failure, a cut result or a slow average,
    // so these groups are kept first when there are too many.
    query.push(
        "SELECT g.*, (g.failed > 0 OR g.truncated > 0 OR (g.runs > g.failed AND \
         g.ok_ms * 2 >= p.query_timeout_ms * (g.runs - g.failed))) AS may_need_attention, ",
    );
    query
        .push(CARD_COLUMNS)
        .push(" FROM (SELECT ")
        .push(GROUP_KEY);
    query.push(
        " AS group_key, MAX(l.widget_id) AS widget_id, MAX(l.project_id) AS run_project_id, \
         COUNT(*) AS runs, SUM(l.status IN ('error', 'timeout', 'blocked')) AS failed, \
         SUM(l.status = 'timeout') AS timeouts, SUM(l.status = 'truncated') AS truncated, \
         SUM(IIF(l.status IN ('ok', 'truncated'), l.duration_ms, 0)) AS ok_ms, \
         MAX(l.duration_ms) AS max_ms, COUNT(DISTINCT l.user_id) AS users, \
         MAX(l.created_at) AS last_run_at, \
         MAX(l.created_at) FILTER (WHERE l.status IN ('ok', 'truncated')) AS last_ok_at, \
         MAX(l.created_at) FILTER (WHERE l.status IN ('error', 'timeout', 'blocked')) \
         AS last_failure_at, \
         MAX(l.created_at) FILTER (WHERE l.status = 'timeout') AS last_timeout_at, ",
    );
    if filter.statuses.is_empty() {
        query.push("1");
    } else {
        push_list(query, "MAX(l.status IN ", filter.statuses.iter().copied());
        query.push(")");
    }
    query.push(" AS matches_status FROM query_logs l");
    filter.push(query, Some(Part::Status));
    query.push(" GROUP BY group_key) g LEFT JOIN widgets w ON w.id = g.widget_id");
    query.push(CARD_JOINS);
    query.push(
        " CROSS JOIN projects p ON p.id = COALESCE(w.project_id, g.run_project_id) \
         ORDER BY g.matches_status DESC, may_need_attention DESC, \
         IIF(may_need_attention, g.last_run_at, NULL) DESC, g.runs DESC, g.group_key LIMIT ",
    );
    query.push_bind(MAX_GROUPS);
}

pub(super) fn push_strips(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter, keys: &str) {
    query.push("SELECT group_key, id, created_at, status, duration_ms FROM (SELECT ");
    query.push(GROUP_KEY);
    query.push(" AS group_key, l.id, l.created_at, l.status, l.duration_ms, ROW_NUMBER()");
    push_newest_first(query);
    query.push(" AS place");
    push_runs_of(query, filter, keys);
    query.push(") WHERE place <= ").push_bind(STRIP);
    query.push(" ORDER BY group_key, place DESC");
}

/// The failures newer than the last success of each group in `keys`.
pub(super) fn push_streaks(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter, keys: &str) {
    query.push("SELECT group_key, COUNT(*) AS streak, MIN(created_at) AS started_at FROM (SELECT ");
    query.push(GROUP_KEY);
    query.push(" AS group_key, l.created_at, SUM(l.status IN ('ok', 'truncated'))");
    push_newest_first(query);
    query.push(" AS successes");
    push_runs_of(query, filter, keys);
    query.push(") WHERE successes = 0 GROUP BY group_key");
}

pub(super) fn push_tallies(query: &mut QueryBuilder<Sqlite>, filter: &LogFilter, keys: &str) {
    query.push("SELECT ").push(GROUP_KEY);
    query.push(" AS group_key, l.source, l.error_code, COUNT(*) AS runs");
    push_runs_of(query, filter, keys);
    query.push(" GROUP BY group_key, l.source, l.error_code");
}

#[derive(FromRow)]
struct StripRow {
    group_key: String,
    #[sqlx(flatten)]
    tick: Tick,
}

async fn add_strips(
    conn: &mut SqliteConnection,
    filter: &LogFilter,
    keys: &str,
    places: &HashMap<String, usize>,
    groups: &mut [Group],
) -> Result<(), StoreError> {
    let mut query = QueryBuilder::new("");
    push_strips(&mut query, filter, keys);
    let rows: Vec<StripRow> = query.build_query_as().fetch_all(conn).await?;
    for row in rows {
        if let Some(group) = at(groups, places, &row.group_key) {
            group.strip.push(row.tick);
        }
    }
    Ok(())
}

/// The streak of most groups is on their strip; the rest are counted by the
/// database, which only an outage makes happen.
async fn add_long_streaks(
    conn: &mut SqliteConnection,
    filter: &LogFilter,
    places: &HashMap<String, usize>,
    groups: &mut [Group],
) -> Result<(), StoreError> {
    let long: Vec<String> = groups
        .iter_mut()
        .filter_map(|group| (!group.count_streak()).then(|| group.figures.key.to_string()))
        .collect();
    if long.is_empty() {
        return Ok(());
    }
    let keys = json_fields::encode(&long)?;
    let mut query = QueryBuilder::new("");
    push_streaks(&mut query, filter, &keys);
    let rows: Vec<(String, i64, NaiveDateTime)> = query.build_query_as().fetch_all(conn).await?;
    for (key, streak, started_at) in rows {
        if let Some(group) = at(groups, places, &key) {
            group.streak = streak;
            group.streak_started_at = Some(started_at);
        }
    }
    Ok(())
}

async fn add_tallies(
    conn: &mut SqliteConnection,
    filter: &LogFilter,
    keys: &str,
    places: &HashMap<String, usize>,
    groups: &mut [Group],
) -> Result<(), StoreError> {
    let mut query = QueryBuilder::new("");
    push_tallies(&mut query, filter, keys);
    let rows: Vec<(String, QuerySource, Option<String>, i64)> =
        query.build_query_as().fetch_all(conn).await?;
    for (key, source, error_code, runs) in rows {
        if let Some(group) = at(groups, places, &key) {
            *group.sources.entry(source).or_default() += runs;
            if let Some(code) = error_code {
                *group.error_codes.entry(code).or_default() += runs;
            }
        }
    }
    Ok(())
}

fn at<'a>(
    groups: &'a mut [Group],
    places: &HashMap<String, usize>,
    key: &str,
) -> Option<&'a mut Group> {
    groups.get_mut(*places.get(key)?)
}
