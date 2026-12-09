//! What a question says, as the translator reads it. Nothing here is raw
//! JSON: `read` turns the stages into these types and refuses what it cannot.

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Query {
    pub(crate) stages: Vec<Stage>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Stage {
    pub(crate) source: Source,
    pub(crate) joins: Vec<Join>,
    pub(crate) expressions: Vec<NamedExpr>,
    pub(crate) filters: Vec<Filter>,
    pub(crate) breakouts: Vec<Expr>,
    pub(crate) aggregations: Vec<Aggregation>,
    pub(crate) order_by: Vec<Order>,
    /// `None` when the stage lists no columns of its own.
    pub(crate) fields: Option<Vec<Expr>>,
    pub(crate) limit: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Source {
    Table(i64),
    Card(i64),
    /// The result of the stage before.
    Previous,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Join {
    pub(crate) alias: String,
    pub(crate) strategy: Strategy,
    pub(crate) table: i64,
    /// Pairs the join compares with `=`: a column or a text constant each,
    /// never two constants.
    pub(crate) conditions: Vec<(Expr, Expr)>,
    pub(crate) fields: JoinFields,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Strategy {
    Inner,
    Left,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum JoinFields {
    /// The key is missing.
    Unset,
    All,
    None,
    List(Vec<FieldRef>),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct NamedExpr {
    pub(crate) name: String,
    pub(crate) expr: Expr,
}

/// A value: a column, a constant or a calculation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Expr {
    Field(FieldRef),
    /// The name of an entry of the stage's `expressions`.
    Expression(String),
    Value(Literal),
    Now,
    Case {
        branches: Vec<(Filter, Expr)>,
        default: Option<Box<Expr>>,
    },
    DatetimeDiff {
        from: Box<Expr>,
        to: Box<Expr>,
        unit: DiffUnit,
    },
    Coalesce(Vec<Expr>),
    Arithmetic {
        op: ArithOp,
        args: Vec<Expr>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Literal {
    Text(String),
    /// The number as written, checked to hold only digits, a sign, a point
    /// and an exponent, so it goes into the SQL as it is.
    Number(String),
    Bool(bool),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ArithOp {
    Add,
    Subtract,
    Multiply,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum DiffUnit {
    Year,
    Quarter,
    Month,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct FieldRef {
    pub(crate) target: FieldTarget,
    pub(crate) join_alias: Option<String>,
    /// The foreign key an implicit join goes through.
    pub(crate) via: Option<Via>,
    pub(crate) unit: Option<Unit>,
    /// `effective-type`, else `base-type`, as the question saved it.
    pub(crate) base_type: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum FieldTarget {
    Id(i64),
    /// A column of the source question or of the stage before.
    Name(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Via {
    pub(crate) field: i64,
    pub(crate) join_alias: Option<String>,
}

/// The periods a date is grouped or compared by.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Unit {
    Day,
    Month,
    Quarter,
    Year,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Filter {
    /// `=`, `!=`, `in` and `not-in`: the operand against one or more values.
    Equals {
        negated: bool,
        operand: Expr,
        values: Vec<Expr>,
    },
    /// `<`, `>`, `<=` and `>=`.
    Compare {
        op: CompareOp,
        operand: Expr,
        value: Expr,
    },
    Between {
        operand: Expr,
        low: Expr,
        high: Expr,
    },
    /// `is-null` and `not-null`.
    Null {
        negated: bool,
        operand: Expr,
    },
    /// `is-empty` and `not-empty`.
    Empty {
        negated: bool,
        operand: Expr,
    },
    /// `contains`, `does-not-contain`, `starts-with` and `ends-with`.
    Text {
        kind: TextMatch,
        negated: bool,
        case_sensitive: bool,
        operand: Expr,
        values: Vec<Expr>,
    },
    Interval {
        operand: Expr,
        amount: Amount,
        unit: Unit,
        include_current: bool,
    },
    /// `relative-time-interval`: the `periods` before (negative) or after
    /// (positive) the current period of `unit`, the whole range moved by
    /// `offset` periods of `offset_unit`.
    RelativeInterval {
        operand: Expr,
        periods: i64,
        unit: Unit,
        offset: i64,
        offset_unit: Unit,
    },
    And(Vec<Filter>),
    Or(Vec<Filter>),
    Not(Box<Filter>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum CompareOp {
    Less,
    LessOrEqual,
    Greater,
    GreaterOrEqual,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TextMatch {
    Contains,
    StartsWith,
    EndsWith,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Amount {
    /// The period that holds now.
    Current,
    /// Periods before (negative) or after (positive) the current one.
    Periods(i64),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Aggregation {
    pub(crate) kind: AggKind,
    /// `None` for `count`.
    pub(crate) operand: Option<Expr>,
    /// Names the clause so an `order-by` can point at it.
    pub(crate) uuid: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum AggKind {
    Count,
    Sum,
    Avg,
    Min,
    Max,
    Distinct,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Order {
    pub(crate) descending: bool,
    pub(crate) target: OrderTarget,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum OrderTarget {
    Expr(Expr),
    /// The `lib/uuid` of an aggregation of the same stage.
    Aggregation(String),
}
