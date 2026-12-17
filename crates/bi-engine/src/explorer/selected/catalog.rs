use super::{
    EngineError, ProjectSource, SemaphorePermit, Sources, check_project, executor, identifier,
    mysql_pool, projection, valid_text,
};

#[derive(Debug, PartialEq, Eq)]
pub struct ChoiceTable {
    pub name: String,
    pub columns: Vec<ChoiceColumn>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct ChoiceColumn {
    pub name: String,
    pub column_type: String,
}

/// Administrative discovery must resolve the current target even if a previous
/// connection and catalog remain cached under the same project id.
pub async fn choices(
    _sources: &Sources,
    _slot: &SemaphorePermit<'_>,
    project: &ProjectSource,
) -> Result<Vec<ChoiceTable>, EngineError> {
    check_project(project)?;
    let deadline = executor::deadline(project);
    let pool = mysql_pool(&Sources::new(), project)?;
    projection::choices(&pool, &project.db_name, deadline).await
}

pub(crate) fn choice_identifier(name: &str) -> bool {
    identifier(name)
}

pub(crate) fn choice_type(physical: &str) -> bool {
    valid_text(physical)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::limits::{Limits, QueryLimiter};
    use crate::source::{Connection, SourceKind};
    use std::time::Duration;

    #[tokio::test]
    async fn unsupported_sources_are_rejected_before_connection_resolution() {
        let sources = Sources::new();
        let limiter = QueryLimiter::new(1);
        let slot = limiter.acquire().await.unwrap();
        for kind in [SourceKind::Postgres, SourceKind::Sqlite] {
            let project = ProjectSource {
                id: 1,
                kind,
                db_name: "sample".into(),
                connection: Connection::Fields {
                    host: String::new(),
                    port: 0,
                    user: String::new(),
                    password: None,
                },
                max_connections: 1,
                query_timeout: Duration::from_secs(1),
                limits: Limits {
                    max_rows: 1,
                    max_bytes: 1024,
                },
            };
            assert!(matches!(
                choices(&sources, &slot, &project).await,
                Err(EngineError::SourceKindUnsupported)
            ));
        }
    }
}
