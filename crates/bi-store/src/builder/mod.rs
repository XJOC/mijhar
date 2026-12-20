//! `widgets.builder_json`: the question a card was built from in the query
//! builder, kept beside the SQL it produced. The shape is the browser's
//! `BuilderDef` (`frontend/src/api/builder.ts`), `validate` holds every rule
//! the contract puts on it, and `generate_sql` writes its SQL (PROJECT_PLAN
//! section 8).
//!
//! Unknown fields are refused everywhere. A field that belongs to another
//! operation is refused by `validate`, since one condition struct serves all
//! of the operations.

mod condition;
mod condition_sql;
mod generate;
mod sql_text;
mod stages;
mod text;
mod validate;

use serde::{Deserialize, Serialize};

pub use generate::{generate_pivot_sql, generate_sql};
pub use validate::{BuilderIssue, Rule, validate};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BuilderDef {
    /// Always 1. A later change in how SQL is generated gets a new number, so
    /// a saved card is never reinterpreted.
    pub version: u32,
    /// A frozen source definition. Its result is addressed by the outer table alias.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<Box<BuilderDef>>,
    /// Group the first N fixed conditions with OR. Later predicates and filter bindings remain mandatory.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub any_of: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bin_width: Option<u32>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub running: bool,
    pub table: String,
    pub joins: Vec<Join>,
    pub computed: Vec<Computed>,
    pub conditions: Vec<Condition>,
    pub measures: Vec<Measure>,
    pub breakdowns: Vec<Breakdown>,
    /// The row columns when there is no summary. Empty means every column of
    /// the base table.
    pub columns: Vec<ColumnRef>,
    pub sort: Vec<Sort>,
    pub limit: Option<u32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum JoinKind {
    Left,
    Inner,
    #[serde(rename = "right_outer")]
    RightOuter,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Comparison {
    #[default]
    Eq,
    Ne,
    Gt,
    Gte,
    Lt,
    Lte,
}

impl Comparison {
    fn equality(&self) -> bool {
        *self == Self::Eq
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Join {
    #[serde(default, skip_serializing_if = "Comparison::equality")]
    pub comparison: Comparison,
    pub table: String,
    pub kind: JoinKind,
    /// The base table, or a table joined before this one.
    pub from: String,
    /// A column of `from`.
    pub column: String,
    /// A column of `table`.
    pub ref_column: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub and: Vec<JoinKey>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct JoinKey {
    #[serde(default, skip_serializing_if = "Comparison::equality")]
    pub comparison: Comparison,
    pub column: String,
    pub ref_column: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ComputedType {
    Number,
    Text,
    Date,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Computed {
    pub name: String,
    /// One-row SQL, quoted by whoever wrote it.
    pub expr: String,
    #[serde(rename = "type")]
    pub kind: ComputedType,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TableColumn {
    pub table: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ComputedRef {
    pub computed: String,
}

/// A column of a table in the question, or a computed column of the definition.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum ColumnRef {
    Table(TableColumn),
    Computed(ComputedRef),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Op {
    Is,
    IsNot,
    Contains,
    StartsWith,
    Empty,
    NotEmpty,
    Eq,
    Ne,
    Gt,
    Gte,
    Lt,
    Lte,
    Between,
    On,
    Before,
    After,
    Last,
    Null,
    NotNull,
    Filter,
    FilterRange,
    FilterMonth,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LastUnit {
    Day,
    Month,
    Quarter,
    Year,
}

/// One condition. `op` decides which of the optional fields it carries; any
/// other is refused by `validate`. Values are text, like dashboard filter values.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Condition {
    pub column: ColumnRef,
    pub op: Op,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub values: Option<Vec<String>>,
    /// `last`: the unit, how many of them, and whether the running one counts.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit: Option<LastUnit>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current: Option<bool>,
    /// `filter` and `filter_month`: the dashboard filter's name.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filter: Option<String>,
    /// `filter_range`: the names of the two date filters, at least one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MeasureFn {
    Count,
    Distinct,
    Sum,
    Avg,
    Stddev,
    Min,
    Max,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Measure {
    #[serde(rename = "fn")]
    pub func: MeasureFn,
    /// Absent for `count`, required for the rest.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub column: Option<ColumnRef>,
    /// The name of the result column.
    #[serde(rename = "as")]
    pub alias: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Bucket {
    Day,
    Week,
    Month,
    Quarter,
    Year,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Breakdown {
    pub column: ColumnRef,
    /// `None` for a column that is not grouped by time.
    pub bucket: Option<Bucket>,
    #[serde(rename = "as")]
    pub alias: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ResultRef {
    pub result: String,
}

/// What a sort is by: a result column of the summary, or a column.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum SortKey {
    Result(ResultRef),
    Column(ColumnRef),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SortDir {
    Asc,
    Desc,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Sort {
    pub by: SortKey,
    pub dir: SortDir,
}
