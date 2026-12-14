//! `scripts/metabase-export.sh` inside the program: asks Metabase for what
//! the import reads, filters each answer as it arrives and writes only what
//! passes. A whole response never reaches the disk.

mod client;
mod filter;
pub mod layouts;
mod limits;
mod mail;
mod output;
mod refs;
mod schema;
mod stream;

use std::collections::{BTreeSet, HashMap};
use std::io;
use std::path::Path;

use serde_json::Value;

pub use client::{Metabase, Secret};
pub use filter::Shape;

use filter::Filtered;
use limits::{
    MAX_CARDS, MAX_COLLECTIONS, MAX_DASHBOARDS, MAX_DATABASES, MAX_FIELDS, MAX_MAILINGS,
    MAX_TABLES, Shown, within,
};
use output::{ArrayFile, Budget, MAX_EXPORT_BYTES};

#[derive(Debug, thiserror::Error)]
pub enum FetchError {
    #[error(
        "the Metabase address must start with http:// or https:// and hold no user name, ? or #"
    )]
    Address,
    #[error("no key or session value, or one with characters it cannot hold")]
    Secret,
    #[error("could not set up the connection")]
    Client(#[source] reqwest::Error),
    #[error("could not reach Metabase for /api/{path}: {cause}")]
    Request { path: String, cause: String },
    #[error("Metabase stopped answering")]
    Body(#[source] reqwest::Error),
    #[error("Metabase refused the key or session (401): make a new one and try again")]
    Unauthorized,
    #[error("Metabase answered with a redirect: give --url the address it sends you to")]
    Redirect,
    #[error("Metabase answered {status} for /api/{path}")]
    Status { path: String, status: u16 },
    #[error("an answer from Metabase, or one item of it, is larger than this command takes")]
    TooLarge,
    #[error("the export is larger than 64 MiB")]
    ExportTooLarge,
    #[error("Metabase has more than {limit} {what}")]
    TooMany { what: &'static str, limit: usize },
    // Not the parser's own message: it can quote the response.
    #[error(
        "/api/{path} did not answer with the JSON Metabase answers with (line {line}, column {column})"
    )]
    Parse {
        path: String,
        line: usize,
        column: usize,
    },
    #[error("/api/{path} did not answer as Metabase does: {source}")]
    Shape {
        path: String,
        #[source]
        source: Shape,
    },
    #[error("this Metabase answers neither /api/notification nor /api/alert")]
    NoAlertRoute,
    #[error("could not write a temporary file")]
    Write(#[source] io::Error),
    #[error("reading from Metabase stopped")]
    Stopped,
}

/// What was read, and whether the credential belongs to an admin.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Summary {
    pub admin: bool,
    pub cards: usize,
    pub dashboards: usize,
    pub collections: usize,
    pub fields: usize,
    pub tables: usize,
    pub databases: usize,
    pub alerts: usize,
    pub subscriptions: usize,
}

/// The ids the saved files name, to ask for next.
#[derive(Default)]
struct Wanted {
    fields: BTreeSet<i64>,
    tables: BTreeSet<i64>,
    /// The size of each question, for what the dashboards show.
    cards: HashMap<i64, u64>,
}

/// Writes the export of `metabase` into `dir`, which must be empty: the files
/// `scripts/metabase-export.sh` writes that the import reads.
pub async fn fetch(metabase: &Metabase, dir: &Path) -> Result<Summary, FetchError> {
    let mut summary = Summary {
        admin: is_admin(metabase).await?,
        ..Summary::default()
    };
    let (count, mut budget, mut wanted) = cards(metabase, dir, Budget(MAX_EXPORT_BYTES)).await?;
    summary.cards = count;
    summary.dashboards = dashboards(metabase, dir, &mut budget, &mut wanted).await?;
    (summary.collections, budget) = collections(metabase, dir, budget).await?;
    summary.databases = databases(metabase, dir, &mut budget).await?;
    (summary.alerts, budget) = alerts(metabase, dir, budget).await?;
    (summary.subscriptions, budget) = subscriptions(metabase, dir, budget).await?;
    (summary.fields, budget) = fields(metabase, dir, budget, &wanted).await?;
    summary.tables = tables(metabase, dir, budget, &wanted).await?;
    Ok(summary)
}

fn shaped(path: &str, filtered: Filtered) -> Result<Value, FetchError> {
    filtered.map_err(|source| FetchError::Shape {
        path: path.to_owned(),
        source,
    })
}

async fn one(metabase: &Metabase, path: &str) -> Result<Value, FetchError> {
    stream::object(metabase.get(path).await?, path).await
}

