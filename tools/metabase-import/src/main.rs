//! Moves Metabase SQL dashboards into mijhar. Reads an export folder and the
//! mijhar SQLite file; never connects to Metabase or MySQL.

mod classify;
mod convert;
mod dashboard_filters;
mod export;
mod field_filter;
// Not used by the import until the translator is wired in.
#[allow(dead_code)]
mod mbql;
mod plan;
mod report;
mod sql_scan;
mod store;
mod tags;

use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use clap::Parser;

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
    /// `<metabase_db_id>=<project_slug>`: moves that database's questions into
    /// the project. Repeat for each database.
    #[arg(long = "map", value_name = "ID=SLUG", value_parser = parse_map)]
    maps: Vec<(i64, String)>,
    /// Write to the database.
    #[arg(long)]
    apply: bool,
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
    let plan = runtime.block_on(async {
        let pool = bi_store::db::open(&cli.db)
            .await
            .map_err(ImportError::Open)?;
        let targets = store::targets(&pool, &cli.maps).await?;
        let existing = store::existing(&pool, &targets)
            .await
            .map_err(StoreStepError::from)?;
        let plan = plan::plan(&export, &targets, &existing);
        if cli.apply {
            store::apply(&pool, &plan, &existing)
                .await
                .map_err(StoreStepError::from)?;
        }
        pool.close().await;
        Ok::<_, ImportError>(plan)
    })?;
    let text = Report {
        plan: &plan,
        applied: cli.apply,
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
