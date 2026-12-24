//! Validate the engine's wide JSON result before it can enter the cache or
//! reach a reader. Only the current row, member keys and occupancy bits survive
//! parsing. An absent intersection is never filled from another one.

use std::collections::HashMap;
use std::hash::Hash;

use bi_engine::source::ProjectSource;
use bi_store::builder::MeasureFn;
use bi_store::decimal::Decimal;
use bi_store::json_fields::{PivotLevels, VisualConfig};
use bi_store::models::ChartType;
use bi_store::widget_rules::visual_config_fits;

use super::scan::{Cell, Handlers, scan};
use crate::error::AppError;
use crate::routes::input::require;

const MAX_NODES: usize = 500;
const MAX_CHANNELS: usize = 24;
// The footer and the all-channels column each contribute one more scope.
const MAX_ROWS: u64 = ((MAX_NODES + 1) * (MAX_CHANNELS + 1)) as u64;

pub(crate) fn cap(visual: &VisualConfig, source: &mut ProjectSource) {
    if visual.pivot_levels.is_some() {
        source.limits.max_rows = source.limits.max_rows.min(MAX_ROWS);
    }
}

pub(crate) fn check<B: AsRef<[u8]>>(visual: &VisualConfig, chunks: &[B]) -> Result<(), AppError> {
    let Some(levels) = &visual.pivot_levels else {
        return Ok(());
    };
    require(visual_config_fits(ChartType::Pivot, visual))?;
    let mut header = false;
    let mut index = Index {
        nodes: HashMap::new(),
        channels: HashMap::new(),
        seen: [0; MAX_NODES + 1],
        full: false,
    };
    let truncated = scan(
        chunks,
        Handlers {
            on_columns: |names: Vec<String>| {
                let expected = ["__level", "__all"]
                    .into_iter()
                    .chain(visual.x.as_deref())
                    .chain(levels.children.iter().map(String::as_str))
                    .chain(visual.col_col.as_deref())
                    .chain(levels.measures.iter().map(|m| m.alias.as_str()));
                if header || !names.iter().map(String::as_str).eq(expected) {
                    return Err(());
                }
                header = true;
                Ok(())
            },
            on_row: |cells| index.insert(cells, levels),
        },
    );
    // A reader can narrow the filters of a result that is only too large.
    // Any other mismatch is a broken result, which no reader can put right.
    if index.full || truncated == Some(true) {
        return Err(AppError::PivotTooLarge);
    }
    require(header && truncated == Some(false))
}

// NULL inside a path is an actual member, distinct from both omitted levels
// and the literal string "null". Keys move out of the row without copying.
type Member = Option<String>;

fn member(cell: Cell) -> Member {
    match cell {
        Cell::Null => None,
        Cell::Number(s) | Cell::Text(s) => Some(s),
        Cell::Bool(b) => Some(b.to_string()),
    }
}

struct Index {
    nodes: HashMap<(usize, Member), usize>,
    channels: HashMap<Member, usize>,
    // One bit per channel per path suffices: each row carries every measure.
    seen: [u32; MAX_NODES + 1],
    /// The scan stopped at a member past one of the two limits.
    full: bool,
}

