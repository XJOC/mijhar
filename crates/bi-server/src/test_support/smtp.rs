//! A small SMTP server on a local port, so the tests send real mail over a
//! real socket without a library or a trait in the way. It understands
//! EHLO, AUTH (PLAIN and LOGIN), MAIL, RCPT, DATA, RSET, NOOP and QUIT, keeps
//! what it is sent, and refuses a recipient or a login when told to.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};

use super::TestResult;
use crate::mail::config::{Login, MailConfig, Security, SmtpPassword};

/// What the server is told to do.
#[derive(Debug, Clone, Default)]
pub struct Behaviour {
    /// The login it accepts. Without one it asks for none.
    pub login: Option<(String, String)>,
    /// How many times to refuse each address; `u32::MAX` refuses always.
    pub refuse: HashMap<String, u32>,
    /// Answers every MAIL with a temporary failure, as an overloaded server.
    pub busy: bool,
}

/// One message as the server received it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Received {
    pub from: String,
    pub to: Vec<String>,
    /// The headers and the body, as sent, without the transparency dots.
    pub data: String,
}

impl Received {
    /// The decoded body of the part with this content type (`text/html`),
    /// whatever transfer encoding the message gave it.
    pub fn part(&self, content_type: &str) -> String {
        let Some((_, rest)) = self
            .data
            .split_once(&format!("Content-Type: {content_type}"))
        else {
            return String::new();
        };
        let (head, body) = rest.split_once("\r\n\r\n").unwrap_or((rest, ""));
        let body = body.split("\r\n--").next().unwrap_or_default();
        if head.contains("base64") {
            decode_base64(body)
        } else if head.contains("quoted-printable") {
            decode_quoted_printable(body)
        } else {
            body.to_owned()
        }
    }
}

