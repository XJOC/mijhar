use sqlx::error::ErrorKind;

/// Errors returned by the store. `code()` is the stable identifier the web
/// layer exposes; the wrapped `sqlx` error is kept only as a source for logs.
#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("record not found")]
    NotFound,
    #[error("record still has children")]
    NotEmpty,
    #[error("record conflicts with an existing one")]
    Conflict,
    #[error("database error")]
    Database(#[source] sqlx::Error),
    #[error("migration failed")]
    Migrate(#[from] sqlx::migrate::MigrateError),
}

impl StoreError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::NotFound => "not_found",
            Self::NotEmpty => "not_empty",
            Self::Conflict => "conflict",
            Self::Database(_) | Self::Migrate(_) => "internal",
        }
    }
}

impl From<sqlx::Error> for StoreError {
    fn from(err: sqlx::Error) -> Self {
        match &err {
            sqlx::Error::RowNotFound => Self::NotFound,
            sqlx::Error::Database(db) => match db.kind() {
                ErrorKind::UniqueViolation => Self::Conflict,
                // On insert or update this means the parent row does not exist.
                ErrorKind::ForeignKeyViolation => Self::NotFound,
                _ => Self::Database(err),
            },
            _ => Self::Database(err),
        }
    }
}
