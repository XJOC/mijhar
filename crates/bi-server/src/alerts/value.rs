//! The number of an alert, read from a card's result one row at a time. Only
//! what the rule needs is kept: the first row, the last value, a running
//! sum, the largest or smallest value, or the first few rows of a table.
//! Numbers are `DECIMAL`s kept as digits and compared as decimals, never as
//! floats, so `50.0` is the limit `50` and `0.1 + 0.2` is `0.3`.

use std::cell::RefCell;
use std::cmp::Ordering;

use bi_engine::limits::Output;
use bi_store::decimal::Decimal;
use bi_store::json_fields::{Pick, TableColumn};
use bi_store::repos::alerts::Op;

use crate::mail::Columns;
use crate::query::scan::{Cell, Handlers, scan};

/// Rows and columns a table alert keeps for its message.
pub const SAMPLE_ROWS: usize = 5;
pub const SAMPLE_COLUMNS: usize = 4;

/// What the card's number is, by the kind of card and the alert's choice.
#[derive(Debug, Clone, Copy)]
pub enum Shape<'a> {
    /// A card that is a number itself: its first row, in the column its
    /// `visual_config` names, else `current_value`, else the first one.
    Card { preferred: Option<&'a str> },
    /// A column of any card, made one number by `pick`.
    Column { name: &'a str, pick: Pick },
    /// "Rows appear": whether there is a row, and the first few, with the
    /// columns the card shows.
    Rows { settings: &'a [TableColumn] },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Reading {
    /// The number as text: the digits the database gave, or the sum.
    Number(String),
    Rows(Sample),
}

/// The head of a table result.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sample {
    /// Rows the read counted, which stops at the project's row limit.
    pub count: u64,
    /// Whether the card has more rows than were read.
    pub more: bool,
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum ValueError {
    #[error("the column is not in the result")]
    ColumnMissing,
    #[error("the card returned no number")]
    Empty,
}

impl ValueError {
    pub fn code(self) -> &'static str {
        match self {
            Self::ColumnMissing => "alert_column_missing",
            Self::Empty => "alert_value_empty",
        }
    }
}

impl Reading {
    /// Whether the condition holds. `limit` is the decimal text of the alert;
    /// "above" and "below" are strict, so the limit itself holds neither.
    pub fn holds(&self, op: Op, limit: Option<&str>) -> bool {
        match (self, op) {
            (Self::Rows(sample), Op::Rows) => sample.count > 0,
            (Self::Number(value), Op::Gt | Op::Lt) => {
                let (Some(value), Some(limit)) =
                    (Decimal::parse(value), limit.and_then(Decimal::parse))
                else {
                    return false;
                };
                matches!(
                    (value.cmp(&limit), op),
                    (Ordering::Greater, Op::Gt) | (Ordering::Less, Op::Lt)
                )
            }
            _ => false,
        }
    }
}

/// Reads `output` for `shape`.
pub fn read(output: &Output, shape: Shape<'_>) -> Result<Reading, ValueError> {
    let reader = RefCell::new(Reader::new(shape));
    let truncated = scan(
        &output.chunks,
        Handlers {
            on_columns: |names: Vec<String>| record(&reader, |r| r.columns(&names)),
            on_row: |cells: Vec<Cell>| record(&reader, |r| r.row(&cells)),
        },
    );
    let reader = reader.into_inner();
    if let Some(why) = reader.failed {
        return Err(why);
    }
    // A result that is not the engine's shape has no number to give.
    let truncated = truncated.ok_or(ValueError::Empty)?;
    reader.finish(truncated)
}

/// Runs one step on the reader; a step that fails stops the scan and leaves
/// its reason in the reader.
fn record<'a>(
    reader: &RefCell<Reader<'a>>,
    step: impl FnOnce(&mut Reader<'a>) -> Result<(), ValueError>,
) -> Result<(), ()> {
    let mut reader = reader.try_borrow_mut().map_err(|_| ())?;
    step(&mut reader).map_err(|why| reader.failed = Some(why))
}

#[derive(Debug, Clone)]
struct Parsed {
    number: Decimal,
    text: String,
}

struct Reader<'a> {
    shape: Shape<'a>,
    /// The columns of the sample; none for a number.
    listed: Columns<'a>,
    /// The column the number is in; unused by "rows appear".
    at: usize,
    rows: u64,
    sample: Vec<Vec<String>>,
    /// The value kept so far: the first, the last or the extreme.
    kept: Option<Parsed>,
    sum: Option<Decimal>,
    failed: Option<ValueError>,
}