fn decode_quoted_printable(text: &str) -> String {
    let joined = text.replace("=\r\n", "");
    let bytes = joined.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        let hex = joined
            .get(at + 1..at + 3)
            .and_then(|h| u8::from_str_radix(h, 16).ok());
        match (bytes[at], hex) {
            (b'=', Some(byte)) => {
                out.push(byte);
                at += 3;
            }
            (byte, _) => {
                out.push(byte);
                at += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[derive(Debug, Default)]
struct Shared {
    behaviour: Behaviour,
    messages: Vec<Received>,
    connections: usize,
    /// Every line a client sent, for tests that look at the conversation.
    lines: Vec<String>,
}

pub struct FakeSmtp {
    port: u16,
    shared: Arc<Mutex<Shared>>,
}

impl FakeSmtp {
    pub async fn start(behaviour: Behaviour) -> TestResult<Self> {
        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let port = listener.local_addr()?.port();
        let shared = Arc::new(Mutex::new(Shared {
            behaviour,
            ..Shared::default()
        }));
        let accepting = Arc::clone(&shared);
        tokio::spawn(async move {
            while let Ok((stream, _)) = listener.accept().await {
                lock(&accepting).connections += 1;
                tokio::spawn(serve(stream, Arc::clone(&accepting)));
            }
        });
        Ok(Self { port, shared })
    }

    /// The settings that point the server at this listener.
    pub fn config(&self) -> MailConfig {
        let login = lock(&self.shared)
            .behaviour
            .login
            .clone()
            .map(|(user, password)| Login {
                user,
                password: SmtpPassword::new(password),
            });
        MailConfig {
            host: "127.0.0.1".to_owned(),
            port: self.port,
            security: Security::Plain,
            login,
            from: "Mijhar <reports@example.com>".parse().unwrap(),
        }
    }

    pub fn messages(&self) -> Vec<Received> {
        lock(&self.shared).messages.clone()
    }

    pub fn connections(&self) -> usize {
        lock(&self.shared).connections
    }

    pub fn lines(&self) -> Vec<String> {
        lock(&self.shared).lines.clone()
    }
}

fn lock(shared: &Mutex<Shared>) -> std::sync::MutexGuard<'_, Shared> {
    shared.lock().unwrap_or_else(PoisonError::into_inner)
}

async fn serve(stream: TcpStream, shared: Arc<Mutex<Shared>>) {
    let (read, mut write) = stream.into_split();
    let mut lines = BufReader::new(read).lines();
    let mut session = Session::default();
    let _ = write.write_all(b"220 fake ESMTP ready\r\n").await;
    while let Ok(Some(line)) = lines.next_line().await {
        lock(&shared).lines.push(line.clone());
        if session.in_data {
            session.data_line(&line);
            if session.finished_data() {
                session.in_data = false;
                lock(&shared).messages.push(session.take_message());
                let _ = write.write_all(b"250 2.0.0 queued\r\n").await;
            }
            continue;
        }
        let reply = session.command(&line, &shared);
        if write.write_all(reply.as_bytes()).await.is_err() || reply.starts_with("221") {
            break;
        }
    }
}

#[derive(Default)]
struct Session {
    authenticated: bool,
    /// Waiting for the user name or the password of an AUTH LOGIN, or the
    /// credentials of an AUTH PLAIN that gave none with the command.
    awaiting: Option<Awaiting>,
    from: String,
    to: Vec<String>,
    data: Vec<String>,
    in_data: bool,
}

enum Awaiting {
    Plain,
    LoginUser,
    LoginPassword(String),
}

impl Session {
    fn command(&mut self, line: &str, shared: &Mutex<Shared>) -> String {
        if let Some(step) = self.awaiting.take() {
            return self.credentials(step, line.trim(), shared);
        }
        let upper = line.to_ascii_uppercase();
        let behaviour = lock(shared).behaviour.clone();
        if upper.starts_with("EHLO") || upper.starts_with("HELO") {
            let auth = if behaviour.login.is_some() {
                "250-AUTH PLAIN LOGIN\r\n"
            } else {
                ""
            };
            return format!("250-fake\r\n{auth}250 8BITMIME\r\n");
        }
        if let Some(rest) = upper.strip_prefix("AUTH ") {
            return self.auth(rest, line, shared);
        }
        if upper.starts_with("MAIL FROM:") {
            if behaviour.busy {
                return "451 4.3.0 try again later\r\n".to_owned();
            }
            if behaviour.login.is_some() && !self.authenticated {
                return "530 5.7.0 authentication required\r\n".to_owned();
            }
            self.from = address(line);
            self.to.clear();
            return "250 2.1.0 ok\r\n".to_owned();
        }
        if upper.starts_with("RCPT TO:") {
            let to = address(line);
            let mut state = lock(shared);
            if let Some(left) = state
                .behaviour
                .refuse
                .get_mut(&to)
                .filter(|left| **left > 0)
            {
                *left = left.saturating_sub(1);
                return "550 5.1.1 no such mailbox\r\n".to_owned();
            }
            self.to.push(to);
            return "250 2.1.5 ok\r\n".to_owned();
        }
        if upper.starts_with("DATA") {
            self.in_data = true;
            self.data.clear();
            return "354 go ahead\r\n".to_owned();
        }
        if upper.starts_with("RSET") {
            self.from.clear();
            self.to.clear();
            return "250 2.0.0 reset\r\n".to_owned();
        }
        if upper.starts_with("NOOP") {
            return "250 2.0.0 ok\r\n".to_owned();
        }
        if upper.starts_with("QUIT") {
            return "221 2.0.0 bye\r\n".to_owned();
        }
        "502 5.5.2 not implemented\r\n".to_owned()
    }

    fn auth(&mut self, rest: &str, line: &str, shared: &Mutex<Shared>) -> String {
        if rest.starts_with("PLAIN ") {
            // "AUTH PLAIN " is 11 bytes; the credentials follow in their own case.
            let encoded = line.get(11..).unwrap_or_default();
            return self.credentials(Awaiting::Plain, encoded.trim(), shared);
        }
        match rest.trim() {
            "PLAIN" => {
                self.awaiting = Some(Awaiting::Plain);
                "334 \r\n".to_owned()
            }
            "LOGIN" => {
                self.awaiting = Some(Awaiting::LoginUser);
                "334 VXNlcm5hbWU6\r\n".to_owned()
            }
            _ => "504 5.5.4 mechanism not supported\r\n".to_owned(),
        }
    }

    fn credentials(&mut self, step: Awaiting, encoded: &str, shared: &Mutex<Shared>) -> String {
        let decoded = decode_base64(encoded);
        let wanted = lock(shared).behaviour.login.clone();
        match step {
            Awaiting::Plain => {
                let given: Vec<&str> = decoded.split('\0').collect();
                let ok = matches!(
                    (given.as_slice(), &wanted),
                    ([_, user, password], Some((u, p))) if user == u && password == p
                );
                self.finish_login(ok)
            }
            Awaiting::LoginUser => {
                self.awaiting = Some(Awaiting::LoginPassword(decoded));
                "334 UGFzc3dvcmQ6\r\n".to_owned()
            }
            Awaiting::LoginPassword(user) => {
                let ok = matches!(&wanted, Some((u, p)) if *u == user && *p == decoded);
                self.finish_login(ok)
            }
        }
    }

    fn finish_login(&mut self, ok: bool) -> String {
        self.authenticated = ok;
        if ok {
            "235 2.7.0 accepted\r\n".to_owned()
        } else {
            "535 5.7.8 authentication failed\r\n".to_owned()
        }
    }

    fn data_line(&mut self, line: &str) {
        // A leading dot is doubled on the wire; one dot alone ends the data.
        let line = line
            .strip_prefix('.')
            .filter(|rest| !rest.is_empty())
            .unwrap_or(line);
        self.data.push(line.to_owned());
    }

    fn finished_data(&self) -> bool {
        self.data.last().is_some_and(|line| line == ".")
    }

    fn take_message(&mut self) -> Received {
        self.data.pop();
        Received {
            from: std::mem::take(&mut self.from),
            to: std::mem::take(&mut self.to),
            data: std::mem::take(&mut self.data).join("\r\n"),
        }
    }
}

/// The address inside `<...>` of a MAIL or RCPT line.
fn address(line: &str) -> String {
    let start = line.find('<').map_or(0, |at| at + 1);
    let end = line.rfind('>').unwrap_or(line.len());
    line.get(start..end).unwrap_or_default().to_owned()
}

fn decode_base64(text: &str) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut bytes = Vec::new();
    let (mut buffer, mut bits) = (0u32, 0u32);
    for symbol in text.bytes().filter(|b| *b != b'=') {
        let Some(value) = ALPHABET.iter().position(|a| *a == symbol) else {
            continue;
        };
        buffer = (buffer << 6) | u32::try_from(value).unwrap_or(0);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            bytes.push(u8::try_from((buffer >> bits) & 0xff).unwrap_or(0));
        }
    }
    String::from_utf8_lossy(&bytes).into_owned()
}
