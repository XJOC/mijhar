//! What an open connection holds. Browsers and proxies keep several open, so
//! the server pays for each of them, busy or not.

#![cfg(unix)]

use std::error::Error;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::process::{Child, Command, Stdio};

type R<T> = Result<T, Box<dyn Error>>;

const CONNECTIONS: u64 = 100;
/// The buffers of a connection take about 20 KiB. A copy of the routes would
/// add 250.
const LIMIT_KIB: u64 = 100;

struct Server(Child);

impl Drop for Server {
    fn drop(&mut self) {
        // A server that already stopped is what this wants.
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

impl Server {
    fn resident_kib(&self) -> R<u64> {
        let id = self.0.id().to_string();
        let ps = Command::new("ps")
            .args(["-o", "rss=", "-p", &id])
            .output()?;
        Ok(String::from_utf8(ps.stdout)?.trim().parse()?)
    }
}

/// A connection that got one answer and stays open.
fn connect(addr: &str) -> R<TcpStream> {
    let mut connection = TcpStream::connect(addr)?;
    connection.write_all(b"GET /api/v1/health HTTP/1.1\r\nHost: localhost\r\n\r\n")?;
    let mut status = [0; 12];
    connection.read_exact(&mut status)?;
    assert_eq!(&status, b"HTTP/1.1 200");
    Ok(connection)
}

#[test]
fn an_open_connection_holds_no_copy_of_the_routes() -> R<()> {
    let dir = tempfile::tempdir()?;
    // Port 0 on loopback: the test needs a listening server, not the network.
    let mut server = Server(
        Command::new(env!("CARGO_BIN_EXE_mijhar"))
            .env_clear()
            .env("DATABASE_PATH", dir.path().join("mijhar.db"))
            .env("BIND_ADDR", "127.0.0.1:0")
            .env("NO_COLOR", "1")
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?,
    );
    // Kept to the end, so the server's later log lines do not hit a closed
    // pipe.
    let mut log = BufReader::new(server.0.stdout.take().ok_or("no stdout")?).lines();
    let addr = log
        .by_ref()
        .map_while(Result::ok)
        .find_map(|line| Some(line.split_once("listening addr=")?.1.to_owned()))
        .ok_or("the server ended before it listened")?;
    // The first answer also fills what all connections share.
    let first = connect(&addr)?;
    let before = server.resident_kib()?;

    let others: Vec<TcpStream> = (0..CONNECTIONS).map(|_| connect(&addr)).collect::<R<_>>()?;

    let each = server.resident_kib()?.saturating_sub(before) / CONNECTIONS;
    assert!(each < LIMIT_KIB, "{each} KiB for each open connection");
    drop((first, others));
    Ok(())
}
