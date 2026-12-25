//! The columns of a card as a message lists them: the first few of those the
//! card shows, under the names it gives them. A recipient may have no account,
//! so what the card hides must not reach them.

use bi_store::json_fields::{TableColumn, shown_columns};

use crate::query::scan::Cell;

/// Empty until the names of the result are known.
#[derive(Default)]
pub(crate) struct Columns<'a> {
    listed: Vec<Column<'a>>,
    /// Whether the card shows more columns than these.
    pub more: bool,
}

pub(crate) struct Column<'a> {
    /// The place of its cells in a row.
    at: usize,
    /// Its name in the result.
    pub name: String,
    setting: Option<&'a TableColumn>,
}

impl<'a> Columns<'a> {
    /// The first `most` columns the card shows of a result that has `names`.
    pub fn of(settings: &'a [TableColumn], names: &[String], most: usize) -> Self {
        let shown = shown_columns(settings, names);
        Self {
            more: shown.len() > most,
            listed: shown
                .into_iter()
                .take(most)
                .filter_map(|(at, setting)| {
                    let name = names.get(at)?.clone();
                    Some(Column { at, name, setting })
                })
                .collect(),
        }
    }

    pub fn iter(&self) -> impl Iterator<Item = &Column<'a>> {
        self.listed.iter()
    }

    pub fn titles(&self) -> Vec<String> {
        self.iter()
            .map(|column| column.title().to_owned())
            .collect()
    }

    /// The listed cells of `row`, as the card writes them.
    pub fn cells(&self, row: &[Cell]) -> Vec<String> {
        self.iter()
            .map(|column| column.text(row.get(column.at).unwrap_or(&Cell::Null)))
            .collect()
    }
}

impl Column<'_> {
    fn title(&self) -> &str {
        self.setting
            .and_then(|setting| setting.label.as_deref())
            .unwrap_or(&self.name)
    }

    fn text(&self, cell: &Cell) -> String {
        let text = cell.text();
        match self.setting.and_then(|setting| setting.values.get(&text)) {
            Some(name) if !matches!(cell, Cell::Null) => name.clone(),
            _ => text,
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn settings(value: serde_json::Value) -> Vec<TableColumn> {
        serde_json::from_value(value).unwrap()
    }

    fn names(names: &[&str]) -> Vec<String> {
        names.iter().map(|name| (*name).to_owned()).collect()
    }

    #[test]
    fn a_message_lists_what_the_card_shows_and_nothing_it_hides() {
        let card = settings(json!([
            {"name": "status", "label": "الحالة", "values": {"1": "مكتمل", "true": "نعم", "": "فارغ"}},
            {"name": "phone", "hidden": true},
            {"name": "id"},
        ]));
        let columns = Columns::of(&card, &names(&["id", "phone", "status", "city"]), 2);
        assert_eq!(columns.titles(), ["الحالة", "id"]);
        assert!(columns.more);
        let row = |status: Cell| [Cell::Number("7".into()), Cell::Text("0500".into()), status];
        assert_eq!(
            columns.cells(&row(Cell::Number("1".into()))),
            ["مكتمل", "7"]
        );
        assert_eq!(columns.cells(&row(Cell::Bool(true))), ["نعم", "7"]);
        assert_eq!(columns.cells(&row(Cell::Text("2".into()))), ["2", "7"]);
        // A name for an empty text is not a name for a missing value.
        assert_eq!(columns.cells(&row(Cell::Null)), ["", "7"]);
        assert_eq!(
            columns.cells(&row(Cell::Text(String::new()))),
            ["فارغ", "7"]
        );
    }

    #[test]
    fn hidden_columns_are_not_counted_among_the_ones_left_out() {
        let card = settings(json!([{"name": "phone", "hidden": true}]));
        let columns = Columns::of(&card, &names(&["id", "phone", "city"]), 2);
        assert_eq!(columns.titles(), ["id", "city"]);
        assert!(!columns.more);
    }
}