impl<'a> Reader<'a> {
    fn new(shape: Shape<'a>) -> Self {
        Self {
            shape,
            listed: Columns::default(),
            at: 0,
            rows: 0,
            sample: Vec::new(),
            kept: None,
            sum: None,
            failed: None,
        }
    }

    fn columns(&mut self, names: &[String]) -> Result<(), ValueError> {
        let find = |wanted: &str| names.iter().position(|name| name == wanted);
        self.at = match self.shape {
            Shape::Rows { settings } => {
                self.listed = Columns::of(settings, names, SAMPLE_COLUMNS);
                0
            }
            Shape::Column { name, .. } => find(name).ok_or(ValueError::ColumnMissing)?,
            Shape::Card {
                preferred: Some(name),
            } => find(name).ok_or(ValueError::ColumnMissing)?,
            Shape::Card { preferred: None } => find("current_value").unwrap_or(0),
        };
        Ok(())
    }

    fn row(&mut self, cells: &[Cell]) -> Result<(), ValueError> {
        self.rows += 1;
        if matches!(self.shape, Shape::Rows { .. }) {
            if self.sample.len() < SAMPLE_ROWS {
                self.sample.push(self.listed.cells(cells));
            }
            return Ok(());
        }
        let cell = cells.get(self.at).unwrap_or(&Cell::Null);
        match self.shape {
            Shape::Card { .. } if self.rows == 1 => self.kept = Some(number(cell)?),
            Shape::Card { .. } | Shape::Rows { .. } => {}
            Shape::Column { pick, .. } => self.pick(pick, cell)?,
        }
        Ok(())
    }

    /// The last row's value must be a number, whatever the rows before it
    /// held; the others skip a `NULL`, as SQL does, and fail only when
    /// nothing was left.
    fn pick(&mut self, pick: Pick, cell: &Cell) -> Result<(), ValueError> {
        if pick == Pick::Last {
            self.kept = number(cell).ok();
            return Ok(());
        }
        if matches!(cell, Cell::Null) {
            return Ok(());
        }
        let value = number(cell)?;
        match pick {
            Pick::Sum => {
                self.sum = Some(match self.sum.take() {
                    Some(sum) => sum.plus(&value.number),
                    None => value.number,
                });
            }
            Pick::Max | Pick::Min => {
                let wanted = if pick == Pick::Max {
                    Ordering::Greater
                } else {
                    Ordering::Less
                };
                let better = self
                    .kept
                    .as_ref()
                    .is_none_or(|kept| value.number.cmp(&kept.number) == wanted);
                if better {
                    self.kept = Some(value);
                }
            }
            Pick::Last => {}
        }
        Ok(())
    }

    fn finish(self, truncated: bool) -> Result<Reading, ValueError> {
        match self.shape {
            Shape::Rows { .. } => Ok(Reading::Rows(Sample {
                count: self.rows,
                more: truncated,
                columns: self.listed.titles(),
                rows: self.sample,
            })),
            Shape::Column {
                pick: Pick::Sum, ..
            } => self
                .sum
                .map(|sum| Reading::Number(sum.to_string()))
                .ok_or(ValueError::Empty),
            _ => self
                .kept
                .map(|kept| Reading::Number(kept.text))
                .ok_or(ValueError::Empty),
        }
    }
}

/// A cell as a number: a number, or the digits of a `DECIMAL` or of an
/// integer too big for a float. Anything else, `NULL` included, is no number.
fn number(cell: &Cell) -> Result<Parsed, ValueError> {
    match cell {
        Cell::Number(text) | Cell::Text(text) => Decimal::parse(text.trim())
            .map(|number| Parsed {
                number,
                text: text.trim().to_owned(),
            })
            .ok_or(ValueError::Empty),
        Cell::Null | Cell::Bool(_) => Err(ValueError::Empty),
    }
}