/// A non-admin sees no database address, and only their own alerts and
/// subscriptions.
async fn is_admin(metabase: &Metabase) -> Result<bool, FetchError> {
    let user = one(metabase, "user/current").await?;
    Ok(user.get("is_superuser") == Some(&Value::Bool(true)))
}

async fn cards(
    metabase: &Metabase,
    dir: &Path,
    budget: Budget,
) -> Result<(usize, Budget, Wanted), FetchError> {
    let file = ArrayFile::create(&dir.join("cards.json"), "questions", MAX_CARDS, budget)?;
    let response = metabase.get("card").await?;
    let state = (file, Wanted::default());
    let (file, wanted) = stream::list(response, "card", state, |(file, wanted), raw| {
        let card = shaped("card", filter::card(raw))?;
        if let Some(query) = card.get("dataset_query") {
            refs::fields(query, &mut wanted.fields);
            refs::tables(query, &mut wanted.tables);
        }
        let before = file.budget.0;
        file.push(&card)?;
        if let Some(id) = card.get("id").and_then(Value::as_i64) {
            wanted.cards.insert(id, before - file.budget.0);
        }
        Ok(())
    })
    .await?;
    let (count, budget) = file.finish()?;
    Ok((count, budget, wanted))
}

async fn dashboard_ids(metabase: &Metabase) -> Result<BTreeSet<i64>, FetchError> {
    let response = metabase.get("dashboard").await?;
    stream::list(response, "dashboard", BTreeSet::new(), |ids, listed| {
        let id = listed.get("id").and_then(Value::as_i64);
        let id = id.ok_or_else(|| FetchError::Shape {
            path: "dashboard".to_owned(),
            source: Shape("a dashboard has no numeric id".to_owned()),
        })?;
        ids.insert(id);
        within(ids.len(), MAX_DASHBOARDS, "dashboards")
    })
    .await
}

async fn dashboards(
    metabase: &Metabase,
    dir: &Path,
    budget: &mut Budget,
    wanted: &mut Wanted,
) -> Result<usize, FetchError> {
    let folder = dir.join("dashboards");
    std::fs::create_dir(&folder).map_err(FetchError::Write)?;
    let ids = dashboard_ids(metabase).await?;
    let mut shown = Shown::new(std::mem::take(&mut wanted.cards));
    for id in &ids {
        let path = format!("dashboard/{id}");
        let dashboard = shaped(&path, filter::dashboard(one(metabase, &path).await?))?;
        shown.add(&dashboard)?;
        for part in ["parameters", "dashcards", "ordered_cards"] {
            if let Some(part) = dashboard.get(part) {
                refs::fields(part, &mut wanted.fields);
            }
        }
        budget.file(&folder.join(format!("{id}.json")), &dashboard)?;
    }
    Ok(ids.len())
}

async fn collections(
    metabase: &Metabase,
    dir: &Path,
    budget: Budget,
) -> Result<(usize, Budget), FetchError> {
    let path = dir.join("collections.json");
    let file = ArrayFile::create(&path, "collections", MAX_COLLECTIONS, budget)?;
    let response = metabase.get("collection").await?;
    let file = stream::list(response, "collection", file, |file, raw| {
        limits::collection(&raw)?;
        file.push(&shaped("collection", schema::collection(raw))?)
    })
    .await?;
    file.finish()
}

/// `{data: [...]}`, or the array itself before Metabase 0.41.
async fn databases(
    metabase: &Metabase,
    dir: &Path,
    budget: &mut Budget,
) -> Result<usize, FetchError> {
    let mut listed = one(metabase, "database").await?;
    if listed.is_object() {
        listed = listed.get_mut("data").map(Value::take).unwrap_or_default();
    }
    let path = dir.join("databases.json");
    let mut file = ArrayFile::create(&path, "databases", MAX_DATABASES, *budget)?;
    let listed = listed.as_array().ok_or_else(|| FetchError::Shape {
        path: "database".to_owned(),
        source: filter::wrong("an array", &listed),
    })?;
    for database in listed {
        file.push(&shaped("database", schema::database(database))?)?;
    }
    let (count, left) = file.finish()?;
    *budget = left;
    Ok(count)
}

