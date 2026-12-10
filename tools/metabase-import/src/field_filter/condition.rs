//! What one Field Filter becomes: the condition that replaces its `{{tag}}`
//! and the mijhar variables that condition uses. Metabase puts a Field
//! Filter where a whole condition goes (`WHERE {{created}}`), so the
//! replacement is one condition in parentheses: optional blocks that drop
//! out when the filter is empty, leaving `1 = 1`. Inside a Metabase block
//! the condition goes in bare, since that block is already optional.

use bi_store::json_fields::FilterKind;

use crate::classify::{self, CardVariable, RangeEnd};
use crate::tags::Column;

/// The three widgets in use; any other is skipped.
pub(crate) enum Widget {
    /// `date/range`: from one date to another, both days included.
    Range,
    /// `date/month-year`: the month of the date chosen.
    Month,
    /// `string/=`: one or more exact values.
    Text,
}

/// One Field Filter ready to replace its `{{tag}}`.
pub(crate) struct Conversion<'t> {
    pub(super) tag: &'t str,
    widget: Widget,
    /// `` `table`.`column` ``, or with the table's alias.
    column: String,
    /// The real column, kept for the filter's list of values.
    source: Option<Column>,
}

const FROM: &str = "from";
const TO: &str = "to";

impl<'t> Conversion<'t> {
    /// `column` is the column as the condition writes it (`column.rs`).
    pub(crate) fn new(tag: &'t str, widget: Widget, column: String) -> Self {
        Conversion {
            tag,
            widget,
            column,
            source: None,
        }
    }

    pub(super) fn with_source(self, source: Column) -> Self {
        Conversion {
            source: Some(source),
            ..self
        }
    }

    /// `label` is the Metabase tag's; a date range gets one variable per end.
    pub(crate) fn variables(&self, label: String) -> Vec<CardVariable> {
        let variable = |name: String, kind, label_suffix| CardVariable {
            tag: self.tag.to_owned(),
            label_suffix,
            ..CardVariable::plain(&name, kind, label.clone())
        };
        let end = |end, variable: CardVariable| CardVariable {
            range_end: Some(end),
            ..variable
        };
        match self.widget {
            Widget::Range => vec![
                end(
                    RangeEnd::From,
                    variable(self.range_end(FROM), FilterKind::Date, " (من)"),
                ),
                end(
                    RangeEnd::To,
                    variable(self.range_end(TO), FilterKind::Date, " (إلى)"),
                ),
            ],
            Widget::Month => vec![variable(self.name(), FilterKind::Date, "")],
            Widget::Text => vec![CardVariable {
                multiple: true,
                column: self.source.clone(),
                ..variable(self.name(), FilterKind::Text, "")
            }],
        }
    }

    /// The variable of a widget that makes one.
    fn name(&self) -> String {
        classify::filter_name(self.tag).into_owned()
    }

    fn range_end(&self, end: &str) -> String {
        format!("{}_{end}", self.tag)
    }

    /// What replaces `{{tag}}` outside any block. MySQL compares a
    /// `TIMESTAMP` column in the session's time zone, like every other
    /// mijhar query.
    pub(super) fn condition(&self) -> String {
        format!("(1 = 1 {})", self.blocks())
    }

    /// One optional block per part, to append to a `WHERE` that already has
    /// a condition: a range with only one end given still filters on it.
    pub(crate) fn blocks(&self) -> String {
        let blocks: Vec<String> = self
            .comparisons()
            .iter()
            .map(|c| format!("[[AND {c}]]"))
            .collect();
        blocks.join(" ")
    }

    /// What replaces `{{tag}}` inside a Metabase block (`[[AND {{tag}}]]`).
    /// The template refuses a block inside a block, and the block around
    /// it already drops out when any value is empty, as Metabase's does.
    pub(super) fn bare(&self) -> String {
        format!("({})", self.comparisons().join(" AND "))
    }

    /// Each part that applies on its own when its values are given.
    pub(crate) fn comparisons(&self) -> Vec<String> {
        let col = &self.column;
        match self.widget {
            Widget::Range => {
                let (from, to) = (use_of(&self.range_end(FROM)), use_of(&self.range_end(TO)));
                // `< to + 1 day` keeps the whole last day of a DATETIME column.
                vec![
                    format!("{col} >= {from}"),
                    format!("{col} < {to} + INTERVAL 1 DAY"),
                ]
            }
            Widget::Month => {
                let start = format!("DATE_FORMAT({}, '%Y-%m-01')", use_of(&self.name()));
                vec![format!(
                    "{col} >= {start} AND {col} < {start} + INTERVAL 1 MONTH"
                )]
            }
            Widget::Text => vec![format!("{col} IN ({})", use_of(&self.name()))],
        }
    }
}