#[cfg(test)]
mod tests {
    use bi_engine::json::JsonWriter;
    use bi_engine::limits::{Cell as Out, Limits};

    use super::*;

    const ROOMY: Limits = Limits {
        max_rows: 1000,
        max_bytes: 1 << 20,
    };

    /// A result the engine's own writer makes, so the cells are spelled as
    /// they are in production: DECIMAL as text, big integers as text.
    fn result(columns: &[&str], rows: &[Vec<Out<'_>>]) -> Output {
        let mut writer = JsonWriter::new(ROOMY, columns.iter().copied()).unwrap();
        for row in rows {
            assert!(writer.begin_row());
            for cell in row {
                writer.cell(*cell);
            }
            assert!(writer.end_row());
        }
        writer.finish()
    }

    /// A card without column settings.
    const PLAIN: Shape<'_> = Shape::Rows { settings: &[] };

    fn pick(name: &str, pick: Pick) -> Shape<'_> {
        Shape::Column { name, pick }
    }

    fn number_of(output: &Output, shape: Shape<'_>) -> Result<String, ValueError> {
        match read(output, shape)? {
            Reading::Number(text) => Ok(text),
            Reading::Rows(_) => panic!("a table, not a number"),
        }
    }

    #[test]
    fn a_card_that_is_a_number_gives_its_first_row() {
        let out = result(
            &["total"],
            &[vec![Out::Decimal("47.10")], vec![Out::Decimal("9")]],
        );
        let card = Shape::Card { preferred: None };
        assert_eq!(number_of(&out, card).unwrap(), "47.10");
    }

    #[test]
    fn a_card_reads_the_column_it_names_then_current_value_then_the_first() {
        let out = result(
            &["previous_value", "current_value"],
            &[vec![Out::Int(3), Out::Int(8)]],
        );
        assert_eq!(
            number_of(&out, Shape::Card { preferred: None }).unwrap(),
            "8"
        );
        assert_eq!(
            number_of(
                &out,
                Shape::Card {
                    preferred: Some("previous_value")
                }
            )
            .unwrap(),
            "3"
        );
        let plain = result(&["a", "b"], &[vec![Out::Int(5), Out::Int(6)]]);
        assert_eq!(
            number_of(&plain, Shape::Card { preferred: None }).unwrap(),
            "5"
        );
        assert_eq!(
            read(
                &plain,
                Shape::Card {
                    preferred: Some("gone")
                }
            ),
            Err(ValueError::ColumnMissing)
        );
    }

