//! A stopped server leaves its database as one file: the WAL is merged and
//! removed, so a backup or restore can copy `mijhar.db` alone.

#![cfg(unix)]

use std::io::{self, BufRead, BufReader};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// The shutdown bound in `main.rs` is 5 seconds; a stop slower than this
/// means the close waited on something it should not.
const STOP_LIMIT: Duration = Duration::from_secs(10);

#[test]
fn sigterm_merges_the_wal_into_the_database() -> io::Result<()> {
    assert_graceful_shutdown("TERM")
}

#[test]
fn sigint_merges_the_wal_into_the_database() -> io::Result<()> {
    assert_graceful_shutdown("INT")
}

fn assert_graceful_shutdown(signal: &str) -> io::Result<()> {
    let dir = tempfile::tempdir()?;
    let db = dir.path().join("mijhar.db");
    let wal = dir.path().join("mijhar.db-wal");
    // Port 0 on loopback: the test needs a listening server, not the network.
    let mut server = Command::new(env!("CARGO_BIN_EXE_mijhar"))
        .env_clear()
        .env("DATABASE_PATH", &db)
        .env("BIND_ADDR", "127.0.0.1:0")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    // Kept open to the end, so the server's last log lines do not hit a
    // closed pipe.
    let stdout = server
        .stdout
        .take()
        .ok_or_else(|| io::Error::other("no stdout"))?;
    let mut log = BufReader::new(stdout).lines();
    let listening = log
        .by_ref()
        .map_while(Result::ok)
        .any(|line| line.contains("listening"));
    assert!(listening, "server exited before listening");
    // The migrations at startup are the writes; they sit in the WAL until
    // a checkpoint.
    assert!(std::fs::metadata(&wal)?.len() > 0);

    // A supervisor can send the signal as soon as it sees "listening".
    let started = Instant::now();
    let sent = Command::new("kill")
        .args([format!("-{signal}"), server.id().to_string()])
        .status()?;
    assert!(sent.success());
    let status = loop {
        if let Some(status) = server.try_wait()? {
            break status;
        }
        if started.elapsed() > STOP_LIMIT {
            server.kill()?;
            server.wait()?;
            return Err(io::Error::new(
                io::ErrorKind::TimedOut,
                format!("server still running {STOP_LIMIT:?} after SIG{signal}"),
            ));
        }
        std::thread::sleep(Duration::from_millis(50));
    };

    assert!(
        status.success(),
        "SIG{signal} led to {status}, WAL present: {}",
        wal.exists()
    );
    assert!(!wal.try_exists()?, "WAL left after shutdown");
    assert!(std::fs::metadata(&db)?.len() > 0);
    Ok(())
}
