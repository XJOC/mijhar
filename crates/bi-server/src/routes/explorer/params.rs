//! The query string of a table's rows and export, and how it becomes the
//! engine's `TableQuery`. Names are passed on as given: the engine matches
//! them against the catalog, and that check is the only one.

use bi_engine::explorer::{Filter, PageRequest, Search, Sort, SortDirection, TableQuery};
use serde::Deserialize;

use crate::error::AppError;

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TableParams {
    page: Option<u64>,
    per_page: Option<u64>,
    sort_by: Option<String>,
    sort_dir: Option<Direction>,
    search_col: Option<String>,
    search: Option<String>,
    filter_col: Option<String>,
    filter_val: Option<String>,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Direction {
    Asc,
    Desc,
}

impl TableParams {
    /// The sort, search and filter on `table`, the same for a page and an
    /// export.
    pub fn query<'a>(&'a self, table: &'a str) -> Result<TableQuery<'a>, AppError> {
        let sort = pair(self.sort_by.as_deref(), self.sort_dir)?;
        let search = pair(self.search_col.as_deref(), self.search.as_deref())?;
        let filter = pair(self.filter_col.as_deref(), self.filter_val.as_deref())?;
        Ok(TableQuery {
            table,
            sort: sort.map(|(column, direction)| Sort {
                column,
                direction: match direction {
                    Direction::Asc => SortDirection::Asc,
                    Direction::Desc => SortDirection::Desc,
                },
            }),
            search: search.map(|(column, text)| Search { column, text }),
            filter: filter.map(|(column, value)| Filter { column, value }),
        })
    }

    /// Required for a page. Their range is the engine's to check, so a page
    /// out of range answers `explorer_invalid_page`.
    pub fn page(&self) -> Result<PageRequest, AppError> {
        match (self.page, self.per_page) {
            (Some(number), Some(size)) => Ok(PageRequest { number, size }),
            _ => Err(AppError::InvalidInput),
        }
    }
}

/// Both halves or neither; half a pair is a client bug worth saying so.
fn pair<A, B>(a: Option<A>, b: Option<B>) -> Result<Option<(A, B)>, AppError> {
    match (a, b) {
        (Some(a), Some(b)) => Ok(Some((a, b))),
        (None, None) => Ok(None),
        _ => Err(AppError::InvalidInput),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(value: &str) -> Option<String> {
        Some(value.to_owned())
    }

    #[test]
    fn every_parameter_reaches_the_table_query() {
        let params = TableParams {
            page: Some(3),
            per_page: Some(20),
            sort_by: text("id"),
            sort_dir: Some(Direction::Desc),
            search_col: text("note"),
            search: text("50%"),
            filter_col: text("customer_id"),
            filter_val: text("4"),
        };
        assert_eq!(
            params.query("orders").unwrap(),
            TableQuery {
                table: "orders",
                sort: Some(Sort {
                    column: "id",
                    direction: SortDirection::Desc,
                }),
                search: Some(Search {
                    column: "note",
                    text: "50%",
                }),
                filter: Some(Filter {
                    column: "customer_id",
                    value: "4",
                }),
            }
        );
        assert_eq!(
            params.page().unwrap(),
            PageRequest {
                number: 3,
                size: 20
            }
        );
    }

    #[test]
    fn no_parameters_means_the_plain_table() {
        let params = TableParams::default();
        assert_eq!(
            params.query("orders").unwrap(),
            TableQuery {
                table: "orders",
                sort: None,
                search: None,
                filter: None,
            }
        );
    }

    #[test]
    fn half_a_pair_is_invalid() {
        let halves = [
            TableParams {
                sort_by: text("id"),
                ..TableParams::default()
            },
            TableParams {
                sort_dir: Some(Direction::Asc),
                ..TableParams::default()
            },
            TableParams {
                search_col: text("note"),
                ..TableParams::default()
            },
            TableParams {
                search: text("x"),
                ..TableParams::default()
            },
            TableParams {
                filter_col: text("id"),
                ..TableParams::default()
            },
            TableParams {
                filter_val: text("1"),
                ..TableParams::default()
            },
        ];
        for params in halves {
            assert!(matches!(
                params.query("orders"),
                Err(AppError::InvalidInput)
            ));
        }
    }

    #[test]
    fn a_page_needs_its_number_and_size() {
        let no_size = TableParams {
            page: Some(1),
            ..TableParams::default()
        };
        assert!(matches!(no_size.page(), Err(AppError::InvalidInput)));
        let no_number = TableParams {
            per_page: Some(50),
            ..TableParams::default()
        };
        assert!(matches!(no_number.page(), Err(AppError::InvalidInput)));
        let out_of_range = TableParams {
            page: Some(0),
            per_page: Some(201),
            ..TableParams::default()
        };
        assert_eq!(
            out_of_range.page().unwrap(),
            PageRequest {
                number: 0,
                size: 201
            }
        );
    }
}
