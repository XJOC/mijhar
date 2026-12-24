//! Resolve dashboard references once and keep their names out of the SQL template.

use bi_engine::template::{VarKind, Variable};
use bi_store::builder::{ColumnRef, Condition, Op, TableColumn};
use bi_store::json_fields::{DashboardFilter, pairing_is_valid};
use bi_store::repos::catalog::{Meaning, MetricBindings, ModelField};

use crate::error::AppError;
use crate::query::filters::{self, FilterValues};
use crate::routes::input::{not_blank, require};

const FROM: &str = "metric_from";
const TO: &str = "metric_to";
const BRANCH: &str = "metric_branch";

pub(super) struct Scope {
    period: Option<Period>,
    branch: Option<Branch>,
}

struct Period {
    column: String,
    from: String,
    to: String,
}

struct Branch {
    column: String,
    kind: VarKind,
    value: String,
}

pub(super) fn resolve(
    fields: &[ModelField],
    bindings: &MetricBindings,
    filters: &[DashboardFilter],
) -> Result<Scope, AppError> {
    require(filters::names_are_valid(filters) && pairing_is_valid(filters))?;
    let period = match (&bindings.date_field, &bindings.from, &bindings.to) {
        (None, None, None) => None,
        (Some(key), Some(from), Some(to)) => {
            let date = field(fields, key, Meaning::Date)?;
            require(matches!(
                date.data_type.as_str(),
                "date" | "datetime" | "timestamp"
            ))?;
            require(
                filters
                    .iter()
                    .any(|f| f.name == *from && f.range_to.as_ref() == Some(to)),
            )?;
            require(
                !filters
                    .iter()
                    .any(|f| (f.name == *from || f.name == *to) && f.depends_on.is_some()),
            )?;
            Some(Period {
                column: date.column.clone(),
                from: from.clone(),
                to: to.clone(),
            })
        }
        _ => return Err(AppError::InvalidInput),
    };
    let branch = match (&bindings.branch_field, &bindings.branch_value) {
        (None, None) => None,
        (Some(key), Some(value)) => {
            let dimension = field(fields, key, Meaning::Dimension)?;
            Some(Branch::new(dimension, value)?)
        }
        _ => return Err(AppError::InvalidInput),
    };
    Ok(Scope { period, branch })
}

fn field<'a>(
    fields: &'a [ModelField],
    key: &str,
    meaning: Meaning,
) -> Result<&'a ModelField, AppError> {
    require(not_blank(key))?;
    let mut matches = fields.iter().filter(|f| f.key == key);
    let field = matches.next().ok_or(AppError::Conflict)?;
    if matches.next().is_some() || field.meaning != meaning || field.unit.is_some() {
        return Err(AppError::Conflict);
    }
    Ok(field)
}

impl Branch {
    fn new(field: &ModelField, value: &str) -> Result<Self, AppError> {
        require(not_blank(value) && !value.contains(char::is_control))?;
        require(value.chars().count() <= 500)?;
        let kind = match field.data_type.as_str() {
            "char" | "varchar" | "tinytext" | "text" | "mediumtext" | "longtext" | "enum"
            | "set" => VarKind::Text,
            "tinyint" | "smallint" | "mediumint" | "int" | "integer" | "bigint" | "year" => {
                // The template falls back to floating point for numbers outside i64.
                require(value.parse::<i64>().is_ok())?;
                VarKind::Number
            }
            _ => return Err(AppError::Conflict),
        };
        Ok(Self {
            column: field.column.clone(),
            kind,
            value: value.to_owned(),
        })
    }
}

impl Scope {
    pub(super) fn conditions(&self) -> Vec<Condition> {
        let mut conditions = Vec::with_capacity(2);
        if let Some(period) = &self.period {
            let mut range = condition(&period.column, Op::FilterRange);
            range.from = Some(FROM.into());
            range.to = Some(TO.into());
            conditions.push(range);
        }
        if let Some(branch) = &self.branch {
            let mut filter = condition(&branch.column, Op::Filter);
            filter.filter = Some(BRANCH.into());
            conditions.push(filter);
        }
        conditions
    }

    pub(super) fn variables<'a>(
        &'a self,
        filters: &'a [DashboardFilter],
        values: &'a FilterValues,
    ) -> Result<Vec<Variable<'a>>, AppError> {
        let mut vars = filters::variables(filters, values)?;
        // A dashboard filter, even one named "metric_branch", cannot replace the fixed bind.
        vars.retain_mut(|var| {
            let Some(period) = &self.period else {
                return false;
            };
            var.name = if var.name == period.from {
                FROM
            } else if var.name == period.to {
                TO
            } else {
                return false;
            };
            true
        });
        if let Some(branch) = &self.branch {
            vars.push(Variable {
                name: BRANCH,
                kind: branch.kind,
                multiple: false,
                values: std::slice::from_ref(&branch.value),
            });
        }
        Ok(vars)
    }
}

fn condition(column: &str, op: Op) -> Condition {
    Condition {
        column: ColumnRef::Table(TableColumn {
            table: super::TABLE.into(),
            name: column.into(),
        }),
        op,
        values: None,
        unit: None,
        count: None,
        current: None,
        filter: None,
        from: None,
        to: None,
    }
}
