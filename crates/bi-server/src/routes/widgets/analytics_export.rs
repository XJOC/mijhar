//! Convert the same intersections that passed validation in this request.

use bi_engine::EngineError;
use bi_engine::csv::CsvWriter;
use bi_engine::executor::{Format, Query};
use bi_engine::limits::{Cell, Limits, Output};
use bi_engine::xlsx::Sheet;
use bi_store::json_fields::VisualConfig;
use bi_store::models::QuerySource;

use super::{Mode, Target};
use crate::error::AppError;
use crate::query::filters::FilterValues;
use crate::query::scan::{self, Cell as Value, Handlers};
use crate::query::{self, pivot};
use crate::routes::input::require;
use crate::state::AppState;

impl Target {
    pub(super) async fn export_pivot(
        &self,
        state: &AppState,
        user_id: i64,
        values: &FilterValues,
        sheet: Option<&mut Sheet>,
    ) -> Result<Output, AppError> {
        require(!self.public && self.mode == Mode::Pivot)?;
        let vars = self.variables(values)?;
        let query = Query {
            sql: &self.widget.sql_query,
            vars: &vars,
            format: Format::Json,
        };
        let run = self.run_context(Some(user_id), QuerySource::Export);
        let json = query::run_logged(state, &self.source, &query, run).await?;
        write(&self.widget.visual_config, self.source.limits, json, sheet)
    }
}

pub(in crate::routes) fn write(
    visual: &VisualConfig,
    mut limits: Limits,
    mut json: Output,
    sheet: Option<&mut Sheet>,
) -> Result<Output, AppError> {
    let levels = visual.pivot_levels.as_ref().ok_or(AppError::InvalidInput)?;
    require(!json.truncated && json.rows <= limits.max_rows)?;
    pivot::check(visual, &json.chunks)?;
    // The slot must cover both buffers. Return unused space in the final
    // chunk first, even for projects smaller than the engine chunk size.
    if let Some(last) = json.chunks.last_mut() {
        last.shrink_to_fit();
    }
    for chunk in &json.chunks {
        limits.max_bytes = limits.max_bytes.saturating_sub(chunk.capacity());
    }
    let header = ["__level", "__all"]
        .into_iter()
        .chain(visual.x.as_deref())
        .chain(levels.children.iter().map(String::as_str))
        .chain(visual.col_col.as_deref())
        .chain(levels.measures.iter().map(|measure| measure.alias.as_str()));
    let measures = levels.measures.len();
    let output = if let Some(sheet) = sheet {
        sheet.write_validated(limits, header, |writer| {
            rows(&json, measures, |row, first| writer.row(cells(row, first)))
        })?
    } else {
        let mut writer = CsvWriter::new(limits, header)?;
        rows(&json, measures, |row, first| {
            if !writer.begin_row() {
                return false;
            }
            for cell in cells(row, first) {
                writer.cell(cell);
            }
            writer.end_row()
        })?;
        writer.finish()
    };
    require(output.rows == json.rows && !output.truncated)?;
    Ok(output)
}

fn rows(
    json: &Output,
    measures: usize,
    mut write: impl FnMut(&[Value], usize) -> bool,
) -> Result<(), EngineError> {
    let cut = scan::scan(
        &json.chunks,
        Handlers {
            on_columns: |_| Ok(()),
            on_row: |row: Vec<Value>| {
                let first = row.len().checked_sub(measures).ok_or(())?;
                write(&row, first).then_some(()).ok_or(())
            },
        },
    );
    if cut != Some(false) {
        return Err(EngineError::OutputTooSmall);
    }
    Ok(())
}

// Only checked measures may treat a string as a signed decimal. Dimension
// labels must retain the engine's CSV formula protection.
fn cells(row: &[Value], first_measure: usize) -> impl Iterator<Item = Cell<'_>> {
    row.iter().enumerate().map(move |(index, cell)| match cell {
        Value::Null => Cell::Null,
        Value::Bool(value) => Cell::Bool(*value),
        Value::Number(value) => Cell::Decimal(value),
        Value::Text(value) if index >= first_measure => Cell::Decimal(value),
        Value::Text(value) => Cell::Text(value),
    })
}
