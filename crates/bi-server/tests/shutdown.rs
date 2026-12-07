//! A stopped server leaves its database as one file: the WAL is merged and
//! removed, so a backup or restore can copy `mijhar.db` alone.

#![cfg(unix)]

use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// The shutdown bound in `main.rs` is 5 seconds; a stop slower than this
/// means the close waited on something it should not.
const STOP_LIMIT: Duration = Duration::from_secs(10);

#[test]
fn sigterm_merges_the_wal_into_the_database() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("mijhar.db");
    let wal = dir.path().join("mijhar.db-wal");
    // Port 0 on loopback: the test needs a listening server, not the network.
    let mut server = Command::new(env!("CARGO_BIN_EXE_mijhar"))
        .env("DATABASE_PATH", &db)
        .env("BIND_ADDR", "127.0.0.1:0")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    // Kept open to the end, so the server's last log lines do not hit a
    // closed pipe.
    let mut log = BufReader::new(server.stdout.take().unwrap()).lines();
    let listening = log
        .by_ref()
        .map_while(Result::ok)
        .any(|line| line.contains("listening"));
    assert!(listening, "server exited before listening");
    // The migrations at startup are the writes; they sit in the WAL until
    // a checkpoint.
    assert!(std::fs::metadata(&wal).unwrap().len() > 0);

    let started = Instant::now();
    let sent = Command::new("kill")
        .args(["-TERM", &server.id().to_string()])
        .status()
        .unwrap();
    assert!(sent.success());
    let status = loop {
        if let Some(status) = server.try_wait().unwrap() {
            break status;
        }
        if started.elapsed() > STOP_LIMIT {
            server.kill().unwrap();
            panic!("server still running {STOP_LIMIT:?} after SIGTERM");
        }
        std::thread::sleep(Duration::from_millis(50));
    };

    assert!(status.success());
    assert!(!wal.exists(), "WAL left after shutdown");
    assert!(std::fs::metadata(&db).unwrap().len() > 0);
}
