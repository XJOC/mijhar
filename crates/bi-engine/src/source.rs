//! Project databases: which engine each one runs on, and one connection pool
//! per project, opened on the first query and dropped when the project
//! changes. The `match` on `SourceKind` here is the only place outside an
//! engine folder that knows which engine it is talking to.

use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;

use sqlx::mysql::MySqlPool;
use tokio::time::Instant;

use crate::EngineError;
use crate::executor::Format;
use crate::limits::{Limits, Output};
use crate::mysql::{self, session};
use crate::template::Rendered;

/// Engines a project can use. A variant is added when its engine is built.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceKind {
    MySql,
}

impl SourceKind {
    /// Reads `projects.kind`. The schema already lists engines that are not
    /// built yet; those are refused here.
    pub fn from_name(kind: &str) -> Result<Self, EngineError> {
        match kind {
            "mysql" => Ok(Self::MySql),
            _ => Err(EngineError::SourceKindUnsupported),
        }
    }
}

/// What the engine needs to know about a project. The server fills it from
/// the project row; the engine does not know `bi-store`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProjectSource {
    pub id: i64,
    pub kind: SourceKind,
    /// Name of the environment variable that holds the connection URL.
    pub env_url_key: String,
    /// The only database the project's queries may name.
    pub db_name: String,
    pub max_connections: u32,
    pub limits: Limits,
    pub query_timeout: Duration,
}

/// A project's pool. Cloning shares the same connections.
#[derive(Debug, Clone)]
pub(crate) enum Pool {
    MySql(MySqlPool),
}

impl Pool {
    /// Runs the rendered query and writes its rows in `format`. Stops at
    /// `deadline` even if the server has not stopped the query.
    pub(crate) async fn read(
        &self,
        rendered: &Rendered,
        limits: Limits,
        format: Format,
        deadline: Instant,
    ) -> Result<Output, EngineError> {
        match self {
            Self::MySql(pool) => mysql::read::read(pool, rendered, limits, format, deadline).await,
        }
    }

    async fn close(&self) {
        match self {
            Self::MySql(pool) => pool.close().await,
        }
    }
}

/// One pool per project. The map holds at most one entry per project the
/// server has queried, so its size is bounded by the project count.
#[derive(Debug, Default)]
pub struct Sources {
    pools: Mutex<HashMap<i64, Pool>>,
}

impl Sources {
    pub fn new() -> Self {
        Self::default()
    }

    /// The project's pool, opened on first use with the project's current
    /// settings. Opening does not connect: the first query does.
    pub(crate) fn pool(&self, project: &ProjectSource) -> Result<Pool, EngineError> {
        let mut pools = self.pools.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(pool) = pools.get(&project.id) {
            return Ok(pool.clone());
        }
        let pool = open(project)?;
        pools.insert(project.id, pool.clone());
        Ok(pool)
    }

    /// Forgets the project's pool at once, so the next query opens a new one
    /// with the project's new settings. The returned future closes the old
    /// pool: idle connections at once, running queries when they end (each
    /// within its timeout). A caller that must not wait can spawn it.
    pub fn invalidate(&self, project_id: i64) -> impl Future<Output = ()> + Send + use<> {
        let removed = self
            .pools
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&project_id);
        async move {
            if let Some(pool) = removed {
                pool.close().await;
            }
        }
    }
}

fn open(project: &ProjectSource) -> Result<Pool, EngineError> {
    let Ok(url) = std::env::var(&project.env_url_key) else {
        // The variable's name stays out of the error: the admin knows it from
        // the project settings, and the user has no use for it.
        tracing::warn!(project_id = project.id, "project connection URL is not set");
        return Err(EngineError::SourceNotConfigured);
    };
    match project.kind {
        SourceKind::MySql => {
            let options = session::connect_options(&url)?;
            Ok(Pool::MySql(session::pool(
                options,
                project.max_connections,
                project.query_timeout,
            )))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project(id: i64, env_url_key: &str, max_connections: u32) -> ProjectSource {
        ProjectSource {
            id,
            kind: SourceKind::MySql,
            env_url_key: env_url_key.to_owned(),
            db_name: "mijhar_test".to_owned(),
            max_connections,
            limits: Limits {
                max_rows: 10,
                max_bytes: 1 << 16,
            },
            query_timeout: Duration::from_secs(5),
        }
    }

    #[test]
    fn engines_not_built_yet_are_refused() {
        assert_eq!(SourceKind::from_name("mysql"), Ok(SourceKind::MySql));
        for kind in ["postgres", "sqlite", "MYSQL", ""] {
            assert_eq!(
                SourceKind::from_name(kind),
                Err(EngineError::SourceKindUnsupported)
            );
        }
    }

    #[test]
    fn a_missing_variable_is_not_named_in_the_error() {
        let key = "MIJHAR_TEST_VARIABLE_THAT_IS_NEVER_SET";
        let error = Sources::new().pool(&project(1, key, 1)).unwrap_err();
        assert_eq!(error, EngineError::SourceNotConfigured);
        assert!(!error.to_string().contains(key));
        assert!(!error.code().contains(key));
    }

    #[cfg(feature = "live-db")]
    mod live {
        use super::*;

        const URL_KEY: &str = "MIJHAR_TEST_URL";

        fn mysql(pool: Pool) -> MySqlPool {
            match pool {
                Pool::MySql(pool) => pool,
            }
        }

        #[tokio::test]
        async fn two_projects_do_not_share_a_pool() {
            let sources = Sources::new();
            let a = mysql(sources.pool(&project(1, URL_KEY, 1)).unwrap());
            let b = mysql(sources.pool(&project(2, URL_KEY, 1)).unwrap());
            let _held = a.acquire().await.unwrap();
            // A's only connection is taken; B still gets one of its own.
            let other = tokio::time::timeout(Duration::from_secs(5), b.acquire()).await;
            assert!(other.unwrap().is_ok());
            assert_eq!((a.size(), b.size()), (1, 1));
            // Asking again for A gives the same pool, not a new one.
            let again = mysql(sources.pool(&project(1, URL_KEY, 1)).unwrap());
            assert_eq!(again.size(), 1);
        }

        #[tokio::test]
        async fn invalidating_opens_a_new_pool_with_the_new_settings() {
            let sources = Sources::new();
            let old = mysql(sources.pool(&project(1, URL_KEY, 1)).unwrap());
            drop(old.acquire().await.unwrap());

            let changed = project(1, URL_KEY, 3);
            let cached = mysql(sources.pool(&changed).unwrap());
            assert_eq!(cached.options().get_max_connections(), 1);

            sources.invalidate(1).await;
            assert!(old.is_closed());
            let new = mysql(sources.pool(&changed).unwrap());
            assert_eq!(new.options().get_max_connections(), 3);
            assert!(!new.is_closed());
            drop(new.acquire().await.unwrap());
        }
    }
}
