//! Catches every tracing event of the current thread, at every level and from
//! every library, so a live test can search the log for text that must not be
//! in it. The engine has no `tracing-subscriber` to do it with.
use std::fmt::{self, Write as _};
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

use tracing::field::{Field, Visit};
use tracing::span::{Attributes, Id, Record};
#[cfg(any(feature = "live-db", feature = "live-postgres"))]
use tracing::subscriber::DefaultGuard;
use tracing::{Event, Metadata, Subscriber};

/// What a test searches for. A comment, so it changes no result.
#[cfg(any(feature = "live-db", feature = "live-postgres"))]
pub(crate) const MARKER: &str = "MIJHAR_LOG_MARKER";

struct Lines(Arc<Mutex<String>>);

impl Visit for Lines {
    fn record_debug(&mut self, field: &Field, value: &dyn fmt::Debug) {
        let mut text = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let _ = write!(text, " {}={value:?}", field.name());
    }
}

pub(crate) struct Probe(Arc<Mutex<String>>);

impl Subscriber for Probe {
    fn enabled(&self, _: &Metadata<'_>) -> bool {
        true
    }

    fn new_span(&self, _: &Attributes<'_>) -> Id {
        Id::from_u64(1)
    }

    fn record(&self, _: &Id, _: &Record<'_>) {}

    fn record_follows_from(&self, _: &Id, _: &Id) {}

    fn event(&self, event: &Event<'_>) {
        let meta = event.metadata();
        let mut text = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let _ = write!(text, "\n{} {}:", meta.level(), meta.target());
        drop(text);
        event.record(&mut Lines(Arc::clone(&self.0)));
    }

    fn enter(&self, _: &Id) {}

    fn exit(&self, _: &Id) {}
}

/// Captures what this thread logs until the guard drops. The tests that
/// use it run on a single-threaded runtime, so the pool's tasks log from
/// this thread too.
#[cfg(any(feature = "live-db", feature = "live-postgres"))]
pub(crate) fn capture() -> (Log, DefaultGuard) {
    let text = Arc::new(Mutex::new(String::new()));
    let guard = tracing::subscriber::set_default(Probe(Arc::clone(&text)));
    (Log(text), guard)
}

/// Captures what every thread logs, for the rest of the process. SQLite's
/// work, and `sqlx`'s log of it, happens on a thread of its own, which a
/// guard on the test's thread does not reach. Whoever uses it searches for
/// a text no other test writes.
pub(crate) fn capture_all_threads() -> Log {
    static ALL: OnceLock<Arc<Mutex<String>>> = OnceLock::new();
    let text = ALL.get_or_init(|| {
        let text = Arc::new(Mutex::new(String::new()));
        // Only one global subscriber can be set; none other is.
        let _ = tracing::subscriber::set_global_default(Probe(Arc::clone(&text)));
        text
    });
    Log(Arc::clone(text))
}

pub(crate) struct Log(Arc<Mutex<String>>);

impl Log {
    pub(crate) fn text(&self) -> String {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

#[cfg(any(feature = "live-db", feature = "live-postgres"))]
pub(crate) use runs::run_logged;

#[cfg(any(feature = "live-db", feature = "live-postgres"))]
mod runs {
    use super::{MARKER, capture};
    use crate::executor::{Execution, Format, Query, execute};
    use crate::limits::{Limits, QueryLimiter};
    use crate::source::{Connection, ProjectSource, SourceKind, Sources};

    /// One run through the whole engine path, as the server makes it, and
    /// the log it wrote.
    pub(crate) async fn run_logged(kind: SourceKind, db_name: &str) -> (Execution, String) {
        let (log, _guard) = capture();
        let project = ProjectSource {
            id: 7,
            kind,
            connection: Connection::EnvUrl("MIJHAR_TEST_URL".to_owned()),
            db_name: db_name.to_owned(),
            max_connections: 1,
            limits: Limits {
                max_rows: 10,
                max_bytes: 1 << 16,
            },
            query_timeout: std::time::Duration::from_secs(5),
        };
        let sql = format!("SELECT /* {MARKER} */ n FROM numbers WHERE n <= 3");
        let query = Query {
            sql: &sql,
            vars: &[],
            format: Format::Json,
        };
        let execution = execute(&Sources::new(), &QueryLimiter::new(4), &project, &query).await;
        (execution, log.text())
    }
}
