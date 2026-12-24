//! Evidence shared by authoring and signed-in runs. The stored SQL can only
//! witness the saved builder. The period query is built from the latter.

#[cfg(test)]
#[cfg(feature = "live-db")]
mod live;

use bi_engine::EngineError;
use bi_engine::explorer::{self, Catalog, Table};
use bi_engine::source::{ProjectSource, SourceKind, Sources};
use bi_store::builder::{BuilderDef, ColumnRef, Op, TableColumn};
use bi_store::decimal::Decimal;
use bi_store::json_fields::{DashboardFilter, FilterKind, PeriodConfig, pairing_is_valid};
use bi_store::repos::widgets::WidgetInput;
use bi_store::widget_rules::content_fits;

use crate::error::AppError;
use crate::query::filters;
use crate::routes::input::require;
use crate::state::AppState;

pub(super) struct Daily<'a> {
    pub(super) def: &'a BuilderDef,
    pub(super) day: &'a TableColumn,
    pub(super) amount: &'a TableColumn,
    pub(super) columns: [&'a str; 2],
    pub(super) period: &'a PeriodConfig,
}

impl<'a> Daily<'a> {
    pub(super) fn check(
        input: &'a WidgetInput,
        filters: &[DashboardFilter],
    ) -> Result<Self, AppError> {
        let period = input
            .visual_config
            .period
            .as_ref()
            .ok_or(AppError::InvalidInput)?;
        // Reuse the save rule even on reads. It checks the axes, direct daily
        // SUM, exact generated SQL and any optional binding of the date pair.
        require(
            content_fits(input)
                && filters::names_are_valid(filters)
                && pairing_is_valid(filters)
                && filters
                    .iter()
                    .any(|f| f.name == period.from && f.range_to.as_ref() == Some(&period.to)),
        )?;
        let def = input.builder.as_ref().ok_or(AppError::InvalidInput)?;
        let ([group], [measure]) = (def.breakdowns.as_slice(), def.measures.as_slice()) else {
            return Err(AppError::InvalidInput);
        };
        let (ColumnRef::Table(day), Some(ColumnRef::Table(amount))) =
            (&group.column, &measure.column)
        else {
            return Err(AppError::InvalidInput);
        };
        let daily = Self {
            def,
            day,
            amount,
            columns: [&group.alias, &measure.alias],
            period,
        };
        daily.conditions(filters)?;
        Ok(daily)
    }

    fn conditions(&self, filters: &[DashboardFilter]) -> Result<(), AppError> {
        for condition in &self.def.conditions {
            let ColumnRef::Table(column) = &condition.column else {
                return Err(AppError::InvalidInput);
            };
            if condition.op == Op::FilterRange {
                continue;
            }
            require(column != self.day)?;
            match condition.op {
                Op::Filter => {
                    let name = condition.filter.as_deref().ok_or(AppError::InvalidInput)?;
                    require(
                        name.trim() == name
                            && !name.ends_with('}')
                            && filters
                                .iter()
                                .any(|f| f.name == name && f.kind != FilterKind::Date),
                    )?;
                }
                Op::Between => {
                    let mut values = condition.values.iter().flatten();
                    require(values.all(|v| Decimal::parse(v).is_some()))?;
                }
                Op::On | Op::Before | Op::After | Op::Last | Op::FilterMonth => {
                    return Err(AppError::InvalidInput);
                }
                _ => {}
            }
        }
        Ok(())
    }

    pub(super) async fn verify(
        &self,
        state: &AppState,
        source: &ProjectSource,
        recheck: impl Future<Output = Result<(), AppError>>,
    ) -> Result<Sources, AppError> {
        require(source.kind == SourceKind::MySql)?;
        // A cached catalog could still describe a DATE after a migration.
        // Keep this pool for the corresponding read only.
        let sources = Sources::new();
        let catalog = explorer::schema_unless_down_checked(
            &sources,
            &state.limiter,
            source,
            source.query_timeout,
            recheck,
        )
        .await?
        .ok_or(EngineError::SourceUnavailable)?;
        self.schema(&catalog)?;
        Ok(sources)
    }

    pub(super) fn schema(&self, catalog: &Catalog) -> Result<(), AppError> {
        let table = catalog
            .table(&self.def.table)
            .filter(|t| !t.view)
            .ok_or(AppError::InvalidInput)?;
        require(column_kind(table, self.day)? == FilterKind::Date)?;
        require(column_kind(table, self.amount)? == FilterKind::Number)?;
        for condition in &self.def.conditions {
            let ColumnRef::Table(column) = &condition.column else {
                return Err(AppError::InvalidInput);
            };
            require(compatible(condition.op, column_kind(table, column)?))?;
        }
        Ok(())
    }
}

fn column_kind(table: &Table, field: &TableColumn) -> Result<FilterKind, AppError> {
    let column = table
        .columns
        .iter()
        .find(|c| table.name == field.table && c.name == field.name)
        .ok_or(AppError::InvalidInput)?;
    match column.data_type.to_ascii_lowercase().as_str() {
        "date" => Ok(FilterKind::Date),
        "tinyint" | "smallint" | "mediumint" | "int" | "integer" | "bigint" | "decimal"
        | "numeric" | "float" | "double" | "real" => Ok(FilterKind::Number),
        "char" | "varchar" | "tinytext" | "text" | "mediumtext" | "longtext" | "enum" | "set" => {
            Ok(FilterKind::Text)
        }
        _ => Err(AppError::InvalidInput),
    }
}

fn compatible(op: Op, kind: FilterKind) -> bool {
    match op {
        Op::FilterRange => kind == FilterKind::Date,
        Op::Null | Op::NotNull | Op::Filter => kind != FilterKind::Date,
        Op::Is | Op::IsNot | Op::StartsWith | Op::Contains | Op::Empty | Op::NotEmpty => {
            kind == FilterKind::Text
        }
        Op::Eq | Op::Ne | Op::Gt | Op::Gte | Op::Lt | Op::Lte | Op::Between => {
            kind == FilterKind::Number
        }
        Op::On | Op::Before | Op::After | Op::Last | Op::FilterMonth => false,
    }
}