pub(super) fn use_of(name: &str) -> String {
    ["{{", name, "}}"].concat()
}

#[cfg(test)]
pub(super) mod tests {
    use bi_engine::guard;
    use bi_engine::template::{self, BindValue, VarKind, Variable};

    use super::*;

    /// Renders with `values` by variable name and the rest empty, as a
    /// dashboard does, and checks the guard accepts the result.
    pub(in crate::field_filter) fn run(
        sql: &str,
        variables: &[CardVariable],
        values: &[(&str, &[&str])],
    ) -> (String, Vec<BindValue>) {
        let values: Vec<Vec<String>> = variables
            .iter()
            .map(|v| match values.iter().find(|(name, _)| *name == v.name) {
                Some((_, given)) => given.iter().map(|s| (*s).to_owned()).collect(),
                None => Vec::new(),
            })
            .collect();
        let vars: Vec<Variable<'_>> = variables
            .iter()
            .zip(&values)
            .map(|(v, values)| Variable {
                name: &v.name,
                kind: match v.kind {
                    FilterKind::Text => VarKind::Text,
                    FilterKind::Number => VarKind::Number,
                    FilterKind::Date => VarKind::Date,
                },
                multiple: v.multiple,
                values,
            })
            .collect();
        let rendered = template::render(sql, &vars).unwrap();
        guard::check(&rendered.sql, "shop").unwrap();
        (rendered.sql, rendered.binds)
    }

