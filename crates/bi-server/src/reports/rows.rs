//! A card's result read one row at a time into the shape its type needs.
//! Only that shape is ever kept: the first row, the last two, a top five with
//! a running sum, the last seven, or the head of a table with a count.

use std::cell::RefCell;
use std::collections::VecDeque;

use bi_store::decimal::Decimal;
use bi_store::json_fields::{Goal, KpiMode, VisualConfig};
use bi_store::models::ChartType;

use super::blocks::{Bars, Body, LAST, Number, Pair, TABLE_COLUMNS, TABLE_ROWS, TOP, Table};
use crate::mail::Columns;
use crate::mail::format::clip;
use crate::mail::frame::MAX_CELL_CHARS;
use crate::query::scan::{Cell, Handlers, scan};

/// How many rows a card's type needs from its result, so the read stops
/// there when it can.
pub fn rows_wanted(kind: ChartType, config: &VisualConfig) -> u64 {
    match kind {
        ChartType::Progress | ChartType::Gauge => 1,
        ChartType::Kpi if config.kpi_mode != Some(KpiMode::Series) => 1,
        _ => u64::MAX,
    }
}

/// The column holding the value: the first `y` when the result has it. A
/// card that is one number then reads `current_value`, else its first column;
/// a card of labelled values reads the column after the label.
fn value_column(columns: &[String], config: &VisualConfig, single: bool) -> Option<usize> {
    let named = |wanted: &str| columns.iter().position(|name| name == wanted);
    let by_config = config.y.first().and_then(|name| named(name));
    let fallback = if single {
        named("current_value").or(Some(0))
    } else {
        Some(usize::from(columns.len() > 1))
    };
    by_config.or(fallback).filter(|at| *at < columns.len())
}

/// Whether a number card's row is several numbers, each read by its column's
/// name, as the page draws it: nothing says which one the card shows, neither
/// the card itself nor a column called `current_value`.
fn several_numbers(kind: ChartType, config: &VisualConfig, columns: &[String]) -> bool {
    let has = |wanted: &str| columns.iter().any(|name| name == wanted);
    let names_one = matches!(config.y.as_slice(), [one] if has(one));
    kind == ChartType::Kpi
        && config.kpi_mode != Some(KpiMode::Series)
        && columns.len() > 1
        && !has("current_value")
        && !names_one
}

fn label_column(columns: &[String], config: &VisualConfig) -> usize {
    config
        .x
        .as_deref()
        .and_then(|name| columns.iter().position(|c| c == name))
        .unwrap_or(0)
}

/// What the rows of one card keep while they are read.
enum Keep {
    Number {
        first: Option<Cell>,
        goal: Option<Cell>,
        rows: u64,
    },
    Latest(VecDeque<Cell>),
    Bars {
        top: Vec<(Decimal, Pair)>,
        others: Option<(Decimal, u64)>,
    },
    Series(VecDeque<Pair>),
    Table {
        rows: Vec<Vec<String>>,
        count: u64,
    },
}

struct Reader<'a> {
    kind: ChartType,
    single: bool,
    config: &'a VisualConfig,
    columns: Vec<String>,
    /// The columns of a table that the message lists.
    listed: Columns<'a>,
    keep: Keep,
}

/// A card's body, and whether its value column is shown as riyals.
#[derive(Debug, PartialEq, Eq)]
pub struct Read {
    pub body: Body,
    pub money: bool,
}

/// The body of a card from its result, or `None` when the result is not
/// what the engine writes.
pub fn body_of<B: AsRef<[u8]>>(
    chunks: &[B],
    kind: ChartType,
    config: &VisualConfig,
) -> Option<Read> {
    let reader = RefCell::new(Reader::new(kind, config));
    let truncated = scan(
        chunks,
        Handlers {
            on_columns: |names: Vec<String>| {
                reader.try_borrow_mut().map_err(|_| ())?.columns(names);
                Ok(())
            },
            on_row: |cells: Vec<Cell>| {
                reader.try_borrow_mut().map_err(|_| ())?.row(&cells);
                Ok(())
            },
        },
    )?;
    Some(reader.into_inner().finish(truncated))
}

