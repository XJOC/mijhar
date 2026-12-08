//! A dashboard filter mapped to a column of a builder question. It becomes
//! optional blocks in the `WHERE` of the stage it names, so the dashboard
//! fills it the way it fills a Field Filter.

use serde_json::Value;

use super::ast::FieldRef;
use super::read;
use super::refusal::Refusal;

/// The kinds of filter widget the blocks can express.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ParamKind {
    /// `date/range`: from one date to another, both days included.
    Range,
    /// `date/month-year`.
    Month,
    /// `string/=` and `category`: one or more exact values.
    Text,
}

impl ParamKind {
    /// The widget a Metabase filter type means, or why there is none.
    pub(crate) fn of(filter_type: Option<&str>) -> Result<ParamKind, Refusal> {
        match filter_type {
            Some("date/range") => Ok(ParamKind::Range),
            Some("date/month-year") => Ok(ParamKind::Month),
            Some("string/=" | "category") => Ok(ParamKind::Text),
            Some(other) => Err(Refusal::Unsupported(format!(
                "dashboard filter type {other}"
            ))),
            None => Err(Refusal::Cannot("a dashboard filter without a type")),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Param {
    /// The id of the dashboard filter, which links the variables to it.
    pub(crate) id: String,
    /// The variable's name in the SQL; a range adds `_from` and `_to`.
    pub(crate) name: String,
    pub(crate) label: String,
    pub(crate) kind: ParamKind,
    pub(super) stage: usize,
    pub(super) field: FieldRef,
}

impl Param {
    /// `target` is the dashboard card's mapping target.
    pub(crate) fn new(
        id: &str,
        name: &str,
        label: &str,
        kind: ParamKind,
        target: &Value,
    ) -> Result<Param, Refusal> {
        let (stage, field) = read::mapping(target)?;
        Ok(Param {
            id: id.to_owned(),
            name: name.to_owned(),
            label: label.to_owned(),
            kind,
            stage,
            field,
        })
    }
}
