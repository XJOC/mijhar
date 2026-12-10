//! `mijhar import-metabase`: where the key comes from and what is printed.
//! Reading Metabase and writing mijhar are `metabase_import`'s.

use std::io::{self, IsTerminal, Write};
use std::path::Path;
use std::process::{Command, Stdio};

use metabase_import::fetch::{FetchError, Metabase, Secret, Summary};
use metabase_import::{ImportError, Options, import_from, parse_map};

use crate::cli::read_password_line;

/// Echo off for one line. The prompt (`$1`) is printed only after that, so a
/// key pasted the moment it shows is not echoed. The trap turns echo on again
/// also when the line is interrupted, which this process could not do after
/// dying on Ctrl-C.
const HIDDEN_READ: &str = "trap 'stty echo' EXIT; trap 'exit 130' INT TERM HUP; \
    stty -echo && printf '%s\\n' \"$1\" >&2 && IFS= read -r secret && printf '%s' \"$secret\"";

const PROMPT: &str =
    "Paste the Metabase API key (or session value) and press Enter. Nothing is shown.";

#[derive(Debug, clap::Args)]
pub struct ImportArgs {
    /// Metabase's address, such as https://metabase.example.com
    #[arg(long)]
    url: String,
    /// Move the questions of one Metabase database onto a database mijhar
    /// already has, as `<metabase_db_id>=<database_slug>`. Repeat for each.
    #[arg(long = "map", value_name = "ID=SLUG", value_parser = parse_map)]
    maps: Vec<(i64, String)>,
    /// Write. Without it nothing is written and the report shows what would
    /// happen.
    #[arg(long)]
    apply: bool,
}

#[derive(Debug, thiserror::Error)]
pub enum ImportCommandError {
    #[error(
        "no API key: set METABASE_API_KEY, or run with `docker exec -it` and paste it when asked"
    )]
    NoSecret,
    #[error("could not read the key without showing it: set METABASE_API_KEY instead")]
    Hidden,
    #[error(transparent)]
    Fetch(#[from] FetchError),
    #[error(transparent)]
    Import(#[from] ImportError),
    #[error("stopped: run the command again to finish")]
    Interrupted,
}

/// `METABASE_API_KEY`, `METABASE_SESSION`, or one line from standard input,
/// not shown when it is typed. Never an argument: those are in the process
/// list and the shell history.
pub fn read_secret() -> Result<Secret, ImportCommandError> {
    let from_environment = |name: &str| std::env::var(name).ok();
    secret_from(from_environment, ask).map(Secret::new)
}

fn secret_from(
    variable: impl Fn(&str) -> Option<String>,
    ask: impl FnOnce() -> Result<String, ImportCommandError>,
) -> Result<String, ImportCommandError> {
    let set = ["METABASE_API_KEY", "METABASE_SESSION"]
        .into_iter()
        .find_map(|name| variable(name).filter(|value| !value.trim().is_empty()));
    let value = match set {
        Some(value) => value,
        None => ask()?,
    };
    if value.trim().is_empty() {
        return Err(ImportCommandError::NoSecret);
    }
    Ok(value)
}

fn ask() -> Result<String, ImportCommandError> {
    if !io::stdin().is_terminal() {
        say("reading the key from standard input (`docker exec -it` types it hidden)");
        let line = read_password_line(&mut io::stdin().lock());
        return line.map_err(|_| ImportCommandError::NoSecret);
    }
    let read = Command::new("sh")
        .args(["-c", HIDDEN_READ, "sh", PROMPT])
        .stdin(Stdio::inherit())
        .stderr(Stdio::inherit())
        .stdout(Stdio::piped())
        .output()
        .map_err(|_| ImportCommandError::Hidden)?;
    if !read.status.success() {
        return Err(ImportCommandError::Hidden);
    }
    String::from_utf8(read.stdout).map_err(|_| ImportCommandError::Hidden)
}

/// A line about the run, on standard error so a redirected report stays
/// clean. A closed pipe is not worth failing over.
fn say(line: &str) {
    let _ = writeln!(io::stderr().lock(), "{line}");
}

pub async fn run(db: &Path, args: ImportArgs, secret: Secret) -> Result<(), ImportCommandError> {
    let metabase = Metabase::new(&args.url, secret)?;
    if metabase.is_plain_http() {
        say("warning: http is not encrypted, so the key travels as it is");
    }
    say("reading from Metabase...");
    let options = Options {
        db: db.to_owned(),
        maps: args.maps,
        apply: args.apply,
    };
    // Stopping here drops the import, which removes its temporary folder.
    let (summary, report) = tokio::select! {
        done = import_from(&metabase, &options) => done?,
        () = crate::shutdown_signal() => return Err(ImportCommandError::Interrupted),
        () = hung_up() => return Err(ImportCommandError::Interrupted),
    };
    say(&counts(&summary));
    // The report is the output the user asked for, so it goes to stdout.
    let _ = io::stdout().lock().write_all(report.as_bytes());
    Ok(())
}

/// The terminal closed. Without this the process would die with the export
/// still on the disk.
#[cfg(unix)]
async fn hung_up() {
    use tokio::signal::unix::{SignalKind, signal};

    match signal(SignalKind::hangup()) {
        Ok(mut hangups) => {
            hangups.recv().await;
        }
        Err(_) => std::future::pending().await,
    }
}

#[cfg(not(unix))]
async fn hung_up() {
    std::future::pending().await
}

fn counts(read: &Summary) -> String {
    format!(
        "read {} questions, {} dashboards, {} collections, {} databases, {} alerts and {} \
         subscriptions",
        read.cards,
        read.dashboards,
        read.collections,
        read.databases,
        read.alerts,
        read.subscriptions,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asked(value: &str) -> impl FnOnce() -> Result<String, ImportCommandError> {
        let value = value.to_owned();
        move || Ok(value)
    }

    #[test]
    fn the_key_variable_wins_then_the_session_then_the_line() {
        let both = |name: &str| Some(format!("from {name}"));
        let got = secret_from(both, asked("typed")).unwrap();
        assert_eq!(got, "from METABASE_API_KEY");
        let session = |name: &str| (name == "METABASE_SESSION").then(|| "s".to_owned());
        assert_eq!(secret_from(session, asked("typed")).unwrap(), "s");
        let blank = |_: &str| Some("  ".to_owned());
        assert_eq!(secret_from(blank, asked("typed")).unwrap(), "typed");
        assert!(matches!(
            secret_from(|_| None, asked("")),
            Err(ImportCommandError::NoSecret)
        ));
    }
}