impl<'a> Reader<'a> {
    fn new(kind: ChartType, config: &'a VisualConfig) -> Self {
        let keep = match kind {
            ChartType::Kpi if config.kpi_mode == Some(KpiMode::Series) => {
                Keep::Latest(VecDeque::with_capacity(2))
            }
            ChartType::Kpi | ChartType::Progress | ChartType::Gauge => Keep::Number {
                first: None,
                goal: None,
                rows: 0,
            },
            ChartType::Line | ChartType::Area | ChartType::Combo => {
                Keep::Series(VecDeque::with_capacity(LAST))
            }
            // A ranked bar summary would lose the second dimension or the order of changes.
            ChartType::Table
            | ChartType::Pivot
            | ChartType::Waterfall
            | ChartType::Sankey
            | ChartType::Map => Keep::Table {
                rows: Vec::with_capacity(TABLE_ROWS),
                count: 0,
            },
            _ => Keep::Bars {
                top: Vec::with_capacity(TOP + 1),
                others: None,
            },
        };
        Self {
            kind,
            single: matches!(
                kind,
                ChartType::Kpi | ChartType::Progress | ChartType::Gauge
            ),
            config,
            columns: Vec::new(),
            listed: Columns::default(),
            keep,
        }
    }

    fn columns(&mut self, names: Vec<String>) {
        // A card of several numbers names, orders and hides them as a table does its columns.
        let settings = if several_numbers(self.kind, self.config, &names) {
            self.keep = Keep::Table {
                rows: Vec::with_capacity(1),
                count: 0,
            };
            &self.config.table_columns
        } else {
            self.config.column_settings(self.kind)
        };
        self.listed = Columns::of(settings, &names, TABLE_COLUMNS);
        self.columns = names;
    }

    fn row(&mut self, cells: &[Cell]) {
        let value_at = value_column(&self.columns, self.config, self.single);
        let value_cell = value_at.and_then(|at| cells.get(at));
        let named = || {
            Some(Pair {
                label: label(&self.columns, self.config, cells)?,
                value: shown(value_cell?),
            })
        };
        match &mut self.keep {
            Keep::Number { first, goal, rows } => {
                *rows += 1;
                if *rows == 1 {
                    *first = value_cell.map(copy);
                    *goal = goal_cell(self.config, &self.columns, cells);
                }
            }
            Keep::Latest(latest) => {
                if latest.len() == 2 {
                    latest.pop_front();
                }
                latest.push_back(value_cell.map_or(Cell::Null, copy));
            }
            Keep::Bars { top, others } => {
                if let Some(bar) = named() {
                    add_bar(top, others, bar);
                }
            }
            Keep::Series(points) => {
                if let Some(point) = named() {
                    if points.len() == LAST {
                        points.pop_front();
                    }
                    points.push_back(point);
                }
            }
            Keep::Table { rows, count } => {
                // A number card shows its first row alone.
                if self.single && *count == 1 {
                    return;
                }
                *count += 1;
                if rows.len() < TABLE_ROWS {
                    let texts = self.listed.cells(cells);
                    rows.push(
                        texts
                            .iter()
                            .map(|text| clip(text, MAX_CELL_CHARS))
                            .collect(),
                    );
                }
            }
        }
    }

    fn finish(self, truncated: bool) -> Read {
        let value_name = value_column(&self.columns, self.config, self.single)
            .and_then(|at| self.columns.get(at));
        let money = value_name.is_some_and(|name| self.config.money.contains(name));
        let body = match self.keep {
            Keep::Number { first, goal, .. } => Body::Number(Number {
                value: first.as_ref().and_then(figure),
                previous: None,
                goal: goal
                    .as_ref()
                    .and_then(figure)
                    .or_else(|| fixed_goal(self.config)),
                range: self
                    .config
                    .range
                    .as_ref()
                    .map(|range| (range.min.clone(), range.max.clone())),
            }),
            Keep::Latest(mut latest) => {
                let value = latest.pop_back();
                let previous = latest.pop_back();
                Body::Number(Number {
                    value: value.as_ref().and_then(figure),
                    previous: previous.as_ref().and_then(figure),
                    goal: None,
                    range: None,
                })
            }
            Keep::Bars { top, others } => Body::Bars(Bars {
                top: top.into_iter().map(|(_, pair)| pair).collect(),
                others: others.map(|(sum, count)| (sum.to_string(), count)),
            }),
            Keep::Series(points) => Body::Series(points.into_iter().collect()),
            Keep::Table { rows, count } => Body::Table(Table {
                columns: self.listed.titles(),
                more_columns: self.listed.more,
                rows,
                count,
                cut: truncated && !self.single,
                money: self
                    .listed
                    .iter()
                    .map(|column| self.config.money.contains(&column.name))
                    .collect(),
            }),
        };
        Read { body, money }
    }
}

