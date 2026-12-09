//! Captures every tracing event, at every level and from every library, so a
//! test can search the log for text that must never appear in it.
//!
//! One subscriber is installed for the whole test process and routes each
//! event to the capture of the thread that wrote it. A subscriber installed
//! per test would race with the other tests over which events are enabled,
//! and a capture would silently miss some.

use std::io;
use std::sync::{Arc, Mutex, Once, PoisonError};
use std::thread::{self, ThreadId};

static INSTALL: Once = Once::new();
static CAPTURES: Mutex<Vec<(Owner, Capture)>> = Mutex::new(Vec::new());

/// Whose events a capture takes.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Owner {
    /// The thread that started it.
    Thread(ThreadId),
    /// Every thread whose name starts with this, for work that runs on a
    /// thread of its own, such as the `sqlx` SQLite workers.
    Named(&'static str),
}

impl Owner {
    fn owns(self, id: ThreadId, name: Option<&str>) -> bool {
        match self {
            Self::Thread(owner) => owner == id,
            Self::Named(prefix) => name.is_some_and(|name| name.starts_with(prefix)),
        }
    }
}

#[derive(Clone, Default)]
pub struct Capture(Arc<Mutex<Vec<u8>>>);

/// Stops the capture when dropped.
pub struct Guard(Owner);

impl Capture {
    /// Captures what the current thread logs until the guard drops. The tests
    /// that use it run on a single-threaded runtime, so the tasks they start
    /// log from this thread too.
    pub fn start() -> (Self, Guard) {
        Self::start_for(Owner::Thread(thread::current().id()))
    }

    /// Captures what the threads named `prefix…` log. A test makes them by
    /// opening a pool with that thread name, so only its queries are seen and
    /// not those of tests running at the same time.
    pub fn start_for_threads(prefix: &'static str) -> (Self, Guard) {
        Self::start_for(Owner::Named(prefix))
    }

    fn start_for(owner: Owner) -> (Self, Guard) {
        INSTALL.call_once(|| {
            let subscriber = tracing_subscriber::fmt()
                .with_max_level(tracing::Level::TRACE)
                .with_ansi(false)
                .with_writer(|| Router)
                .finish();
            // Another subscriber would mean the process is not a test run.
            let _ = tracing::subscriber::set_global_default(subscriber);
        });
        let capture = Self::default();
        captures().push((owner, capture.clone()));
        (capture, Guard(owner))
    }

    pub fn text(&self) -> String {
        let bytes = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        String::from_utf8_lossy(&bytes).into_owned()
    }
}

impl Drop for Guard {
    fn drop(&mut self) {
        captures().retain(|(id, _)| *id != self.0);
    }
}

fn captures() -> std::sync::MutexGuard<'static, Vec<(Owner, Capture)>> {
    CAPTURES.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Writes an event into the capture of the calling thread, if it has one.
struct Router;

impl io::Write for Router {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let current = thread::current();
        let found = captures()
            .iter()
            .find(|(owner, _)| owner.owns(current.id(), current.name()))
            .map(|(_, capture)| capture.clone());
        if let Some(capture) = found {
            capture
                .0
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .extend_from_slice(buf);
        }
        Ok(buf.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}
