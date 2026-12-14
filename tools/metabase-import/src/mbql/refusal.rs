//! Why a question is not translated. Each reason names the clause, option or
//! name at fault, so the report can tell the owner what to look at.

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub(crate) enum Refusal {
    #[error("وجهة النقل {0}، وترجمة أسئلة المنشئ متاحة لـ MySQL وMariaDB فقط")]
    Destination(&'static str),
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
    /// A column number that `fields.json` does not hold.
    #[error("column {0} is not in the export's fields file")]
    UnknownField(i64),
    /// A table number that `tables.json` does not hold.
    #[error("table {0} is not in the export's tables file")]
    UnknownTable(i64),
    /// An implicit join through a foreign key whose target the export lacks.
    #[error("the foreign key {0} has no target in the export")]
    NoForeignKeyTarget(i64),
    /// A column named in a stage that the source does not have.
    #[error("the column `{0}` is not in the source")]
    UnknownColumn(String),
    /// A name with a backtick, which cannot be quoted.
    #[error("the name `{0}` contains a backtick")]
    Backtick(String),
    /// A typed value holding `{{` or `[[`.
    #[error("a value contains `{{{{` or `[[`")]
    Placeholder,
    /// Operands whose types the rules do not compare.
    #[error("`{clause}`: {why}")]
    Type { clause: String, why: &'static str },
    /// Anything else the rules do not cover, described in a few words.
    #[error("not translated: {0}")]
    Cannot(&'static str),
}

impl Refusal {
    pub(super) fn type_error(clause: &str, why: &'static str) -> Self {
        Refusal::Type {
            clause: clause.to_owned(),
            why,
        }
    }

    pub(super) fn shape(clause: &str, expected: &'static str) -> Self {
        Refusal::Shape {
            clause: clause.to_owned(),
            expected,
        }
    }
}
