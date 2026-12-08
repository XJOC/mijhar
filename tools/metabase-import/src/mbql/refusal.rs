//! Why a question is not translated. Each reason names the clause, option or
//! name at fault, so the report can tell the owner what to look at.

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub(crate) enum Refusal {
    /// The older `query` shape; only MBQL 5 stages are read.
    #[error("the old query shape (`query`)")]
    LegacyQuery,
    /// A clause the translation rules do not list.
    #[error("the clause `{0}` is not in the translation rules")]
    UnknownClause(String),
    /// Something the rules refuse by name: `metric`, `binning`, a week.
    #[error("`{0}` is not translated")]
    Unsupported(String),
    /// A clause or key with the wrong number or kind of arguments.
    #[error("`{clause}` is not in the shape the rules expect: {expected}")]
    Shape {
        clause: String,
        expected: &'static str,
    },
    /// An option the rules do not know on a clause.
    #[error("the option `{key}` on `{clause}` is not in the translation rules")]
    Option { clause: String, key: String },
    /// A key of a stage or a join the rules do not know.
    #[error("the key `{key}` of a {place} is not in the translation rules")]
    Key { place: &'static str, key: String },
}

impl Refusal {
    pub(super) fn shape(clause: &str, expected: &'static str) -> Self {
        Refusal::Shape {
            clause: clause.to_owned(),
            expected,
        }
    }
}
