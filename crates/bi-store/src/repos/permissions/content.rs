//! Resolve protected content in one SQLite snapshot, independently of role grants.

use std::collections::{BTreeMap, BTreeSet};

use sqlx::{Connection, SqliteConnection, SqlitePool};

use crate::StoreError;
use crate::json_fields::{self, DashboardFilter};

type Sources = BTreeMap<i64, BTreeSet<i64>>;

/// Absent means unaffected. An empty set means the sources cannot be proven.
#[derive(Debug, Default)]
pub struct Dependencies {
    pub questions: BTreeMap<i64, BTreeSet<i64>>,
    pub dashboards: BTreeMap<i64, BTreeSet<i64>>,
}

pub async fn dependencies(pool: &SqlitePool) -> Result<Dependencies, StoreError> {
    dependencies_in(&mut *pool.acquire().await?).await
}

// Bound the source index and the total number of retained content/source pairs.
// Exhaustion must fail the entire read, never return a partial permission map.
const MAX_PROJECTS: i64 = 65_536;
const MAX_ENTRIES: usize = 262_144;

pub async fn dependencies_in(conn: &mut SqliteConnection) -> Result<Dependencies, StoreError> {
    load(conn, None).await
}

/// Include the proposed protection in the caller's snapshot without firing activation triggers.
pub async fn dependencies_with_in(
    conn: &mut SqliteConnection,
    project_id: i64,
) -> Result<Dependencies, StoreError> {
    load(conn, Some(project_id)).await
}

async fn load(
    conn: &mut SqliteConnection,
    proposed: Option<i64>,
) -> Result<Dependencies, StoreError> {
    // SQLx uses a savepoint when the caller already holds a transaction.
    let mut tx = conn.begin().await?;
    let protected = proposed.is_some()
        || sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM field_sources)")
            .fetch_one(&mut *tx)
            .await?;
    let mut deps = Dependencies::default();
    if protected {
        let projects = sqlx::query_as::<_, (i64, bool)>(
            "SELECT p.id, s.project_id IS NOT NULL FROM projects p
             LEFT JOIN field_sources s ON s.project_id = p.id LIMIT ?",
        )
        .bind(MAX_PROJECTS + 1)
        .fetch_all(&mut *tx)
        .await?;
        if projects.len() > MAX_PROJECTS as usize {
            return Err(StoreError::InvalidInput);
        }
        let mut projects: BTreeMap<_, _> = projects.into_iter().collect();
        if let Some(id) = proposed {
            *projects.get_mut(&id).ok_or(StoreError::InvalidInput)? = true;
        }
        let mut remaining = MAX_ENTRIES;
        read_content(
            &mut tx,
            QUESTIONS,
            &projects,
            &mut deps.questions,
            &mut remaining,
        )
        .await?;
        read_content(
            &mut tx,
            DASHBOARDS,
            &projects,
            &mut deps.dashboards,
            &mut remaining,
        )
        .await?;
        placements(&mut tx, &mut deps, &mut remaining).await?;
    }
    tx.commit().await?;
    Ok(deps)
}

// Both the main SQL and rows_sql run on the question's project. Avoid copying
// either SQL string. Oversized or non-text filter payloads are indeterminate.
const QUESTIONS: &str = "SELECT id, project_id,
    CASE WHEN typeof(filters_json) = 'text' AND octet_length(filters_json) <= ?2
         THEN CAST(filters_json AS BLOB) END
    FROM questions_all WHERE id >= ?1 ORDER BY id LIMIT 32";
const DASHBOARDS: &str = "SELECT id, NULL,
    CASE WHEN typeof(filters_json) = 'text' AND octet_length(filters_json) <= ?2
         THEN CAST(filters_json AS BLOB) END
    FROM dashboards_all WHERE id >= ?1 ORDER BY id LIMIT 32";

async fn read_content(
    conn: &mut SqliteConnection,
    sql: &'static str,
    projects: &BTreeMap<i64, bool>,
    map: &mut Sources,
    remaining: &mut usize,
) -> Result<(), StoreError> {
    let mut next = Some(i64::MIN);
    while let Some(start) = next {
        let rows = sqlx::query_as::<_, (i64, Option<i64>, Option<Vec<u8>>)>(sql)
            .bind(start)
            .bind(256 * 1024)
            .fetch_all(&mut *conn)
            .await?;
        next = rows.last().and_then(|row| row.0.checked_add(1));
        for (id, project, bytes) in rows {
            let filters = bytes.as_deref().and_then(|b| std::str::from_utf8(b).ok());
            let sources = filters.and_then(|s| resolve(projects, project, s));
            if sources.as_ref().is_some_and(BTreeSet::is_empty) {
                continue;
            }
            merge(map, id, sources.as_ref(), remaining)?;
        }
    }
    Ok(())
}

fn resolve(
    projects: &BTreeMap<i64, bool>,
    project: Option<i64>,
    json: &str,
) -> Option<BTreeSet<i64>> {
    let filters = json_fields::decode::<Vec<DashboardFilter>>(json).ok()?;
    let mut sources = BTreeSet::new();
    let queries = filters.into_iter().filter_map(|f| f.values_query);
    for id in project.into_iter().chain(queries.map(|q| q.project_id)) {
        if *projects.get(&id)? {
            sources.insert(id);
        }
    }
    Some(sources)
}

async fn placements(
    conn: &mut SqliteConnection,
    deps: &mut Dependencies,
    remaining: &mut usize,
) -> Result<(), StoreError> {
    let mut next = Some(i64::MIN);
    while let Some(start) = next {
        let rows = sqlx::query_as::<_, (i64, i64, Option<i64>, bool)>(
            "SELECT w.id, w.dashboard_id, w.question_id,
                    (w.tab_id IS NULL OR t.id IS NOT NULL) AND
                    ((w.question_id IS NOT NULL AND q.id IS NOT NULL AND w.text_kind IS NULL)
                     OR (w.question_id IS NULL AND w.text_kind IS NOT NULL
                         AND w.text_kind IN ('text', 'heading') AND w.body IS NOT NULL))
             FROM widgets w
             LEFT JOIN questions_all q ON q.id = w.question_id
             LEFT JOIN dashboard_tabs t ON t.id = w.tab_id AND t.dashboard_id = w.dashboard_id
             WHERE w.id >= ? ORDER BY w.id LIMIT 512",
        )
        .bind(start)
        .fetch_all(&mut *conn)
        .await?;
        next = rows.last().and_then(|row| row.0.checked_add(1));
        for (_, board, question, valid) in rows {
            if !valid {
                merge(&mut deps.dashboards, board, None, remaining)?;
            } else if let Some(sources) = question.and_then(|id| deps.questions.get(&id)) {
                merge(&mut deps.dashboards, board, Some(sources), remaining)?;
            }
        }
    }
    Ok(())
}

fn merge(
    map: &mut Sources,
    id: i64,
    sources: Option<&BTreeSet<i64>>,
    remaining: &mut usize,
) -> Result<(), StoreError> {
    if map.get(&id).is_some_and(BTreeSet::is_empty) {
        return Ok(());
    }
    let entry = map.entry(id).or_default();
    let old = entry.len();
    if let Some(ids) = sources.filter(|ids| !ids.is_empty()) {
        entry.extend(ids);
    } else {
        // Unknown dominates every known dependency, regardless of widget order.
        entry.clear();
    }
    *remaining = remaining
        .checked_sub(entry.len().max(1).saturating_sub(old))
        .ok_or(StoreError::InvalidInput)?;
    Ok(())
}
