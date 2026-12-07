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
    #[error("input breaks a rule of the schema")]
    Invalid,
    #[error("JSON column does not match its struct")]
    Json(#[source] serde_json::Error),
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
            Self::Invalid => "invalid_input",
            // A stored value that no longer parses is a server fault, not the caller's.
            Self::Json(_) | Self::Database(_) | Self::Migrate(_) => "internal",
        }
    }
}

impl From<sqlx::Error> for StoreError {
    fn from(err: sqlx::Error) -> Self {
        match &err {
            sqlx::Error::RowNotFound => Self::NotFound,
            sqlx::Error::Database(db) => match db.kind() {
                ErrorKind::UniqueViolation => Self::Conflict,
                ErrorKind::CheckViolation => Self::Invalid,
                // On insert or update this means the parent row does not exist.
                // Deletes blocked by `ON DELETE RESTRICT` go through `restricted`.
                ErrorKind::ForeignKeyViolation => Self::NotFound,
                _ => Self::Database(err),
            },
            _ => Self::Database(err),
        }
    }
}

// SQLite enforces `ON DELETE RESTRICT` through an internal trigger, so the
// failure carries SQLITE_CONSTRAINT_TRIGGER (1811), which sqlx does not map
// to `ForeignKeyViolation`.
const SQLITE_CONSTRAINT_TRIGGER: &str = "1811";

/// Maps a failed delete: there a foreign key failure means child rows still
/// point at the record (`ON DELETE RESTRICT`).
pub(crate) fn restricted(err: sqlx::Error) -> StoreError {
    if let sqlx::Error::Database(db) = &err
        && (db.kind() == ErrorKind::ForeignKeyViolation
            || db.code().as_deref() == Some(SQLITE_CONSTRAINT_TRIGGER))
    {
        return StoreError::NotEmpty;
    }
    StoreError::from(err)
}
