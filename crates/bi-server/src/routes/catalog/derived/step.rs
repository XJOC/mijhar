//! Only the outer stage belongs to a derived question. Every input to that
//! stage is resolved against the current, approved projection of the source.

use bi_store::builder::{BuilderDef, ColumnRef, Condition, Measure, MeasureFn, Op, TableColumn};
use bi_store::repos::catalog::{Meaning, Model, ModelField, ModelStep, Operation};

use super::super::source::Source;
use crate::error::AppError;
use crate::routes::build;
use crate::routes::input::{not_blank, require};

const ALIAS: &str = "model_rows";

pub(super) fn sql(source: &Source, model: &Model, step: &ModelStep) -> Result<String, AppError> {
    let fields = source.available(model)?;
    let (func, column) = match (step.operation, step.field.as_deref()) {
        (Operation::Count, None) => (MeasureFn::Count, None),
        (Operation::Sum, Some(key)) => {
            let field = resolve(&fields, key)?;
            let additive = match field.meaning {
                Meaning::Quantity => field.unit.as_deref().is_some_and(not_blank),
                Meaning::Money => matches!(field.unit.as_deref(), Some("riyal" | "halala")),
                _ => false,
            };
            require(additive && equality(field)? == Op::Eq)?;
            (MeasureFn::Sum, Some(reference(field)))
        }
        _ => return Err(AppError::InvalidInput),
    };
    let stage = BuilderDef {
        version: 1,
        table: ALIAS.into(),
        source: Some(Box::new(source.def.clone())),
        any_of: None,
        bin_width: None,
        running: false,
        joins: vec![],
        computed: vec![],
        conditions: conditions(step, &fields)?,
        measures: vec![Measure {
            func,
            column,
            alias: "value".into(),
        }],
        breakdowns: vec![],
        columns: vec![],
        sort: vec![],
        limit: None,
    };
    build::written(&stage, &source.project)
}

fn resolve<'a>(fields: &'a [ModelField], key: &str) -> Result<&'a ModelField, AppError> {
    let mut matches = fields.iter().filter(|field| field.key == key);
    let field = matches.next().ok_or(AppError::Conflict)?;
    if matches.next().is_some() || !not_blank(key) {
        return Err(AppError::Conflict);
    }
    Ok(field)
}

fn reference(field: &ModelField) -> ColumnRef {
    ColumnRef::Table(TableColumn {
        table: ALIAS.into(),
        name: field.column.clone(),
    })
}

// The builder validates literals according to the operation. Never choose
// the operation from the submitted value or from a display label.
fn equality(field: &ModelField) -> Result<Op, AppError> {
    match field.data_type.as_str() {
        "tinyint" | "smallint" | "mediumint" | "int" | "integer" | "bigint" | "decimal"
        | "numeric" | "float" | "double" | "real" | "year" => Ok(Op::Eq),
        "date" | "datetime" | "timestamp" => Ok(Op::On),
        "char" | "varchar" | "tinytext" | "text" | "mediumtext" | "longtext" | "enum" | "set" => {
            Ok(Op::Is)
        }
        _ => Err(AppError::Conflict),
    }
}

fn conditions(step: &ModelStep, fields: &[ModelField]) -> Result<Vec<Condition>, AppError> {
    let (key, value) = match (step.filter_field.as_deref(), step.filter_value.as_deref()) {
        (None, None) => return Ok(vec![]),
        (Some(key), Some(value)) => (key, value),
        _ => return Err(AppError::InvalidInput),
    };
    let field = resolve(fields, key)?;
    require(not_blank(value) && !value.contains(char::is_control))?;
    Ok(vec![Condition {
        column: reference(field),
        op: equality(field)?,
        values: Some(vec![value.to_owned()]),
        unit: None,
        count: None,
        current: None,
        filter: None,
        from: None,
        to: None,
    }])
}
