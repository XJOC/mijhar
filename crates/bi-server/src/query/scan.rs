//! Reads a run's JSON result (`{"columns":[...],"rows":[[...]],"truncated":b}`)
//! one row at a time, straight from the chunks the engine wrote. Only the
//! row being read is ever in memory as a value; the rows before it are gone.

use std::fmt;
use std::io::Read;

use serde::Deserialize;
use serde::de::{DeserializeSeed, Deserializer, Error, IgnoredAny, MapAccess, SeqAccess, Visitor};

/// One cell of a row, as the engine's JSON writer spells it: a DECIMAL is a
/// string, so a number here is an integer or a float.
#[derive(Debug, PartialEq)]
pub enum Cell {
    Null,
    Number(String),
    Text(String),
    Bool(bool),
}

impl Cell {
    /// The cell as a person reads it, for a table in a message.
    pub fn text(&self) -> String {
        match self {
            Self::Null => String::new(),
            Self::Number(text) | Self::Text(text) => text.clone(),
            Self::Bool(value) => value.to_string(),
        }
    }
}

impl<'de> Deserialize<'de> for Cell {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct CellVisitor;

        impl Visitor<'_> for CellVisitor {
            type Value = Cell;

            fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                f.write_str("a cell")
            }

            fn visit_unit<E: Error>(self) -> Result<Cell, E> {
                Ok(Cell::Null)
            }

            fn visit_bool<E: Error>(self, value: bool) -> Result<Cell, E> {
                Ok(Cell::Bool(value))
            }

            fn visit_i64<E: Error>(self, value: i64) -> Result<Cell, E> {
                Ok(Cell::Number(value.to_string()))
            }

            fn visit_u64<E: Error>(self, value: u64) -> Result<Cell, E> {
                Ok(Cell::Number(value.to_string()))
            }

            // `Display` of a float never uses an exponent, so the text is a
            // plain decimal.
            fn visit_f64<E: Error>(self, value: f64) -> Result<Cell, E> {
                Ok(Cell::Number(value.to_string()))
            }

            fn visit_str<E: Error>(self, value: &str) -> Result<Cell, E> {
                Ok(Cell::Text(value.to_owned()))
            }
        }

        deserializer.deserialize_any(CellVisitor)
    }
}

/// What reads the rows: a closure for the column names and one for each row.
/// Either returns `Err` to stop the scan, keeping its own reason.
pub struct Handlers<C, R> {
    pub on_columns: C,
    pub on_row: R,
}

/// Scans the chunks of one result into `handlers`. Returns the `truncated`
/// flag, or `None` when a handler stopped the scan or the JSON is not a
/// result.
pub fn scan<B, C, R>(chunks: &[B], mut handlers: Handlers<C, R>) -> Option<bool>
where
    B: AsRef<[u8]>,
    C: FnMut(Vec<String>) -> Result<(), ()>,
    R: FnMut(Vec<Cell>) -> Result<(), ()>,
{
    let mut deserializer = serde_json::Deserializer::from_reader(Chunks { chunks, at: 0 });
    ResultSeed {
        handlers: &mut handlers,
    }
    .deserialize(&mut deserializer)
    .ok()
}

/// The chunks read as one stream, without joining them.
struct Chunks<'a, B> {
    chunks: &'a [B],
    at: usize,
}

impl<B: AsRef<[u8]>> Read for Chunks<'_, B> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        while let Some(chunk) = self.chunks.first() {
            let rest = chunk.as_ref().get(self.at..).unwrap_or_default();
            if rest.is_empty() {
                self.chunks = self.chunks.get(1..).unwrap_or_default();
                self.at = 0;
                continue;
            }
            let count = rest.len().min(buf.len());
            buf[..count].copy_from_slice(&rest[..count]);
            self.at += count;
            return Ok(count);
        }
        Ok(0)
    }
}

struct ResultSeed<'a, C, R> {
    handlers: &'a mut Handlers<C, R>,
}

impl<'de, C, R> DeserializeSeed<'de> for ResultSeed<'_, C, R>
where
    C: FnMut(Vec<String>) -> Result<(), ()>,
    R: FnMut(Vec<Cell>) -> Result<(), ()>,
{
    type Value = bool;

    fn deserialize<D: Deserializer<'de>>(self, deserializer: D) -> Result<bool, D::Error> {
        deserializer.deserialize_map(self)
    }
}

