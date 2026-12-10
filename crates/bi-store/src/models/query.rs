//! The two columns of `query_logs` that are lists of names.

use serde::{Deserialize, Serialize};

/// The one list of query sources: `query_logs.source` has no `CHECK` since
/// `008_drill_share.sql`, so a new source is a variant here and no migration.
/// Serde names match the API.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, sqlx::Type, Serialize, Deserialize,
)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum QuerySource {
    Dashboard,
    Explorer,
    Editor,
    Export,
    /// The rows behind a clicked mark.
    Drill,
    /// A run on behalf of a public link, which has no user.
    Public,
    /// A card of a scheduled report; no user ran it.
    Schedule,
    /// An alert's check; no user ran it.
    Alert,
    /// A saved question run from its own page.
    Question,
}

impl QuerySource {
    pub const ALL: [Self; 9] = [
        Self::Dashboard,
        Self::Explorer,
        Self::Editor,
        Self::Export,
        Self::Drill,
        Self::Public,
        Self::Schedule,
        Self::Alert,
        Self::Question,
    ];

    /// Sources whose runs nobody signed in made. Any other run without a user
    /// is one whose user was deleted.
    pub(crate) const WITHOUT_USER: [Self; 3] = [Self::Public, Self::Schedule, Self::Alert];
}

/// Matches the `CHECK` on `query_logs.status`. Serde names match the API.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, sqlx::Type, Serialize, Deserialize,
)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum QueryStatus {
    Ok,
    Error,
    Timeout,
    Blocked,
    Truncated,
}

impl QueryStatus {
    pub const ALL: [Self; 5] = [
        Self::Ok,
        Self::Error,
        Self::Timeout,
        Self::Blocked,
        Self::Truncated,
    ];
}
