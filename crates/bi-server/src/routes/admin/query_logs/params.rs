//! The query string of the log routes, checked and turned into what the
//! store reads.

use bi_store::repos::query_logs::{Cursor, GroupKey, LogFilter, Run, Sort, UserFilter};
use serde::Deserialize;
use serde::de::IntoDeserializer;
use serde::de::value::{Error as ValueError, StrDeserializer};
use sqlx::types::chrono::NaiveDateTime;

use crate::dates;
use crate::error::AppError;
use crate::routes::input::require;

const DAY: i64 = 86_400;
const PAGE: u32 = 50;
const MAX_PAGE: u32 = 200;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LogParams {
    period: Option<Period>,
    /// Statuses and sources are comma lists.
    status: Option<String>,
    source: Option<String>,
    /// `0` asks for the runs of deleted users.
    user: Option<i64>,
    project: Option<i64>,
    group: Option<String>,
    // The page of the run list; the groups take none of these.
    sort: Option<Order>,
    cursor: Option<String>,
    limit: Option<u32>,
}

#[derive(Debug, Default, Clone, Copy, Deserialize)]
enum Period {
    #[serde(rename = "24h")]
    Day,
    #[default]
    #[serde(rename = "7d")]
    Week,
    #[serde(rename = "30d")]
    Month,
    #[serde(rename = "90d")]
    Quarter,
}

impl Period {
    fn days(self) -> i64 {
        match self {
            Self::Day => 1,
            Self::Week => 7,
            Self::Month => 30,
            Self::Quarter => 90,
        }
    }
}

#[derive(Debug, Default, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Order {
    #[default]
    Time,
    Duration,
}

/// Which page of the runs.
pub struct Page {
    pub sort: Sort,
    pub after: Option<Cursor>,
    pub limit: u32,
}

impl LogParams {
    pub fn filter(&self, now: NaiveDateTime) -> Result<LogFilter, AppError> {
        let days = self.period.unwrap_or_default().days();
        let user = match self.user {
            None => None,
            Some(0) => Some(UserFilter::Deleted),
            Some(id) if id > 0 => Some(UserFilter::Id(id)),
            Some(_) => return Err(AppError::InvalidInput),
        };
        let group = match &self.group {
            None => None,
            Some(key) => Some(GroupKey::parse(key).ok_or(AppError::InvalidInput)?),
        };
        Ok(LogFilter {
            statuses: list(self.status.as_deref())?,
            sources: list(self.source.as_deref())?,
            user,
            project_id: self.project,
            group,
            ..LogFilter::since(dates::plus_seconds(now, -days * DAY))
        })
    }

    pub fn page(&self) -> Result<Page, AppError> {
        let sort = match self.sort.unwrap_or_default() {
            Order::Time => Sort::Time,
            Order::Duration => Sort::Duration,
        };
        let limit = self.limit.unwrap_or(PAGE);
        require((1..=MAX_PAGE).contains(&limit))?;
        let after = match &self.cursor {
            None => None,
            Some(text) => Some(read_cursor(sort, text).ok_or(AppError::InvalidInput)?),
        };
        Ok(Page { sort, after, limit })
    }

    /// The groups have no pages, so a page parameter there is a mistake.
    pub fn has_no_page(&self) -> bool {
        self.sort.is_none() && self.cursor.is_none() && self.limit.is_none()
    }
}

/// The values of a comma list, spelled as the API writes them. None for no
/// list, or an empty one.
fn list<'a, T: Deserialize<'a>>(text: Option<&'a str>) -> Result<Vec<T>, AppError> {
    text.unwrap_or_default()
        .split(',')
        .filter(|part| !part.is_empty())
        .map(|part| {
            let value: StrDeserializer<'a, ValueError> = part.into_deserializer();
            T::deserialize(value).map_err(|_| AppError::InvalidInput)
        })
        .collect()
}

/// The cursor after `run`: its time and id, led by its duration when the
/// page is ordered by it. The client only hands it back.
pub fn cursor_after(sort: Sort, run: &Run) -> String {
    let at = run.created_at.and_utc().timestamp();
    match sort {
        Sort::Time => format!("{at}.{}", run.id),
        Sort::Duration => format!("{}.{at}.{}", run.duration_ms, run.id),
    }
}

fn read_cursor(sort: Sort, text: &str) -> Option<Cursor> {
    let numbers: Vec<i64> = text
        .split('.')
        .map(|part| part.parse().ok())
        .collect::<Option<_>>()?;
    let (duration_ms, at, id) = match (sort, numbers.as_slice()) {
        (Sort::Time, &[at, id]) => (0, at, id),
        (Sort::Duration, &[duration_ms, at, id]) => (duration_ms, at, id),
        _ => return None,
    };
    Some(Cursor {
        duration_ms,
        created_at: dates::plus_seconds(NaiveDateTime::default(), at),
        id,
    })
}