    #[test]
    fn every_mysql_number_type_reads_as_digits() {
        let cases: [(Out<'_>, &str); 7] = [
            (Out::Int(-42), "-42"),
            (
                Out::UInt(18_446_744_073_709_551_615),
                "18446744073709551615",
            ),
            (Out::Int(i64::MIN), "-9223372036854775808"),
            (
                Out::Decimal("123456789012345678901234567890.12"),
                "123456789012345678901234567890.12",
            ),
            (Out::Float(1.5), "1.5"),
            (Out::Float(0.1), "0.1"),
            (Out::Text("7"), "7"),
        ];
        for (cell, want) in cases {
            let out = result(&["v"], &[vec![cell]]);
            assert_eq!(
                number_of(&out, Shape::Card { preferred: None }).unwrap(),
                want
            );
        }
    }

    #[test]
    fn what_is_not_a_number_is_no_value() {
        for cell in [
            Out::Null,
            Out::Text("abc"),
            Out::Bool(true),
            Out::Text(""),
            Out::Date("2026-12-01"),
        ] {
            let out = result(&["v"], &[vec![cell]]);
            assert_eq!(
                read(&out, Shape::Card { preferred: None }),
                Err(ValueError::Empty),
                "{cell:?}"
            );
        }
        let no_rows = result(&["v"], &[]);
        assert_eq!(
            read(&no_rows, Shape::Card { preferred: None }),
            Err(ValueError::Empty)
        );
        assert_eq!(read(&no_rows, pick("v", Pick::Sum)), Err(ValueError::Empty));
        assert_eq!(
            read(&no_rows, pick("v", Pick::Last)),
            Err(ValueError::Empty)
        );
    }

    #[test]
    fn a_missing_column_is_reported_even_for_an_empty_result() {
        let no_rows = result(&["a"], &[]);
        assert_eq!(
            read(&no_rows, pick("revenue", Pick::Last)),
            Err(ValueError::ColumnMissing)
        );
        let some = result(&["a"], &[vec![Out::Int(1)]]);
        assert_eq!(
            read(&some, pick("revenue", Pick::Max)),
            Err(ValueError::ColumnMissing)
        );
    }

    fn series() -> Output {
        result(
            &["day", "revenue"],
            &[
                vec![Out::Date("2026-12-01"), Out::Decimal("10.10")],
                vec![Out::Date("2026-12-02"), Out::Decimal("30.20")],
                vec![Out::Date("2026-12-03"), Out::Decimal("20.30")],
            ],
        )
    }

    #[test]
    fn last_sum_max_and_min_of_a_column() {
        let out = series();
        assert_eq!(
            number_of(&out, pick("revenue", Pick::Last)).unwrap(),
            "20.30"
        );
        assert_eq!(number_of(&out, pick("revenue", Pick::Sum)).unwrap(), "60.6");
        assert_eq!(
            number_of(&out, pick("revenue", Pick::Max)).unwrap(),
            "30.20"
        );
        assert_eq!(
            number_of(&out, pick("revenue", Pick::Min)).unwrap(),
            "10.10"
        );
    }

    #[test]
    fn a_sum_is_exact_where_a_float_is_not() {
        let out = result(
            &["v"],
            &[
                vec![Out::Decimal("0.1")],
                vec![Out::Decimal("0.2")],
                vec![Out::Decimal("-0.3")],
            ],
        );
        assert_eq!(number_of(&out, pick("v", Pick::Sum)).unwrap(), "0");
        let big = result(
            &["v"],
            &[
                vec![Out::UInt(18_446_744_073_709_551_615)],
                vec![Out::UInt(18_446_744_073_709_551_615)],
            ],
        );
        assert_eq!(
            number_of(&big, pick("v", Pick::Sum)).unwrap(),
            "36893488147419103230"
        );
    }

    #[test]
    fn the_extremes_compare_as_numbers_not_as_text() {
        let out = result(
            &["v"],
            &[vec![Out::Int(9)], vec![Out::Int(100)], vec![Out::Int(-5)]],
        );
        assert_eq!(number_of(&out, pick("v", Pick::Max)).unwrap(), "100");
        assert_eq!(number_of(&out, pick("v", Pick::Min)).unwrap(), "-5");
    }

    #[test]
    fn a_null_is_skipped_by_sum_max_and_min_and_fails_last() {
        let rows = [vec![Out::Int(4)], vec![Out::Null], vec![Out::Int(6)]];
        let out = result(&["v"], &rows);
        assert_eq!(number_of(&out, pick("v", Pick::Sum)).unwrap(), "10");
        assert_eq!(number_of(&out, pick("v", Pick::Max)).unwrap(), "6");
        assert_eq!(number_of(&out, pick("v", Pick::Min)).unwrap(), "4");
        assert_eq!(number_of(&out, pick("v", Pick::Last)).unwrap(), "6");

        let trailing = result(&["v"], &[vec![Out::Int(4)], vec![Out::Null]]);
        assert_eq!(
            read(&trailing, pick("v", Pick::Last)),
            Err(ValueError::Empty)
        );
        let only_nulls = result(&["v"], &[vec![Out::Null], vec![Out::Null]]);
        assert_eq!(
            read(&only_nulls, pick("v", Pick::Max)),
            Err(ValueError::Empty)
        );
        // A value that is not a number is no skip: the column is wrong.
        let text = result(&["v"], &[vec![Out::Int(1)], vec![Out::Text("n/a")]]);
        assert_eq!(read(&text, pick("v", Pick::Sum)), Err(ValueError::Empty));
    }

    #[test]
    fn rows_appear_keeps_the_head_of_the_table_and_a_count() {
        let rows: Vec<Vec<Out<'_>>> = (0..8)
            .map(|n| {
                vec![
                    Out::Int(n),
                    Out::Text("a"),
                    Out::Null,
                    Out::Bool(true),
                    Out::Int(99),
                ]
            })
            .collect();
        let out = result(&["a", "b", "c", "d", "e"], &rows);
        let Reading::Rows(sample) = read(&out, PLAIN).unwrap() else {
            panic!("rows expected");
        };
        assert_eq!(sample.count, 8);
        assert!(!sample.more);
        assert_eq!(sample.columns, ["a", "b", "c", "d"]);
        assert_eq!(sample.rows.len(), SAMPLE_ROWS);
        assert_eq!(sample.rows[0], ["0", "a", "", "true"]);
        assert_eq!(sample.rows[4][0], "4");

        let none = result(&["a"], &[]);
        let Reading::Rows(empty) = read(&none, PLAIN).unwrap() else {
            panic!("rows expected");
        };
        assert_eq!(empty.count, 0);
        assert!(!Reading::Rows(empty).holds(Op::Rows, None));
    }

    #[test]
    fn the_sample_holds_no_column_the_card_hides() {
        let settings: Vec<TableColumn> = serde_json::from_value(serde_json::json!([
            {"name": "total", "label": "المبلغ"},
            {"name": "phone", "hidden": true},
        ]))
        .unwrap();
        let out = result(
            &["id", "phone", "total"],
            &[vec![Out::Int(7), Out::Text("0500"), Out::Int(12)]],
        );
        let rows = Shape::Rows {
            settings: &settings,
        };
        let Reading::Rows(sample) = read(&out, rows).unwrap() else {
            panic!("rows expected");
        };
        assert_eq!(sample.columns, ["المبلغ", "id"]);
        assert_eq!(sample.rows, [["12", "7"]]);
    }

    #[test]
    fn a_cut_result_says_there_is_more() {
        let limits = Limits {
            max_rows: 2,
            max_bytes: 1 << 20,
        };
        let mut writer = JsonWriter::new(limits, ["a"]).unwrap();
        for n in 0..3 {
            if !writer.begin_row() {
                break;
            }
            writer.cell(Out::Int(n));
            writer.end_row();
        }
        let Reading::Rows(sample) = read(&writer.finish(), PLAIN).unwrap() else {
            panic!("rows expected");
        };
        assert_eq!((sample.count, sample.more), (2, true));
    }

    #[test]
    fn the_limit_itself_is_neither_above_nor_below() {
        let seen =
            |value: &str, op: Op, limit: &str| Reading::Number(value.into()).holds(op, Some(limit));
        assert!(seen("51", Op::Gt, "50"));
        assert!(!seen("50", Op::Gt, "50"));
        assert!(!seen("50.0", Op::Gt, "50"));
        assert!(!seen("50", Op::Lt, "50.00"));
        assert!(seen("49.99", Op::Lt, "50"));
        assert!(seen("-1", Op::Lt, "0"));
        assert!(seen(
            "0.3000000000000000002",
            Op::Gt,
            "0.3000000000000000001"
        ));
        assert!(!seen("0.30", Op::Gt, "0.3000000000000000001"));
        assert!(!Reading::Number("5".into()).holds(Op::Gt, None));
        assert!(!Reading::Number("5".into()).holds(Op::Rows, None));
        assert!(!Reading::Number("5".into()).holds(Op::Gt, Some("nope")));
    }

    #[test]
    fn an_output_that_is_not_a_result_has_no_number() {
        let output = Output {
            chunks: vec![b"[1,2".to_vec()],
            rows: 0,
            truncated: false,
        };
        assert_eq!(read(&output, PLAIN), Err(ValueError::Empty));
        assert_eq!(ValueError::Empty.code(), "alert_value_empty");
        assert_eq!(ValueError::ColumnMissing.code(), "alert_column_missing");
    }
}
