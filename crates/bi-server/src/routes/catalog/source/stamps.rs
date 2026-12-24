//! Trace dependencies through the validated builder, never through SQL text.
//! A stage consumes its predecessor's rows, but only the outputs it names.

use bi_engine::explorer::{Catalog, Table};
use bi_store::builder::{BuilderDef, ColumnRef, MeasureFn, SortKey};
use bi_store::models::Project;
use serde::Serialize;
use sha2::{Digest, Sha256};

use super::Output;
use crate::auth::hex;
use crate::error::AppError;
use crate::query::cache;
use crate::routes::questions::model_source::Field;

pub(super) fn resolve(
    question_id: i64,
    project: &Project,
    def: &BuilderDef,
    catalog: &Catalog,
    fields: Vec<Field>,
) -> Result<(String, Vec<Output>), AppError> {
    let stage = Stage { def, catalog };
    let rows = cache::definition(project, ("model-rows-v1", question_id, stage.rows()?))?;
    let mut columns = Vec::with_capacity(fields.len());
    for Field { name, data_type } in fields {
        let origin = stage.output(&name)?;
        let stamp = digest(("model-output-v1", &name, &data_type, origin))?;
        columns.push(Output {
            name,
            data_type,
            stamp,
        });
    }
    Ok((hex::encode(&rows), columns))
}

fn digest(value: impl Serialize) -> Result<String, AppError> {
    let bytes = serde_json::to_vec(&value).map_err(|_| AppError::Internal("model stamp"))?;
    Ok(hex::encode(&Sha256::digest(bytes)))
}

struct Stage<'a> {
    def: &'a BuilderDef,
    catalog: &'a Catalog,
}

impl Stage<'_> {
    fn previous(&self) -> Option<Stage<'_>> {
        self.def.source.as_deref().map(|def| Stage {
            def,
            catalog: self.catalog,
        })
    }

    fn table(&self, name: &str) -> Result<&Table, AppError> {
        self.catalog.table(name).ok_or(AppError::Conflict)
    }

    fn table_rows(&self, name: &str) -> Result<String, AppError> {
        let table = self.table(name)?;
        // The key describes the grain. Estimates and unrelated projections
        // change independently of that grain.
        let keys: Vec<_> = table
            .columns
            .iter()
            .filter(|column| column.primary_key)
            .map(|column| (&column.name, &column.data_type))
            .collect();
        digest(("table", name, table.view, keys))
    }

    fn input(&self, table: &str, name: &str) -> Result<String, AppError> {
        if table == self.def.table
            && let Some(previous) = self.previous()
        {
            // The same physical table may be joined again on this stage.
            // Its current row and a row behind the alias are different inputs.
            return digest(("previous", table, name, previous.output(name)?));
        }
        let field = self
            .table(table)?
            .columns
            .iter()
            .find(|column| column.name == name)
            .ok_or(AppError::Conflict)?;
        digest((
            "column",
            table,
            name,
            &field.data_type,
            field.nullable,
            field.primary_key,
        ))
    }

    fn column(&self, column: &ColumnRef) -> Result<String, AppError> {
        let ColumnRef::Table(column) = column else {
            return Err(AppError::Conflict);
        };
        self.input(&column.table, &column.name)
    }

    fn output(&self, name: &str) -> Result<String, AppError> {
        let def = self.def;
        if let Some(group) = def.breakdowns.iter().find(|group| group.alias == name) {
            return digest((
                "group",
                group.bucket,
                def.bin_width,
                self.column(&group.column)?,
            ));
        }
        if let Some(measure) = def.measures.iter().find(|measure| measure.alias == name) {
            let input = measure
                .column
                .as_ref()
                .map(|c| self.column(c))
                .transpose()?;
            let running = def.running && matches!(measure.func, MeasureFn::Sum | MeasureFn::Count);
            return digest(("measure", measure.func, input, running.then_some(&def.sort)));
        }
        if !def.breakdowns.is_empty() || !def.measures.is_empty() {
            return Err(AppError::Conflict);
        }
        if def.columns.is_empty() {
            return self.input(&def.table, name);
        }
        let column = def
            .columns
            .iter()
            .find(|c| matches!(c, ColumnRef::Table(field) if field.name == name))
            .ok_or(AppError::Conflict)?;
        self.column(column)
    }

    fn rows(&self) -> Result<String, AppError> {
        let def = self.def;
        let base = match self.previous() {
            Some(previous) => previous.rows()?,
            None => self.table_rows(&def.table)?,
        };
        // At most ten joins with ten pairs each, thirty conditions, five
        // breakdowns and ten sort keys, all bounded by builder::validate.
        let mut inputs = Vec::new();
        for join in &def.joins {
            inputs.push(self.table_rows(&join.table)?);
            inputs.push(self.input(&join.from, &join.column)?);
            inputs.push(self.input(&join.table, &join.ref_column)?);
            for key in &join.and {
                inputs.push(self.input(&join.from, &key.column)?);
                inputs.push(self.input(&join.table, &key.ref_column)?);
            }
        }
        for condition in &def.conditions {
            inputs.push(self.column(&condition.column)?);
        }
        for group in &def.breakdowns {
            inputs.push(self.output(&group.alias)?);
        }
        if def.limit.is_some() {
            for sort in &def.sort {
                inputs.push(match &sort.by {
                    SortKey::Column(column) => self.column(column)?,
                    SortKey::Result(result) => self.output(&result.result)?,
                });
            }
        }
        // Without a guaranteed total order even a changed projection may
        // select different tied rows under LIMIT. Retain that stage in full.
        digest((
            "rows",
            def.version,
            &def.table,
            base,
            &def.joins,
            &def.conditions,
            def.any_of,
            def.breakdowns.is_empty() && !def.measures.is_empty(),
            def.limit.map(|_| def),
            inputs,
        ))
    }
}