    fn created(widget: Widget) -> Conversion<'static> {
        Conversion::new("created", widget, "`orders`.`created_at`".to_owned())
    }

    /// The condition in a query, with its variables.
    fn query(conversion: &Conversion<'_>) -> (String, Vec<CardVariable>) {
        let sql = format!(
            "SELECT COUNT(*) FROM orders WHERE {}",
            conversion.condition()
        );
        (sql, conversion.variables("Created".to_owned()))
    }

    fn summary(v: &CardVariable) -> (&str, FilterKind, bool, &str, &str, &str) {
        let (name, tag) = (v.name.as_str(), v.tag.as_str());
        (
            name,
            v.kind,
            v.multiple,
            tag,
            v.label.as_str(),
            v.label_suffix,
        )
    }

    fn date(s: &str) -> BindValue {
        BindValue::Date(s.to_owned())
    }

    #[test]
    fn a_date_range_becomes_two_optional_dates() {
        let range = created(Widget::Range);
        assert_eq!(
            range.condition(),
            "(1 = 1 [[AND `orders`.`created_at` >= {{created_from}}]] \
             [[AND `orders`.`created_at` < {{created_to}} + INTERVAL 1 DAY]])"
        );
        let (sql, variables) = query(&range);
        let summaries: Vec<_> = variables.iter().map(summary).collect();
        let (date_kind, from, to) = (FilterKind::Date, " (من)", " (إلى)");
        assert_eq!(
            summaries,
            [
                ("created_from", date_kind, false, "created", "Created", from),
                ("created_to", date_kind, false, "created", "Created", to),
            ]
        );

        let both: [(&str, &[&str]); 2] = [
            ("created_from", &["2024-01-01"]),
            ("created_to", &["2024-01-31"]),
        ];
        let (out, binds) = run(&sql, &variables, &both);
        let expected = "(1 = 1 AND `orders`.`created_at` >= ? \
                        AND `orders`.`created_at` < ? + INTERVAL 1 DAY)";
        assert!(out.ends_with(expected), "{out}");
        assert_eq!(binds, [date("2024-01-01"), date("2024-01-31")]);
        let (out, binds) = run(&sql, &variables, &[("created_to", &["2024-01-31"])]);
        let expected = "(1 = 1  AND `orders`.`created_at` < ? + INTERVAL 1 DAY)";
        assert!(out.ends_with(expected), "{out}");
        assert_eq!(binds.len(), 1);
        let (out, binds) = run(&sql, &variables, &[]);
        assert!(out.ends_with("WHERE (1 = 1  )"), "{out}");
        assert!(binds.is_empty());
    }

    #[test]
    fn a_month_becomes_the_month_of_one_date() {
        let month = created(Widget::Month);
        let start = "DATE_FORMAT({{created}}, '%Y-%m-01')";
        let expected = format!(
            "(1 = 1 [[AND `orders`.`created_at` >= {start} \
             AND `orders`.`created_at` < {start} + INTERVAL 1 MONTH]])"
        );
        assert_eq!(month.condition(), expected);
        let (sql, variables) = query(&month);
        let summaries: Vec<_> = variables.iter().map(summary).collect();
        let expected = ("created", FilterKind::Date, false, "created", "Created", "");
        assert_eq!(summaries, [expected]);

        let (_, binds) = run(&sql, &variables, &[("created", &["2024-02-10"])]);
        assert_eq!(binds, [date("2024-02-10"), date("2024-02-10")]);
        assert!(run(&sql, &variables, &[]).0.ends_with("(1 = 1 )"));
    }

    #[test]
    fn a_text_match_becomes_a_list() {
        let status = Conversion::new("status", Widget::Text, "`orders`.`status`".to_owned());
        assert_eq!(
            status.condition(),
            "(1 = 1 [[AND `orders`.`status` IN ({{status}})]])"
        );
        let (sql, variables) = query(&status);
        let summaries: Vec<_> = variables.iter().map(summary).collect();
        let expected = ("status", FilterKind::Text, true, "status", "Created", "");
        assert_eq!(summaries, [expected]);

        let (out, binds) = run(&sql, &variables, &[("status", &["paid", "sent"])]);
        assert!(out.ends_with("IN (?, ?))"), "{out}");
        assert_eq!(binds.len(), 2);
    }

    /// The bare condition inside a Metabase block, with its variables.
    fn in_block(conversion: &Conversion<'_>) -> (String, Vec<CardVariable>) {
        let sql = format!(
            "SELECT COUNT(*) FROM orders WHERE 1=1 [[AND {}]]",
            conversion.bare()
        );
        (sql, conversion.variables("Created".to_owned()))
    }

    #[test]
    fn inside_a_block_each_widget_is_bare() {
        let range = "(`orders`.`created_at` >= {{created_from}} \
                     AND `orders`.`created_at` < {{created_to}} + INTERVAL 1 DAY)";
        assert_eq!(created(Widget::Range).bare(), range);
        let start = "DATE_FORMAT({{created}}, '%Y-%m-01')";
        let month = format!(
            "(`orders`.`created_at` >= {start} AND `orders`.`created_at` < {start} + INTERVAL 1 MONTH)"
        );
        assert_eq!(created(Widget::Month).bare(), month);
        let text = "(`orders`.`created_at` IN ({{created}}))";
        assert_eq!(created(Widget::Text).bare(), text);
    }

    #[test]
    fn a_bare_range_needs_both_ends() {
        let (sql, variables) = in_block(&created(Widget::Range));
        let both: [(&str, &[&str]); 2] = [
            ("created_from", &["2024-01-01"]),
            ("created_to", &["2024-01-31"]),
        ];
        let (out, binds) = run(&sql, &variables, &both);
        let expected = "WHERE 1=1 AND (`orders`.`created_at` >= ? \
                        AND `orders`.`created_at` < ? + INTERVAL 1 DAY)";
        assert!(out.ends_with(expected), "{out}");
        assert_eq!(binds, [date("2024-01-01"), date("2024-01-31")]);
        let (out, binds) = run(&sql, &variables, &[("created_from", &["2024-01-01"])]);
        assert!(out.ends_with("WHERE 1=1 ") && binds.is_empty(), "{out}");
    }

    #[test]
    fn a_bare_month_and_list_take_their_values() {
        let (sql, variables) = in_block(&created(Widget::Month));
        let (out, binds) = run(&sql, &variables, &[("created", &["2024-02-10"])]);
        assert!(out.ends_with("+ INTERVAL 1 MONTH)"), "{out}");
        assert_eq!(binds, [date("2024-02-10"), date("2024-02-10")]);
        let (sql, variables) = in_block(&created(Widget::Text));
        let (out, binds) = run(&sql, &variables, &[("created", &["a", "b", "c"])]);
        assert!(out.ends_with("IN (?, ?, ?))") && binds.len() == 3, "{out}");
    }

    #[test]
    fn a_table_name_with_a_space_is_quoted() {
        let spaced = "`order items`.`created at`".to_owned();
        let range = Conversion::new("created", Widget::Range, spaced);
        assert!(
            range
                .condition()
                .contains("`order items`.`created at` >= {{created_from}}")
        );
        let sql = format!("SELECT 1 FROM `order items` WHERE {}", range.condition());
        let variables = range.variables("Created".to_owned());
        run(&sql, &variables, &[("created_from", &["2024-01-01"])]);
    }
}
