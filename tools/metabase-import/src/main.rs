//! The developer's entry to the import: reads a folder the export script
//! wrote. `mijhar import-metabase` is the same import with the export built in.

use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use clap::Parser;
use metabase_import::{ImportError, Options, import_folder, parse_map};

/// Import questions and dashboards from a Metabase export folder.
/// Only --apply saves imported content. Even a preview applies pending migrations
/// to the Mijhar database. Back it up before the first preview.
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
    /// Save the imported content in Mijhar.
    #[arg(long)]
    apply: bool,
    /// Preview the import without saving its content (default).
    #[arg(long, conflicts_with = "apply")]
    dry_run: bool,
    /// Save the report even in preview, overwriting any existing file.
    /// Choose a separate private path.
    #[arg(long, value_name = "PATH")]
    report: Option<PathBuf>,
}

#[derive(Debug, thiserror::Error)]
enum CliError {
    #[error(transparent)]
    Import(#[from] ImportError),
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

fn run(cli: Cli) -> Result<(), CliError> {
    // One thread: the import is a short sequence of SQLite writes.
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(CliError::Runtime)?;
    let options = Options {
        db: cli.db,
        maps: cli.maps,
        apply: cli.apply && !cli.dry_run,
    };
    let text = runtime.block_on(import_folder(&cli.export, &options))?;
    if let Some(path) = &cli.report {
        save(path, &text)?;
    }
    // The report is the output the user asked for, so it goes to stdout;
    // a closed pipe is not worth failing the import over.
    let _ = io::stdout().lock().write_all(text.as_bytes());
    Ok(())
}

fn save(path: &Path, text: &str) -> Result<(), CliError> {
    std::fs::write(path, text).map_err(|source| CliError::Report {
        path: path.to_owned(),
        source,
    })
}