fn copy(cell: &Cell) -> Cell {
    match cell {
        Cell::Null => Cell::Null,
        Cell::Number(text) => Cell::Number(text.clone()),
        Cell::Text(text) => Cell::Text(clip(text, MAX_CELL_CHARS)),
        Cell::Bool(value) => Cell::Bool(*value),
    }
}

/// A cell as text for the figure of a card: `None` for `NULL`.
fn figure(cell: &Cell) -> Option<String> {
    match cell {
        Cell::Null => None,
        other => Some(clip(other.text().trim(), MAX_CELL_CHARS)),
    }
}

fn shown(cell: &Cell) -> String {
    clip(&cell.text(), MAX_CELL_CHARS)
}

/// What a row is called: its label, and its value in the second dimension of
/// a split chart, as several rows share one label there.
fn label(columns: &[String], config: &VisualConfig, cells: &[Cell]) -> Option<String> {
    let first = cells.get(label_column(columns, config))?;
    let split = config.col_col.as_ref();
    let split = split.and_then(|name| columns.iter().position(|column| column == name));
    let Some(second) = split.and_then(|at| cells.get(at)) else {
        return Some(shown(first));
    };
    // Half the length each: a long first name would push the second out.
    let half = |cell: &Cell| match cell {
        Cell::Null => "—".to_owned(),
        cell => clip(&cell.text(), MAX_CELL_CHARS / 2 - 2),
    };
    Some(format!("{} · {}", half(first), half(second)))
}

fn fixed_goal(config: &VisualConfig) -> Option<String> {
    match &config.goal {
        Some(Goal::Value { value }) => Some(value.clone()),
        _ => None,
    }
}

/// The goal read from a column of the first row, when the card says so.
fn goal_cell(config: &VisualConfig, columns: &[String], cells: &[Cell]) -> Option<Cell> {
    let Some(Goal::Column { column }) = &config.goal else {
        return None;
    };
    let at = columns.iter().position(|name| name == column)?;
    cells.get(at).map(copy)
}

/// Keeps the five largest values in order, and sums every other row. A
/// value that is not a number is not a bar.
fn add_bar(top: &mut Vec<(Decimal, Pair)>, others: &mut Option<(Decimal, u64)>, bar: Pair) {
    let Some(value) = Decimal::parse(bar.value.trim()) else {
        return;
    };
    let at = top.partition_point(|(kept, _)| *kept >= value);
    top.insert(at, (value, bar));
    if top.len() > TOP
        && let Some((out, _)) = top.pop()
    {
        *others = Some(match others.take() {
            Some((sum, count)) => (sum.plus(&out), count + 1),
            None => (out, 1),
        });
    }
}

#[cfg(test)]
mod tests {
    use bi_store::json_fields::Range;

    use super::*;

    fn read(json: &str, kind: ChartType, config: &VisualConfig) -> Read {
        // Two chunks, as the engine hands a result over, cut mid-value.
        let (head, tail) = json.as_bytes().split_at(json.len() / 2);
        let chunks = [head.to_vec(), tail.to_vec()];
        body_of(&chunks, kind, config).unwrap()
    }

    fn config(x: Option<&str>, y: &[&str]) -> VisualConfig {
        VisualConfig {
            x: x.map(str::to_owned),
            y: y.iter().map(|name| (*name).to_owned()).collect(),
            ..VisualConfig::default()
        }
    }

    fn pairs(list: &[(&str, &str)]) -> Vec<Pair> {
        list.iter()
            .map(|(label, value)| Pair {
                label: (*label).to_owned(),
                value: (*value).to_owned(),
            })
            .collect()
    }

    fn many(rows: usize, make: impl Fn(usize) -> String) -> String {
        let body: Vec<String> = (0..rows).map(make).collect();
        format!(
            r#"{{"columns":["name","total"],"rows":[{}],"truncated":false}}"#,
            body.join(",")
        )
    }

