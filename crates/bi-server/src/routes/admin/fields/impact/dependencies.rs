use super::*;
use bi_store::json_fields::DashboardFilter;
use content::Dependencies;
use futures_util::TryStreamExt;
use std::collections::BTreeMap;

pub(super) struct Entry {
    pub folder: Option<i64>,
    pub title: String,
    pub trash: bool,
    pub has_filters: bool,
    pub placements: Vec<i64>,
}

#[derive(Default)]
pub(super) struct Records {
    pub questions: BTreeMap<i64, Entry>,
    pub dashboards: BTreeMap<i64, Entry>,
}

const BOARDS: &str = "SELECT id,folder_id,title,trashed_at IS NOT NULL,
    CASE WHEN octet_length(filters_json)<=262144 THEN filters_json END,
    CASE WHEN octet_length(description)+octet_length(filters_json)<=1048576 THEN
    json_array(id,folder_id,title,description,layout,filters_json,trashed_at,created_at,updated_at) END
    FROM dashboards_all WHERE id IN (SELECT value FROM json_each(?1)) ORDER BY id";

// The board may be protected by just one filter. Its other cards still
// disappear with it, so their definitions must also invalidate the review.
const QUESTIONS: &str = "SELECT id,folder_id,title,trashed_at IS NOT NULL,
    CASE WHEN octet_length(filters_json)<=262144 THEN filters_json END,
    CASE WHEN octet_length(sql_query)+coalesce(octet_length(builder_json),0)+
      coalesce(octet_length(rows_sql),0)+octet_length(filters_json)+octet_length(visual_config_json)<=1048576
    THEN json_array(id,folder_id,project_id,title,chart_type,sql_query,builder_json,
      rows_sql,visual_config_json,filters_json,trashed_at,created_at,updated_at) END
    FROM questions_all WHERE id IN (
        SELECT value FROM json_each(?2) UNION SELECT question_id FROM widgets
        WHERE dashboard_id IN (SELECT value FROM json_each(?1))) ORDER BY id";

type Definition = (
    i64,
    Option<i64>,
    String,
    bool,
    Option<String>,
    Option<String>,
);

fn entry((_, folder, title, trash, filters, _): Definition) -> Result<Entry, AppError> {
    if title.len() > MAX_TITLE {
        return Err(AppError::InvalidInput);
    }
    let has_filters =
        serde_json::from_str::<Vec<DashboardFilter>>(&filters.ok_or(AppError::InvalidInput)?)
            .is_ok_and(|filters| !filters.is_empty());
    Ok(Entry {
        folder,
        title,
        trash,
        has_filters,
        placements: Vec::new(),
    })
}

pub(super) async fn load(
    conn: &mut SqliteConnection,
    deps: &Dependencies,
    project: i64,
    hash: &mut Sha256,
) -> Result<Records, AppError> {
    let affected = |map: &BTreeMap<_, std::collections::BTreeSet<i64>>| {
        map.iter()
            .filter_map(|(&id, s)| (s.is_empty() || s.contains(&project)).then_some(id))
            .collect::<Vec<i64>>()
    };
    let boards = affected(&deps.dashboards);
    let questions = affected(&deps.questions);
    if boards.len() + questions.len() > MAX_ITEMS {
        return Err(AppError::InvalidInput);
    }
    let board_ids = serde_json::to_string(&boards).map_err(|_| AppError::InvalidInput)?;
    let mut result = Records::default();
    for (sql, entries) in [
        (BOARDS, &mut result.dashboards),
        (QUESTIONS, &mut result.questions),
    ] {
        fingerprint::record(hash, &sql)?;
        let mut query = sqlx::query_as::<_, Definition>(sql).bind(&board_ids);
        if sql == QUESTIONS {
            query =
                query.bind(serde_json::to_string(&questions).map_err(|_| AppError::InvalidInput)?);
        }
        let mut rows = query.fetch(&mut *conn);
        while let Some(row) = rows.try_next().await.map_err(StoreError::from)? {
            let id = row.0;
            fingerprint::record(hash, &row.5.as_ref().ok_or(AppError::InvalidInput)?)?;
            if sql != QUESTIONS || questions.binary_search(&id).is_ok() {
                entries.insert(id, entry(row)?);
            }
        }
    }
    if result.questions.len() != questions.len() || result.dashboards.len() != boards.len() {
        return Err(AppError::Conflict);
    }
    placements(conn, &board_ids, &mut result, hash).await?;
    Ok(result)
}

async fn placements(
    conn: &mut SqliteConnection,
    boards: &str,
    records: &mut Records,
    hash: &mut Sha256,
) -> Result<(), AppError> {
    let mut tabs = sqlx::query_scalar::<_, String>(
        "SELECT json_array(id,dashboard_id,name,position) FROM dashboard_tabs
         WHERE dashboard_id IN (SELECT value FROM json_each(?)) ORDER BY id",
    )
    .bind(boards)
    .fetch(&mut *conn);
    while let Some(tab) = tabs.try_next().await.map_err(StoreError::from)? {
        fingerprint::record(hash, &("tab", tab))?;
    }
    drop(tabs);
    let mut rows = sqlx::query_as::<_, (i64, i64, String)>(
        "SELECT id,dashboard_id,json_array(id,dashboard_id,tab_id,question_id,text_kind,body,
           position,width,height,grid_col,grid_row,created_at,updated_at)
         FROM widgets WHERE dashboard_id IN (SELECT value FROM json_each(?)) ORDER BY id",
    )
    .bind(boards)
    .fetch(conn);
    let mut remaining = MAX_PLACEMENTS;
    while let Some((id, board, data)) = rows.try_next().await.map_err(StoreError::from)? {
        remaining = remaining.checked_sub(1).ok_or(AppError::InvalidInput)?;
        fingerprint::record(hash, &("placement", data))?;
        records
            .dashboards
            .get_mut(&board)
            .ok_or(AppError::Conflict)?
            .placements
            .push(id);
    }
    Ok(())
}
