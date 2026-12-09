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
static CAPTURES: Mutex<Vec<(ThreadId, Capture)>> = Mutex::new(Vec::new());

#[derive(Clone, Default)]
pub struct Capture(Arc<Mutex<Vec<u8>>>);

/// Stops the capture when dropped.
pub struct Guard(ThreadId);

impl Capture {
    /// Captures what the current thread logs until the guard drops. The tests
    /// that use it run on a single-threaded runtime, so the tasks they start
    /// log from this thread too.
    pub fn start() -> (Self, Guard) {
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
        let id = thread::current().id();
        captures().push((id, capture.clone()));
        (capture, Guard(id))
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

fn captures() -> std::sync::MutexGuard<'static, Vec<(ThreadId, Capture)>> {
    CAPTURES.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Writes an event into the capture of the calling thread, if it has one.
struct Router;

impl io::Write for Router {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let id = thread::current().id();
        let found = captures()
            .iter()
            .find(|(owner, _)| *owner == id)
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
