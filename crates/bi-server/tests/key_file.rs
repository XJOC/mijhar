//! A server started without `SECRET_KEY` keeps its key in `secret.key` next
//! to its database: made on the first start, read again on every later one,
//! and never printed.

#![cfg(unix)]

use std::io::{BufRead, BufReader};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use std::process::{Child, Command, ExitStatus, Stdio};
use std::time::{Duration, Instant};

type R<T> = Result<T, Box<dyn std::error::Error>>;

const KEY: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const EXIT_LIMIT: Duration = Duration::from_secs(10);

/// Killed when dropped, so a failed assertion leaves no server running.
struct Server(Child);

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// Starts the server on a free loopback port and reads its log until it
/// listens or exits. Returns the server, the lines read and whether it listens.
fn start(dir: &Path, secret_key: Option<&str>) -> R<(Server, Vec<String>, bool)> {
    let mut command = Command::new(env!("CARGO_BIN_EXE_mijhar"));
    command
        .env("DATABASE_PATH", dir.join("mijhar.db"))
        .env("BIND_ADDR", "127.0.0.1:0")
        // `just` loads the developer's settings file into the environment.
        .env_remove("SECRET_KEY")
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    if let Some(key) = secret_key {
        command.env("SECRET_KEY", key);
    }
    let mut server = Server(command.spawn()?);
    let stdout = server.0.stdout.take().ok_or("no stdout")?;
    let mut lines = Vec::new();
    let mut listening = false;
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        listening = line.contains("listening");
        lines.push(line);
        if listening {
            break;
        }
    }
    Ok((server, lines, listening))
}

fn wait(server: &mut Server) -> R<ExitStatus> {
    let started = Instant::now();
    loop {
        if let Some(status) = server.0.try_wait()? {
            return Ok(status);
        }
        if started.elapsed() > EXIT_LIMIT {
            return Err("server still running".into());
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

#[test]
fn the_first_start_makes_the_key_file_and_the_next_one_reads_it() {
    let dir = tempfile::tempdir().unwrap();
    let key_file = dir.path().join("secret.key");

    let (first, log, listening) = start(dir.path(), None).unwrap();
    assert!(listening, "{log:?}");
    drop(first);

    let key = std::fs::read_to_string(&key_file).unwrap();
    assert_eq!(key.trim_end().len(), 64);
    let mode = std::fs::metadata(&key_file).unwrap().permissions().mode();
    assert_eq!(mode & 0o777, 0o600);
    let log = log.join("\n");
    assert!(!log.contains(key.trim_end()), "{log}");
    assert!(log.contains("secret.key"), "{log}");
    assert!(log.contains("back it up separately"), "{log}");

    let (second, log, listening) = start(dir.path(), None).unwrap();
    assert!(listening, "{log:?}");
    drop(second);
    assert_eq!(std::fs::read_to_string(&key_file).unwrap(), key);
}

#[test]
fn secret_key_from_the_environment_wins_and_no_file_is_made() {
    let dir = tempfile::tempdir().unwrap();

    let (server, log, listening) = start(dir.path(), Some(KEY)).unwrap();
    assert!(listening, "{log:?}");
    drop(server);

    assert!(!dir.path().join("secret.key").exists());
    assert!(!log.join("\n").contains("secret.key"));
}

#[test]
fn a_damaged_key_file_stops_the_start_and_names_the_file() {
    let dir = tempfile::tempdir().unwrap();
    let key_file = dir.path().join("secret.key");
    std::fs::write(&key_file, "not a key").unwrap();

    let (mut server, log, listening) = start(dir.path(), None).unwrap();
    assert!(!listening, "{log:?}");
    let status = wait(&mut server).unwrap();

    assert!(!status.success());
    let log = log.join("\n");
    assert!(log.contains(&key_file.display().to_string()), "{log}");
    assert!(log.contains("64 hexadecimal characters"), "{log}");
    assert_eq!(std::fs::read_to_string(&key_file).unwrap(), "not a key");
    // The start stopped before the database was opened.
    assert!(!dir.path().join("mijhar.db").exists());
}