    #[test]
    fn a_number_card_keeps_its_first_row_in_the_column_it_names() {
        let json = r#"{"columns":["day","revenue","other"],"rows":[["a","339614.50",1],["b","9",2]],"truncated":true}"#;
        let mut cfg = config(None, &["revenue"]);
        cfg.money = vec!["revenue".to_owned()];
        let got = read(json, ChartType::Kpi, &cfg);
        assert!(got.money);
        let Body::Number(number) = got.body else {
            panic!("{:?}", got.body)
        };
        assert_eq!(number.value.as_deref(), Some("339614.50"));
        assert_eq!(number.previous, None);

        // Without a named column: `current_value`, else the first column.
        let named = r#"{"columns":["id","current_value"],"rows":[[7,12]],"truncated":false}"#;
        let got = read(named, ChartType::Kpi, &config(None, &[]));
        assert!(matches!(got.body, Body::Number(Number { value: Some(ref v), .. }) if v == "12"));
        let plain = r#"{"columns":["n"],"rows":[[7]],"truncated":false}"#;
        let got = read(plain, ChartType::Kpi, &config(None, &[]));
        assert!(matches!(got.body, Body::Number(Number { value: Some(ref v), .. }) if v == "7"));
    }

    #[test]
    fn a_number_card_of_several_columns_keeps_every_number_by_its_name() {
        let json = r#"{"columns":["cost","n","sales"],"rows":[["5.5",41,"7744821.69"],["6",2,"1"]],"truncated":true}"#;
        let mut cfg = config(None, &["sales", "n"]);
        cfg.money = vec!["sales".to_owned()];
        // In the card's order, without the one it hides.
        cfg.table_columns = serde_json::from_value(serde_json::json!([
            {"name": "sales", "label": "المبيعات"},
            {"name": "cost", "hidden": true},
        ]))
        .unwrap();
        let Body::Table(table) = read(json, ChartType::Kpi, &cfg).body else {
            panic!("expected every number of the row")
        };
        assert_eq!(table.columns, ["المبيعات", "n"]);
        assert_eq!(table.rows, [["7744821.69", "41"]]);
        assert_eq!(table.money, [true, false]);
        assert_eq!(table.count, 1);
        assert!(!table.cut && !table.more_columns);

        // A value beside what it is measured against is one number.
        let pair =
            r#"{"columns":["current_value","previous_value"],"rows":[[12,9]],"truncated":false}"#;
        let got = read(pair, ChartType::Kpi, &config(None, &[]));
        assert!(matches!(got.body, Body::Number(Number { value: Some(ref v), .. }) if v == "12"));
    }

    #[test]
    fn a_number_card_without_rows_or_with_null_has_no_value() {
        for json in [
            r#"{"columns":["n"],"rows":[],"truncated":false}"#,
            r#"{"columns":["n"],"rows":[[null]],"truncated":false}"#,
        ] {
            let got = read(json, ChartType::Kpi, &config(None, &["n"]));
            assert!(
                matches!(got.body, Body::Number(Number { value: None, .. })),
                "{json}"
            );
        }
    }