impl Index {
    fn insert(&mut self, cells: Vec<Cell>, levels: &PivotLevels) -> Result<(), ()> {
        let depth = 1 + levels.children.len();
        if cells.len() != 2 + depth + 1 + levels.measures.len() {
            return Err(());
        }
        let mut cells = cells.into_iter();
        let (Some(Cell::Number(level)), Some(Cell::Number(all))) = (cells.next(), cells.next())
        else {
            return Err(());
        };
        let level = level.parse::<usize>().map_err(|_| ())?;
        if level > depth {
            return Err(());
        }
        // Node zero is the footer. Count implicit parents even when their
        // own subtotals are absent or arrive after their children.
        let mut node = 0;
        for cell in cells.by_ref().take(level) {
            node = intern(&mut self.nodes, (node, member(cell)), MAX_NODES)
                .map_err(|()| self.full = true)?;
        }
        if cells.by_ref().take(depth - level).any(|c| c != Cell::Null) {
            return Err(());
        }
        let channel = match (all.as_str(), cells.next()) {
            ("1", Some(Cell::Null)) => 0,
            ("0", Some(cell)) => intern(&mut self.channels, member(cell), MAX_CHANNELS)
                .map_err(|()| self.full = true)?,
            _ => return Err(()),
        };
        let mask = 1_u32 << channel;
        let seen = self.seen.get_mut(node).ok_or(())?;
        if *seen & mask != 0 {
            return Err(());
        }
        *seen |= mask;
        for (cell, measure) in cells.zip(&levels.measures) {
            if !valid_measure(cell, measure.func) {
                return Err(());
            }
        }
        Ok(())
    }
}

fn intern<K: Eq + Hash>(map: &mut HashMap<K, usize>, key: K, limit: usize) -> Result<usize, ()> {
    if let Some(id) = map.get(&key) {
        return Ok(*id);
    }
    let id = map.len() + 1;
    if id > limit {
        return Err(());
    }
    map.insert(key, id);
    Ok(id)
}