impl<'de, C, R> Visitor<'de> for ResultSeed<'_, C, R>
where
    C: FnMut(Vec<String>) -> Result<(), ()>,
    R: FnMut(Vec<Cell>) -> Result<(), ()>,
{
    type Value = bool;

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("a result")
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<bool, A::Error> {
        let mut truncated = false;
        while let Some(key) = map.next_key::<String>()? {
            match key.as_str() {
                "columns" => {
                    let columns = map.next_value::<Vec<String>>()?;
                    (self.handlers.on_columns)(columns)
                        .map_err(|()| A::Error::custom("stopped"))?;
                }
                "rows" => map.next_value_seed(RowsSeed {
                    on_row: &mut self.handlers.on_row,
                })?,
                "truncated" => truncated = map.next_value()?,
                _ => {
                    map.next_value::<IgnoredAny>()?;
                }
            }
        }
        Ok(truncated)
    }
}

struct RowsSeed<'a, R> {
    on_row: &'a mut R,
}

impl<'de, R: FnMut(Vec<Cell>) -> Result<(), ()>> DeserializeSeed<'de> for RowsSeed<'_, R> {
    type Value = ();

    fn deserialize<D: Deserializer<'de>>(self, deserializer: D) -> Result<(), D::Error> {
        deserializer.deserialize_seq(self)
    }
}

impl<'de, R: FnMut(Vec<Cell>) -> Result<(), ()>> Visitor<'de> for RowsSeed<'_, R> {
    type Value = ();

    fn expecting(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("rows")
    }

    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<(), A::Error> {
        while let Some(cells) = seq.next_element::<Vec<Cell>>()? {
            (self.on_row)(cells).map_err(|()| A::Error::custom("stopped"))?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Default)]
    struct Collected {
        columns: Vec<String>,
        rows: Vec<Vec<Cell>>,
    }

    fn run(chunks: &[Vec<u8>], stop_at: Option<usize>) -> (Option<bool>, Collected) {
        let mut got = Collected::default();
        let columns = &mut got.columns;
        let rows = &mut got.rows;
        let truncated = scan(
            chunks,
            Handlers {
                on_columns: |names| {
                    *columns = names;
                    Ok(())
                },
                on_row: |cells| {
                    rows.push(cells);
                    if stop_at == Some(rows.len()) {
                        return Err(());
                    }
                    Ok(())
                },
            },
        );
        (truncated, got)
    }

    fn chunks(parts: &[&str]) -> Vec<Vec<u8>> {
        parts.iter().map(|part| part.as_bytes().to_vec()).collect()
    }

    #[test]
    fn rows_arrive_one_by_one_whatever_the_chunk_boundaries() {
        let whole =
            r#"{"columns":["a","b"],"rows":[[1,"2.50"],[null,true],[1.5,"x"]],"truncated":false}"#;
        for split in 1..whole.len() {
            let (head, tail) = whole.split_at(split);
            let (truncated, got) = run(&chunks(&[head, "", tail]), None);
            assert_eq!(truncated, Some(false), "split at {split}");
            assert_eq!(got.columns, ["a", "b"]);
            assert_eq!(
                got.rows,
                [
                    vec![Cell::Number("1".into()), Cell::Text("2.50".into())],
                    vec![Cell::Null, Cell::Bool(true)],
                    vec![Cell::Number("1.5".into()), Cell::Text("x".into())],
                ]
            );
        }
    }

    #[test]
    fn the_truncated_flag_and_an_empty_result_are_read() {
        let cut = chunks(&[r#"{"columns":["a"],"rows":[],"truncated":true}"#]);
        let (truncated, got) = run(&cut, None);
        assert_eq!(truncated, Some(true));
        assert!(got.rows.is_empty());
    }

    #[test]
    fn a_handler_that_stops_ends_the_scan_and_bad_json_is_none() {
        let result = chunks(&[r#"{"columns":["a"],"rows":[[1],[2],[3]],"truncated":false}"#]);
        let (truncated, got) = run(&result, Some(2));
        assert_eq!(truncated, None);
        assert_eq!(got.rows.len(), 2);
        assert_eq!(run(&chunks(&["[1,2"]), None).0, None);
        assert_eq!(run(&[], None).0, None);
    }

    #[test]
    fn cells_read_back_as_text() {
        assert_eq!(Cell::Null.text(), "");
        assert_eq!(Cell::Number("7".into()).text(), "7");
        assert_eq!(Cell::Bool(false).text(), "false");
    }
}
