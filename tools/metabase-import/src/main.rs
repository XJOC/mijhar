//! Moves Metabase SQL questions and dashboards into mijhar. Reads an export folder and the
//! mijhar SQLite file; never connects to Metabase or MySQL.

mod builder;
mod charts;
mod classify;
mod collections;
mod convert;
mod dashboard_filters;
mod export;
mod field_filter;
mod filter_values;
mod labels;
mod mailings;
mod mbql;
mod plan;
mod projects;
mod report;
mod sql_scan;
mod store;
mod tags;
mod text_cards;

use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use clap::Parser;

use bi_store::repos::projects as project_repo;
use sqlx::SqlitePool;

use crate::classify::Targets;
use crate::export::Export;
use crate::plan::{Existing, Plan, QuestionLimit, TreeLimit};
use crate::report::Report;
use crate::store::StoreStepError;

/// Moves Metabase SQL dashboards into mijhar. Without --apply nothing is
/// written: the report shows what would happen.
#[derive(Debug, Parser)]
#[command(name = "metabase-import")]
struct Cli {
    /// The folder `scripts/metabase-export.sh` wrote.
    #[arg(long)]
    export: PathBuf,
    /// The mijhar SQLite database. It must already exist.
    #[arg(long)]
    db: PathBuf,
    /// `<metabase_db_id>=<database_slug>`: moves that database's questions
    /// onto the mijhar database. Repeat for each database.
    #[arg(long = "map", value_name = "ID=SLUG", value_parser = parse_map)]
    maps: Vec<(i64, String)>,
    /// Write to the database.
    #[arg(long)]
    apply: bool,
    /// Write nothing, which is also what happens without `--apply`.
    #[arg(long, conflicts_with = "apply")]
    dry_run: bool,
    /// Also save the report to this file.
    #[arg(long, value_name = "PATH")]
    report: Option<PathBuf>,
}

#[derive(Debug, thiserror::Error)]
enum ImportError {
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
    #[error("could not write the report to {path}")]
    Report {
        path: PathBuf,
        #[source]
        source: io::Error,
    },
    #[error("could not start the async runtime")]
    Runtime(#[source] io::Error),
}

fn main() -> ExitCode {
    tracing_subscriber::fmt()
        .with_writer(io::stderr)
        .with_max_level(tracing::Level::INFO)
        .init();
    match run(Cli::parse()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            let source = std::error::Error::source(&err).map(ToString::to_string);
            tracing::error!(error = %err, source, "metabase-import failed");
            ExitCode::FAILURE
        }
    }
}

fn run(cli: Cli) -> Result<(), ImportError> {
    let export = export::read(&cli.export)?;
    // `db::open` would create a missing file, which a dry run must not do.
    if !cli.db.is_file() {
        return Err(ImportError::NoDatabase(cli.db));
    }
    // One thread: the import is a short sequence of SQLite writes.
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(ImportError::Runtime)?;
    let apply = cli.apply && !cli.dry_run;
    let plan = runtime.block_on(import(&cli, &export, apply))?;
    let text = Report {
        plan: &plan,
        applied: apply,
    }
    .to_string();
    if let Some(path) = &cli.report {
        save(path, &text)?;
    }
    // The report is the output the user asked for, so it goes to stdout;
    // a closed pipe is not worth failing the import over.
    let _ = io::stdout().lock().write_all(text.as_bytes());
    Ok(())
}

/// Plans against the database, and with `apply` writes the new projects, the
/// folders, the saved questions and then the dashboards. The plan is made
/// twice then: the first time the new projects have placeholder ids, which
/// says which of them a question moves into; the second has their real ids,
/// so no placeholder is written. More folders or saved questions than mijhar
/// holds stop it before the first write.
async fn import(cli: &Cli, export: &Export, apply: bool) -> Result<Plan, ImportError> {
    let pool = bi_store::db::open(&cli.db)
        .await
        .map_err(ImportError::Open)?;
    let mut targets = store::targets(&pool, &cli.maps).await?;
    let known = project_repo::list(&pool)
        .await
        .map_err(StoreStepError::from)?;
    let mut resolved = projects::resolve(export, &targets, &known);
    targets.extend(resolved.targets());
    let (mut plan, existing) = planned(&pool, export, &targets).await?;
    plan.folders.check(existing.held)?;
    plan.questions.check(existing.saved)?;
    resolved.mark_used(&plan);
    plan.mailed = mailed(&pool, export, &plan).await?;
    if apply {
        store::create_projects(&pool, &mut resolved)
            .await
            .map_err(StoreStepError::from)?;
        targets.extend(resolved.targets());
        let (mut written, existing) = planned(&pool, export, &targets).await?;
        written.mailed = mailed(&pool, export, &written).await?;
        store::apply(&pool, &mut written, &existing).await?;
        mailings::apply(&pool, &written.mailed).await?;
        plan = written;
    }
    pool.close().await;
    plan.projects = resolved;
    Ok(plan)
}

/// The alerts and reports of `plan`, from what mijhar holds before it is
/// written.
async fn mailed(
    pool: &SqlitePool,
    export: &Export,
    plan: &Plan,
) -> Result<mailings::Mailed, ImportError> {
    let state = mailings::state(pool, &plan.boards).await?;
    Ok(mailings::plan(export, plan, &state))
}

async fn planned(
    pool: &SqlitePool,
    export: &Export,
    targets: &Targets,
) -> Result<(Plan, Existing), ImportError> {
    let existing = store::existing(pool, targets)
        .await
        .map_err(StoreStepError::from)?;
    Ok((plan::plan(export, targets, &existing), existing))
}

fn save(path: &Path, text: &str) -> Result<(), ImportError> {
    std::fs::write(path, text).map_err(|source| ImportError::Report {
        path: path.to_owned(),
        source,
    })
}

fn parse_map(value: &str) -> Result<(i64, String), String> {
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
    fn map_reads_id_and_slug() {
        assert_eq!(parse_map("2=shop"), Ok((2, "shop".to_owned())));
        assert_eq!(parse_map(" 2 = shop "), Ok((2, "shop".to_owned())));
        assert!(parse_map("shop").is_err());
        assert!(parse_map("x=shop").is_err());
        assert!(parse_map("2=").is_err());
    }
}