fn valid_measure(cell: Cell, func: MeasureFn) -> bool {
    use MeasureFn::{Avg, Count, Distinct, Sum};
    match (func, cell) {
        (Count | Distinct, Cell::Number(n) | Cell::Text(n)) => {
            n.len() <= 20 && n.bytes().all(|b| b.is_ascii_digit()) && n.parse::<u64>().is_ok()
        }
        (Sum | Avg, Cell::Null | Cell::Number(_)) => true,
        // Same work bound as the browser's decimal reader.
        (Sum | Avg, Cell::Text(n)) => n.len() <= 1024 && Decimal::parse(&n).is_some(),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use bi_engine::json::JsonWriter;
    use bi_engine::limits::{Cell, Limits};
    use serde_json::json;

    use super::{VisualConfig, check};
    use crate::error::AppError;

    const COLUMNS: [&str; 9] = [
        "__level", "__all", "region", "city", "shop", "channel", "sales", "orders", "buyers",
    ];

    fn visual() -> VisualConfig {
        serde_json::from_value(json!({
            "click": "off", "x": "region", "col_col": "channel", "y": ["sales"],
            "pivot_levels": {
                "children": ["city", "shop"],
                "measures": [
                    {"as": "sales", "fn": "sum"},
                    {"as": "orders", "fn": "count"},
                    {"as": "buyers", "fn": "distinct"}
                ]
            }
        }))
        .unwrap()
    }

    fn valid(rows: &str) -> bool {
        let columns = serde_json::to_string(&COLUMNS).unwrap();
        let json = format!(r#"{{"columns":{columns},"rows":[{rows}],"truncated":false}}"#);
        check(&visual(), &json.as_bytes().chunks(7).collect::<Vec<_>>()).is_ok()
    }

    #[test]
    fn two_rows_cannot_claim_the_same_intersection_even_with_different_values() {
        let row = r#"[2,0,"A","R",null,"web",null,1,0]"#;
        assert!(valid(row));
        assert!(!valid(
            r#"[0,1,null,null,null,null,null,1,0],[0,1,null,null,null,null,1,1,1]"#
        ));
        assert!(!valid(&format!(
            r#"{row},[2,0,"A","R",null,"web","35.00",2,2]"#
        )));
    }

    #[test]
    fn missing_members_and_channels_differ_from_totals_and_missing_rows() {
        assert!(valid(""));
        assert!(valid(
            r#"[0,1,null,null,null,null,"300.00",10,4],
               [0,0,null,null,null,null,"150",5,3],
               [0,0,null,null,null,"all","150",5,3],
               [1,0,null,null,null,null,null,1,0],
               [2,0,"A","R",null,"web",0,2,1],
               [2,0,"B","R",null,"web",-35,1,1],
               [3,1,"A","R",null,null,null,1,0]"#
        ));
    }

    #[test]
    fn every_metric_and_both_scope_markers_are_checked() {
        for row in [
            r#"[4,0,"A","R","S","web",1,1,1]"#,
            r#"[1,0,"A","R",null,"web",1,1,1]"#,
            r#"[1,1,"A",null,null,"web",1,1,1]"#,
            r#"[0,2,null,null,null,null,1,1,1]"#,
            r#"["0",0,null,null,null,null,1,1,1]"#,
            r#"[0,1,null,null,null,null,true,1,1]"#,
            r#"[0,1,null,null,null,null,"NaN",1,1]"#,
            r#"[0,1,null,null,null,null,0,-1,1]"#,
            r#"[0,1,null,null,null,null,0,1,0.1]"#,
            r#"[0,1,null,null,null,null,0,1,null]"#,
            r#"[0,1,null,null,null,null,0,1]"#,
            r#"[0,1,null,null,null,null,0,1,1,1]"#,
        ] {
            assert!(!valid(row), "{row}");
        }
    }

    #[test]
    fn the_header_is_required_and_flat_cards_bypass_this_check() {
        let mut columns = COLUMNS;
        columns.swap(6, 7);
        for body in [
            json!({"columns":columns,"rows":[],"truncated":false}),
            json!({"rows":[],"truncated":false}),
            json!({"columns":COLUMNS,"rows":[],"truncated":true}),
        ] {
            let chunks = [serde_json::to_vec(&body).unwrap()];
            assert!(check(&visual(), &chunks).is_err());
            assert!(check(&VisualConfig::default(), &chunks).is_ok());
        }
    }

    fn grid(cities: u64, channels: u64, limits: Limits) -> Result<(), AppError> {
        let mut out = JsonWriter::new(limits, COLUMNS).unwrap();
        for city in 0..cities {
            for channel in 0..channels {
                if !out.begin_row() {
                    break;
                }
                for cell in [
                    Cell::Int(2),
                    Cell::Int(0),
                    Cell::Text("A"),
                    Cell::UInt(city),
                    Cell::Null,
                    Cell::UInt(channel),
                    Cell::Decimal("-10.35"),
                    Cell::Int(2),
                    Cell::Int(1),
                ] {
                    out.cell(cell);
                }
                if !out.end_row() {
                    break;
                }
            }
        }
        check(&visual(), &out.finish().chunks)
    }

    #[test]
    fn implicit_ancestors_count_and_tighter_project_cuts_are_named_too_large() {
        let too_large = |result| matches!(result, Err(AppError::PivotTooLarge));
        let mut limits = Limits {
            max_rows: 20_000,
            max_bytes: 1_000_000,
        };
        assert!(grid(499, 24, limits).is_ok());
        assert!(too_large(grid(500, 1, limits)));
        assert!(too_large(grid(1, 25, limits)));
        limits.max_rows = 1;
        assert!(too_large(grid(1, 2, limits)));
        limits.max_bytes = 128;
        assert!(too_large(grid(1, 1, limits)));
    }

    #[test]
    fn a_broken_result_is_never_called_too_large() {
        let columns = serde_json::to_string(&COLUMNS).unwrap();
        for rows in [
            r#"[0,1,null,null,null,null,1,1,1],[0,1,null,null,null,null,1,1,1]"#,
            r#"[4,0,"A","R","S","web",1,1,1]"#,
        ] {
            // A cut does not hide it: the scan stops at the row itself.
            let json = format!(r#"{{"columns":{columns},"rows":[{rows}],"truncated":true}}"#);
            let refused = check(&visual(), &[json.as_bytes()]);
            assert!(matches!(refused, Err(AppError::InvalidInput)), "{rows}");
        }
    }
}
