//! Moving Metabase into mijhar, shared by the `mijhar import-metabase`
//! command and the `metabase-import` tool. `fetch` reads Metabase; the rest
//! reads an export folder and the mijhar SQLite file.

mod builder;
mod charts;
mod classify;
mod collections;
mod convert;
mod dashboard_filters;
mod export;
mod field_filter;
mod filter_defaults;
mod filter_values;
mod labels;
mod mailings;
mod mbql;
mod plan;
mod projects;
mod report;
mod run;
mod sql_scan;
mod store;
mod tags;
mod text_cards;

pub mod fetch;

use std::io;
use std::path::{Path, PathBuf};

use crate::plan::{QuestionLimit, TreeLimit};
use crate::report::Report;
use crate::store::StoreStepError;

/// Where the export goes and how.
#[derive(Debug, Clone)]
pub struct Options {
    /// The mijhar SQLite database. It must already exist.
    pub db: PathBuf,
    /// `<metabase_db_id>` onto a mijhar database's slug.
    pub maps: Vec<(i64, String)>,
    /// Save imported content. Opening the Mijhar database applies pending
    /// migrations even when this is false.
    pub apply: bool,
}

#[derive(Debug, thiserror::Error)]
pub enum ImportError {
    #[error(transparent)]
    Export(#[from] export::ExportError),
    #[error("{0} does not exist; start mijhar once to create it")]
    NoDatabase(PathBuf),
    #[error("could not open the mijhar database")]
    Open(#[source] bi_store::StoreError),
    #[error(transparent)]
    Store(#[from] StoreStepError),
    #[error(transparent)]
    TreeLimit(#[from] TreeLimit),
    #[error(transparent)]
    QuestionLimit(#[from] QuestionLimit),
    #[error(transparent)]
    Fetch(#[from] fetch::FetchError),
    #[error("could not make a temporary folder")]
    TempDir(#[source] io::Error),
}

/// What an admin's key adds, for a report made without one.
const NOT_ADMIN: &str = "\
> **تنبيه: هذا المفتاح ليس لمدير في Metabase.** لا تظهر له عناوين القواعد، ولا يرى إلا
> تنبيهاته واشتراكاته هو، وتغيب المجموعات التي لا يملك رؤيتها.
> الحل: اصنع مفتاح API في مجموعة Administrators ثم أعد التشغيل. إعادته لا تكرر ما نُقل.
> وبلا مفتاح مدير: أنشئ القواعد من شاشة مِجهَر ومرّر `--map رقم_القاعدة=slug`.

";

/// Reads the export folder `scripts/metabase-export.sh` wrote and moves it
/// into mijhar. Returns the report.
pub async fn import_folder(dir: &Path, options: &Options) -> Result<String, ImportError> {
    let export = export::read(dir)?;
    require_database(&options.db)?;
    let plan = run::import(options, &export).await?;
    let report = Report {
        plan: &plan,
        applied: options.apply,
    };
    Ok(printable(report.to_string()))
}

/// The report holds names typed in Metabase and goes to a terminal, which
/// would act on an escape sequence inside one.
fn printable(mut text: String) -> String {
    text.retain(|c| !c.is_control() || c == '\n' || c == '\t');
    text
}

/// `import_folder` on what `metabase` holds now. The filtered export goes to
/// a folder only this user can open, removed before this returns, also when
/// the caller drops the future.
pub async fn import_from(
    metabase: &fetch::Metabase,
    options: &Options,
) -> Result<(fetch::Summary, String), ImportError> {
    // Before the first request: a wrong path should not cost a whole fetch.
    require_database(&options.db)?;
    let dir = private_folder().map_err(ImportError::TempDir)?;
    let summary = fetch::fetch(metabase, dir.path()).await?;
    let mut report = import_folder(dir.path(), options).await?;
    if !summary.admin {
        report.insert_str(0, NOT_ADMIN);
    }
    Ok((summary, report))
}

/// `db::open` would create a missing file, which a dry run must not do.
fn require_database(db: &Path) -> Result<(), ImportError> {
    if db.is_file() {
        Ok(())
    } else {
        Err(ImportError::NoDatabase(db.to_owned()))
    }
}

fn private_folder() -> io::Result<tempfile::TempDir> {
    let mut builder = tempfile::Builder::new();
    builder.prefix("mijhar-metabase-");
    // It holds SQL, names and the recipients' addresses.
    #[cfg(unix)]
    builder.permissions(std::os::unix::fs::PermissionsExt::from_mode(0o700));
    builder.tempdir()
}

/// Parses `--map <metabase_db_id>=<database_slug>`.
pub fn parse_map(value: &str) -> Result<(i64, String), String> {
    let (id, slug) = value
        .split_once('=')
        .ok_or_else(|| format!("expected <metabase_db_id>=<project_slug>, got {value:?}"))?;
    let id = id
        .trim()
        .parse()
        .map_err(|_| format!("{id:?} is not a Metabase database id"))?;
    let slug = slug.trim();
    if slug.is_empty() {
        return Err("the project slug is empty".to_owned());
    }
    Ok((id, slug.to_owned()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_name_cannot_send_the_terminal_a_command() {
        let report = "# t\n* a\u{1b}]0;x\u{7}\tb\r\n".to_owned();
        assert_eq!(printable(report), "# t\n* a]0;x\tb\n");
    }

    #[test]
    fn map_reads_id_and_slug() {
        assert_eq!(parse_map("2=shop"), Ok((2, "shop".to_owned())));
        assert_eq!(parse_map(" 2 = shop "), Ok((2, "shop".to_owned())));
        assert!(parse_map("shop").is_err());
        assert!(parse_map("x=shop").is_err());
        assert!(parse_map("2=").is_err());
    }
}