    #[test]
    fn a_series_kpi_keeps_the_last_two_rows_and_no_more() {
        let mut cfg = config(Some("day"), &["total"]);
        cfg.kpi_mode = Some(KpiMode::Series);
        let json = many(5000, |n| format!(r#"["d{n}",{n}]"#));
        let got = read(&json, ChartType::Kpi, &cfg);
        let Body::Number(number) = got.body else {
            panic!()
        };
        assert_eq!(number.value.as_deref(), Some("4999"));
        assert_eq!(number.previous.as_deref(), Some("4998"));
        assert_eq!(rows_wanted(ChartType::Kpi, &cfg), u64::MAX);
        assert_eq!(rows_wanted(ChartType::Kpi, &VisualConfig::default()), 1);
        assert_eq!(rows_wanted(ChartType::Gauge, &cfg), 1);
        assert_eq!(rows_wanted(ChartType::Table, &cfg), u64::MAX);
    }

    #[test]
    fn progress_reads_its_goal_and_a_gauge_its_ends() {
        let json = r#"{"columns":["done","target"],"rows":[[40,"80"]],"truncated":false}"#;
        let mut cfg = config(None, &["done"]);
        cfg.goal = Some(Goal::Column {
            column: "target".to_owned(),
        });
        let got = read(json, ChartType::Progress, &cfg);
        let Body::Number(number) = got.body else {
            panic!()
        };
        assert_eq!(
            (number.value.as_deref(), number.goal.as_deref()),
            (Some("40"), Some("80"))
        );

        cfg.goal = Some(Goal::Value {
            value: "100".to_owned(),
        });
        let got = read(json, ChartType::Progress, &cfg);
        assert!(matches!(got.body, Body::Number(Number { goal: Some(ref g), .. }) if g == "100"));

        cfg.range = Some(Range {
            min: "0".to_owned(),
            max: "200".to_owned(),
            cuts: vec!["50".to_owned(), "150".to_owned()],
        });
        let got = read(json, ChartType::Gauge, &cfg);
        let Body::Number(number) = got.body else {
            panic!()
        };
        assert_eq!(number.range, Some(("0".to_owned(), "200".to_owned())));
    }

    #[test]
    fn a_bar_card_keeps_the_top_five_and_sums_the_rest_exactly() {
        let values = ["0.1", "9", "0.2", "30", "30", "7", "0.3", "12", "x", "-4"];
        let json = many(values.len(), |n| format!(r#"["n{n}","{}"]"#, values[n]));
        let got = read(&json, ChartType::Bar, &config(Some("name"), &["total"]));
        let Body::Bars(bars) = got.body else { panic!() };
        // Equal values keep the order the rows came in; "x" is not a bar.
        assert_eq!(
            bars.top,
            pairs(&[
                ("n3", "30"),
                ("n4", "30"),
                ("n7", "12"),
                ("n1", "9"),
                ("n5", "7")
            ])
        );
        // 0.1 + 0.2 + 0.3 + -4 over four rows, with no float in the way.
        assert_eq!(bars.others, Some(("-3.4".to_owned(), 4)));
    }

    #[test]
    fn a_short_bar_card_has_no_others_and_a_long_one_stays_five() {
        let json = many(3, |n| format!(r#"["n{n}",{}]"#, n + 1));
        let Body::Bars(bars) = read(&json, ChartType::Pie, &config(None, &[])).body else {
            panic!()
        };
        assert_eq!((bars.top.len(), bars.others), (3, None));
        assert_eq!(
            bars.top[0],
            Pair {
                label: "n2".to_owned(),
                value: "3".to_owned()
            }
        );

        let json = many(30_000, |n| format!(r#"["n{n}",{}]"#, (n * 7919) % 10_007));
        let Body::Bars(bars) = read(&json, ChartType::Funnel, &config(None, &[])).body else {
            panic!()
        };
        assert_eq!(bars.top.len(), TOP);
        assert_eq!(bars.others.map(|(_, count)| count), Some(29_995));
    }

    #[test]
    fn a_line_card_keeps_the_last_seven_rows_in_order() {
        let json = many(100_000, |n| format!(r#"["d{n}",{n}]"#));
        let got = read(&json, ChartType::Line, &config(Some("name"), &["total"]));
        let Body::Series(points) = got.body else {
            panic!()
        };
        assert_eq!(points.len(), LAST);
        assert_eq!(
            points[0],
            Pair {
                label: "d99993".to_owned(),
                value: "99993".to_owned()
            }
        );
        assert_eq!(points[6].value, "99999");
        let few = many(3, |n| format!(r#"["d{n}",{n}]"#));
        let Body::Series(points) = read(&few, ChartType::Combo, &config(None, &[])).body else {
            panic!()
        };
        assert_eq!(points.len(), 3);
    }

    #[test]
    fn a_table_keeps_five_rows_of_four_cells_and_counts_the_rest() {
        let rows: Vec<String> = (0..12)
            .map(|n| format!(r#"[{n},"name {n}",null,true,"hidden",9]"#))
            .collect();
        let json = format!(
            r#"{{"columns":["id","name","a","b","c","d"],"rows":[{}],"truncated":true}}"#,
            rows.join(",")
        );
        let mut cfg = config(None, &[]);
        cfg.money = vec!["name".to_owned(), "c".to_owned()];
        for kind in [
            ChartType::Table,
            ChartType::Pivot,
            ChartType::Map,
            ChartType::Waterfall,
            ChartType::Sankey,
        ] {
            let Body::Table(table) = read(&json, kind, &cfg).body else {
                panic!("expected a bounded source table for {kind:?}")
            };
            assert_eq!(table.columns, ["id", "name", "a", "b"]);
            assert!(table.more_columns && table.cut);
            assert_eq!(table.count, 12);
            assert_eq!(table.rows.len(), TABLE_ROWS);
            assert_eq!(table.rows[1], ["1", "name 1", "", "true"]);
            assert_eq!(table.money, [false, true, false, false]);
        }
    }

    #[test]
    fn a_table_is_mailed_as_its_card_shows_it() {
        let json = r#"{"columns":["id","phone","total","status"],"rows":[[7,"0500","12.50",1]],"truncated":false}"#;
        let mut cfg = config(None, &[]);
        cfg.money = vec!["total".to_owned()];
        cfg.table_columns = serde_json::from_value(serde_json::json!([
            {"name": "total", "label": "المبلغ"},
            {"name": "phone", "hidden": true},
            {"name": "status", "values": {"1": "مكتمل"}},
        ]))
        .unwrap();
        let Body::Table(table) = read(json, ChartType::Table, &cfg).body else {
            panic!()
        };
        assert_eq!(table.columns, ["المبلغ", "status", "id"]);
        assert_eq!(table.rows, [["12.50", "مكتمل", "7"]]);
        assert_eq!(table.money, [true, false, false]);
        assert!(!table.more_columns);
        // A chart that a message can only write as a table draws from every column of its result.
        let Body::Table(table) = read(json, ChartType::Waterfall, &cfg).body else {
            panic!()
        };
        assert_eq!(table.columns, ["id", "phone", "total", "status"]);
    }

    #[test]
    fn a_split_chart_names_both_columns_of_each_row_it_keeps() {
        let json = r#"{"columns":["day","status","total"],
            "rows":[["d1","paid",5],["d1","late",9],["d2","paid",7]],"truncated":false}"#;
        let mut cfg = config(Some("day"), &["total"]);
        cfg.col_col = Some("status".to_owned());
        let Body::Bars(bars) = read(json, ChartType::Bar, &cfg).body else {
            panic!()
        };
        let ranked = [("d1 · late", "9"), ("d2 · paid", "7"), ("d1 · paid", "5")];
        assert_eq!(bars.top, pairs(&ranked));
        for kind in [ChartType::Line, ChartType::Area] {
            let Body::Series(points) = read(json, kind, &cfg).body else {
                panic!()
            };
            let recent = [("d1 · paid", "5"), ("d1 · late", "9"), ("d2 · paid", "7")];
            assert_eq!(points, pairs(&recent), "{kind:?}");
        }
        // A result that no longer has the second column still has its labels.
        cfg.col_col = Some("gone".to_owned());
        let Body::Series(points) = read(json, ChartType::Line, &cfg).body else {
            panic!()
        };
        assert_eq!(points[2].label, "d2");
    }

    #[test]
    fn a_long_or_an_absent_name_leaves_the_other_one_in_the_line() {
        let long = "ب".repeat(200);
        let json = format!(
            r#"{{"columns":["city","status","total"],"rows":[["{long}","paid",3],
                ["Riyadh","{long}",2],["Riyadh",null,1]],"truncated":false}}"#
        );
        let mut cfg = config(Some("city"), &["total"]);
        cfg.col_col = Some("status".to_owned());
        let Body::Series(points) = read(&json, ChartType::Line, &cfg).body else {
            panic!()
        };
        assert!(points[0].label.ends_with("… · paid"));
        assert!(points[1].label.starts_with("Riyadh · ب"));
        assert_eq!(points[2].label, "Riyadh · —");
        for point in points {
            assert!(point.label.chars().count() <= MAX_CELL_CHARS);
        }
    }

    #[test]
    fn a_cell_is_cut_to_the_length_a_message_shows() {
        let long = "ب".repeat(500);
        let json = format!(r#"{{"columns":["t"],"rows":[["{long}"]],"truncated":false}}"#);
        let Body::Table(table) = read(&json, ChartType::Table, &config(None, &[])).body else {
            panic!()
        };
        assert_eq!(table.rows[0][0].chars().count(), MAX_CELL_CHARS);
        assert!(table.rows[0][0].ends_with('…'));
    }

    #[test]
    fn a_result_that_is_not_the_engines_is_none() {
        let chunks = [b"[1,2".to_vec()];
        assert_eq!(
            body_of(&chunks, ChartType::Table, &VisualConfig::default()),
            None
        );
        let none: [Vec<u8>; 0] = [];
        assert_eq!(
            body_of(&none, ChartType::Kpi, &VisualConfig::default()),
            None
        );
    }
}
