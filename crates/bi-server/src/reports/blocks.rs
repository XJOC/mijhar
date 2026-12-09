//! What a report keeps of each card between reading its rows and writing the
//! message. Every shape has a fixed size, whatever the card returned: one
//! value, five bars, seven points, or five rows of four cells.

/// Bars of a bar, pie or funnel card; the rest are summed as "others".
pub const TOP: usize = 5;
/// Points of a line, area or combo card: its last rows.
pub const LAST: usize = 7;
pub const TABLE_ROWS: usize = 5;
pub const TABLE_COLUMNS: usize = 4;

/// A label and the value beside it, the value as the database wrote it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pair {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Number {
    /// `None` when the card returned no row, or no value in it.
    pub value: Option<String>,
    /// The value before it, for a card that reads a series.
    pub previous: Option<String>,
    /// A progress card's goal.
    pub goal: Option<String>,
    /// A gauge's ends.
    pub range: Option<(String, String)>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bars {
    pub top: Vec<Pair>,
    /// What the rows after the top ones add up to, and how many they are.
    pub others: Option<(String, u64)>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Table {
    /// At most `TABLE_COLUMNS` names.
    pub columns: Vec<String>,
    /// Whether the card has more columns than these.
    pub more_columns: bool,
    /// At most `TABLE_ROWS` rows, each as wide as `columns`.
    pub rows: Vec<Vec<String>>,
    /// Rows the read counted, which stops at the project's row limit.
    pub count: u64,
    /// Whether the card has more rows than were read.
    pub cut: bool,
    /// For each of `columns`: shown as riyals.
    pub money: Vec<bool>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Body {
    Number(Number),
    Bars(Bars),
    Series(Vec<Pair>),
    Table(Table),
    /// The card could not be read at send time, with the code of the cause.
    Failed(String),
}

/// One piece of the message, in the dashboard's order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Section {
    Heading(String),
    Card {
        widget_id: i64,
        title: String,
        /// The figure and the bars are riyals when the value column is one.
        money: bool,
        body: Body,
    },
}
