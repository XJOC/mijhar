//! The builder validates references within its definition. Only the server can
//! tell whether the referenced column still has the required physical type.

use bi_engine::explorer::{Catalog, Table};
use bi_store::builder::{BuilderDef, ColumnRef, Condition, MeasureFn, Op};
use bi_store::decimal::Decimal;
use bi_store::json_fields::FilterKind::{Date, Number, Text};
use bi_store::json_fields::{DashboardFilter, FilterKind};

pub(super) fn bindings_fit(def: &BuilderDef, filters: &[DashboardFilter]) -> bool {
    let find = |name: &str| filters.iter().find(|f| f.name == name);
    let day = |name: &str| find(name).is_some_and(|f| f.kind == Date && !f.multiple);
    def.conditions.iter().all(|c| match c.op {
        Op::Filter => c
            .filter
            .as_deref()
            .and_then(find)
            .is_some_and(|f| f.kind != Date),
        Op::FilterMonth => c.filter.as_deref().is_some_and(day),
        Op::FilterRange => c.from.as_deref().is_none_or(day) && c.to.as_deref().is_none_or(day),
        _ => true,
    })
}

pub(super) fn fits(def: &BuilderDef, catalog: &Catalog) -> bool {
    let Some(table) = catalog.table(&def.table) else {
        return false;
    };
    !table.view
        && def
            .breakdowns
            .iter()
            .all(|b| kind(table, &b.column).is_some())
        && def.measures.iter().all(|m| match (&m.column, m.func) {
            (None, MeasureFn::Count) => true,
            (Some(col), MeasureFn::Distinct) => kind(table, col).is_some(),
            (Some(col), MeasureFn::Sum | MeasureFn::Avg) => kind(table, col) == Some(Number),
            _ => false,
        })
        && def
            .conditions
            .iter()
            .all(|c| kind(table, &c.column).is_some_and(|kind| compatible(c, kind)))
}

// Keep the builder's three usable column kinds. In particular, a MySQL
// implicit conversion of non-numeric text can silently produce zero.
fn kind(table: &Table, column: &ColumnRef) -> Option<FilterKind> {
    let ColumnRef::Table(field) = column else {
        return None;
    };
    if field.table != table.name {
        return None;
    }
    let column = table.columns.iter().find(|c| c.name == field.name)?;
    match column.data_type.to_ascii_lowercase().as_str() {
        "tinyint" | "smallint" | "mediumint" | "int" | "integer" | "bigint" | "decimal"
        | "numeric" | "float" | "double" | "real" | "year" => Some(Number),
        "date" | "datetime" | "timestamp" => Some(Date),
        "char" | "varchar" | "tinytext" | "text" | "mediumtext" | "longtext" | "enum" | "set" => {
            Some(Text)
        }
        _ => None,
    }
}

fn compatible(condition: &Condition, kind: FilterKind) -> bool {
    match condition.op {
        Op::Null | Op::NotNull => true,
        Op::Is | Op::IsNot | Op::Contains | Op::StartsWith | Op::Empty | Op::NotEmpty => {
            kind == Text
        }
        Op::Eq | Op::Ne | Op::Gt | Op::Gte | Op::Lt | Op::Lte => kind == Number,
        Op::On | Op::Before | Op::After | Op::Last | Op::FilterRange | Op::FilterMonth => {
            kind == Date
        }
        Op::Filter => matches!(kind, Text | Number),
        // validate has already proved both ends are numbers or both are days.
        Op::Between => {
            let first = condition.values.as_ref().and_then(|v| v.first());
            let numeric = first.is_some_and(|v| Decimal::parse(v).is_some());
            kind == if numeric { Number } else { Date }
        }
    }
}