/// Writes the alerts of one route, picked and shaped by `from`.
async fn alerts_of(
    response: reqwest::Response,
    path: &'static str,
    dir: &Path,
    budget: Budget,
    from: fn(&Value) -> Result<Option<Value>, Shape>,
) -> Result<(usize, Budget), FetchError> {
    let file = ArrayFile::create(&dir.join("alerts.json"), "alerts", MAX_MAILINGS, budget)?;
    let file = stream::list(response, path, file, move |file, raw| {
        match from(&raw).map_err(|source| FetchError::Shape {
            path: path.to_owned(),
            source,
        })? {
            Some(alert) => file.push(&alert),
            None => Ok(()),
        }
    })
    .await?;
    file.finish()
}

/// Metabase 0.65 keeps card alerts under `/api/notification`, and its older
/// `/api/alert` no longer says which card an alert watches. Older versions
/// have only `/api/alert`, or both with the alerts still in it, so it is read
/// when the newer route is missing or holds no card alert.
async fn alerts(
    metabase: &Metabase,
    dir: &Path,
    budget: Budget,
) -> Result<(usize, Budget), FetchError> {
    let newer = match metabase.find("notification").await? {
        Some(response) => {
            let from = mail::from_notification;
            Some(alerts_of(response, "notification", dir, budget, from).await?)
        }
        None => None,
    };
    if let Some(held @ (1.., _)) = newer {
        return Ok(held);
    }
    match metabase.find("alert").await? {
        // The file is written again, so the empty one gives its bytes back.
        Some(response) => {
            let from = mail::from_legacy_alert;
            alerts_of(response, "alert", dir, budget, from).await
        }
        None => newer.ok_or(FetchError::NoAlertRoute),
    }
}

async fn subscriptions(
    metabase: &Metabase,
    dir: &Path,
    budget: Budget,
) -> Result<(usize, Budget), FetchError> {
    let path = dir.join("subscriptions.json");
    let file = ArrayFile::create(&path, "subscriptions", MAX_MAILINGS, budget)?;
    let response = metabase.get("pulse").await?;
    let file = stream::list(
        response,
        "pulse",
        file,
        |file, raw| match mail::from_subscription(&raw).map_err(|source| FetchError::Shape {
            path: "pulse".to_owned(),
            source,
        })? {
            Some(subscription) => file.push(&subscription),
            None => Ok(()),
        },
    )
    .await?;
    file.finish()
}

/// `fields.json`: the columns questions and filters name, then the ones
/// their foreign keys point at, then the other columns of the tables a
/// builder question reads or joins. Each field is asked for once.
async fn fields(
    metabase: &Metabase,
    dir: &Path,
    budget: Budget,
    wanted: &Wanted,
) -> Result<(usize, Budget), FetchError> {
    // Before the first request: each id is one.
    within(wanted.tables.len(), MAX_TABLES, "tables")?;
    within(wanted.fields.len(), MAX_FIELDS, "fields")?;
    let mut file = ArrayFile::create(&dir.join("fields.json"), "fields", MAX_FIELDS, budget)?;
    let mut held = BTreeSet::new();
    let mut targets = BTreeSet::new();
    for id in &wanted.fields {
        let field = field(metabase, *id).await?;
        held.extend(field.get("id").and_then(Value::as_i64));
        targets.extend(field.get("fk_target_field_id").and_then(Value::as_i64));
        file.push(&field)?;
    }
    within(targets.len(), MAX_FIELDS, "fields")?;
    for id in targets.difference(&held.clone()) {
        let field = field(metabase, *id).await?;
        held.extend(field.get("id").and_then(Value::as_i64));
        file.push(&field)?;
    }
    for id in &wanted.tables {
        let path = format!("table/{id}/query_metadata");
        let table = one(metabase, &path).await?;
        let columns = schema::table_fields(&table).map_err(|source| FetchError::Shape {
            path: path.clone(),
            source,
        })?;
        for column in columns {
            let id = column.get("id").and_then(Value::as_i64);
            if !id.is_some_and(|id| held.contains(&id)) {
                file.push(&column)?;
            }
        }
    }
    file.finish()
}

async fn field(metabase: &Metabase, id: i64) -> Result<Value, FetchError> {
    let path = format!("field/{id}");
    shaped(&path, schema::field(one(metabase, &path).await?))
}

async fn tables(
    metabase: &Metabase,
    dir: &Path,
    budget: Budget,
    wanted: &Wanted,
) -> Result<usize, FetchError> {
    let mut file = ArrayFile::create(&dir.join("tables.json"), "tables", MAX_TABLES, budget)?;
    for id in &wanted.tables {
        let path = format!("table/{id}");
        file.push(&shaped(&path, schema::table(one(metabase, &path).await?))?)?;
    }
    Ok(file.finish()?.0)
}
