//! What a PostgreSQL schema holds besides tables and functions. A table is a
//! type too, so naming one of another schema shows its columns, and an operator
//! of another schema is a call. The walk stops at none of them by itself.

use std::ops::ControlFlow;

use sqlparser::ast::{
    ArrayElemTypeDef, BinaryOperator, DataType, Function, FunctionArgumentClause,
    FunctionArguments, Ident, JsonTableColumn, ObjectName, ObjectNamePart, TableAlias, TableFactor,
    XmlTableColumnOption,
};

use super::Guard;
use crate::source::SourceKind;
use crate::{EngineError, postgres};

impl Guard<'_> {
    /// `name` as a type, an operator or a collation. Those of the system stay.
    pub(super) fn check_schema_of(&self, name: &ObjectName) -> ControlFlow<EngineError> {
        let schema = name.0.first().and_then(ObjectNamePart::as_ident);
        if schema.is_some_and(|schema| postgres::dialect::folded(schema) == "pg_catalog") {
            return ControlFlow::Continue(());
        }
        self.check_qualified(name)?;
        ControlFlow::Continue(())
    }

    pub(super) fn check_type(&self, data_type: &DataType) -> ControlFlow<EngineError> {
        match data_type {
            _ if self.kind != SourceKind::Postgres => ControlFlow::Continue(()),
            DataType::Array(array) => match array {
                ArrayElemTypeDef::None => ControlFlow::Continue(()),
                ArrayElemTypeDef::AngleBracket(inner)
                | ArrayElemTypeDef::SquareBracket(inner, _)
                | ArrayElemTypeDef::Parenthesis(inner)
                | ArrayElemTypeDef::ParenthesisNotNull(inner)
                | ArrayElemTypeDef::Qualified(inner, _) => self.check_type(inner),
            },
            DataType::Custom(name, _) => self.check_schema_of(name),
            _ => ControlFlow::Continue(()),
        }
    }

    /// The columns a call is told to make: `jsonb_to_record(j) AS r(id INT)`.
    pub(super) fn check_column_types(&self, factor: &TableFactor) -> ControlFlow<EngineError> {
        match factor {
            TableFactor::Table { alias, .. }
            | TableFactor::Function { alias, .. }
            | TableFactor::UNNEST { alias, .. }
            | TableFactor::OpenJsonTable { alias, .. } => alias
                .iter()
                .flat_map(|TableAlias { columns, .. }| columns)
                .filter_map(|column| column.data_type.as_ref())
                .try_for_each(|data_type| self.check_type(data_type)),
            TableFactor::JsonTable { columns, .. } => self.check_json_columns(columns),
            TableFactor::XmlTable { columns, .. } => {
                columns.iter().try_for_each(|column| match &column.option {
                    XmlTableColumnOption::NamedInfo { r#type, .. } => self.check_type(r#type),
                    XmlTableColumnOption::ForOrdinality => ControlFlow::Continue(()),
                })
            }
            _ => ControlFlow::Continue(()),
        }
    }

    fn check_json_columns(&self, columns: &[JsonTableColumn]) -> ControlFlow<EngineError> {
        columns.iter().try_for_each(|column| match column {
            JsonTableColumn::Named(named) => self.check_type(&named.r#type),
            JsonTableColumn::Nested(nested) => self.check_json_columns(&nested.columns),
            JsonTableColumn::ForOrdinality(_) => ControlFlow::Continue(()),
        })
    }

    /// `JSON_VALUE(j, '$' RETURNING INT)`.
    pub(super) fn check_returned_type(&self, function: &Function) -> ControlFlow<EngineError> {
        let FunctionArguments::List(list) = &function.args else {
            return ControlFlow::Continue(());
        };
        list.clauses.iter().try_for_each(|clause| match clause {
            FunctionArgumentClause::JsonReturningClause(returning) => {
                self.check_type(&returning.data_type)
            }
            _ => ControlFlow::Continue(()),
        })
    }

    /// `1 OPERATOR(schema.+) 2`.
    pub(super) fn check_operator(&self, operator: &BinaryOperator) -> ControlFlow<EngineError> {
        match operator {
            BinaryOperator::PGCustomBinaryOperator(parts) => {
                let parts: Vec<Ident> = parts.iter().map(Ident::new).collect();
                self.check_schema_of(&ObjectName::from(parts))
            }
            _ => ControlFlow::Continue(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::check_for;
    use super::*;

    fn check(sql: &str) -> Result<(), EngineError> {
        check_for(sql, "db_x", SourceKind::Postgres)
    }

    #[test]
    fn a_type_of_another_schema_is_another_schema() {
        for sql in [
            "SELECT row_to_json(jsonb_populate_record(NULL::other.secret, '{}'))",
            "SELECT CAST(NULL AS other.secret)",
            "SELECT NULL::other.secret[]",
            "SELECT * FROM unnest(CAST('{}' AS other.secret ARRAY)) AS s",
            "SELECT NULL::other.secret ARRAY[3], 1",
            "SELECT NULL::other.secret[] ARRAY",
            "SELECT CAST(NULL AS ARRAY<other.secret>)",
            "SELECT other.mood 'happy'",
            "SELECT * FROM jsonb_to_record('{}') AS r(id int, s other.secret)",
            "SELECT * FROM orders, LATERAL jsonb_to_record('{}') AS r(s other.secret)",
            "SELECT * FROM unnest(ARRAY[ROW(1)]) AS r(s other.secret)",
            "SELECT * FROM openjson('{}') AS r(s other.secret)",
            "SELECT * FROM XMLTABLE('/a' PASSING '<a/>' COLUMNS s other.secret PATH 's')",
            "SELECT * FROM JSON_TABLE('[]', '$' COLUMNS(s other.secret PATH '$')) AS r",
            "SELECT * FROM JSON_TABLE('[]', '$' COLUMNS(NESTED PATH '$' \
             COLUMNS(s other.secret PATH '$'))) AS r",
            "SELECT JSON_VALUE('{}', '$' RETURNING other.secret)",
        ] {
            assert_eq!(check(sql), Err(EngineError::SqlForeignDatabase), "{sql}");
        }
        for sql in [
            "SELECT NULL::db_x.orders, 'a'::pg_catalog.text, 1::db_x.mood[], x::varchar(10)",
            "SELECT NULL::db_x.orders ARRAY, NULL::int ARRAY[3]",
            "SELECT * FROM jsonb_to_record('{}') AS r(id int, o db_x.orders, t pg_catalog.text)",
            "SELECT * FROM XMLTABLE('/a' PASSING '<a/>' COLUMNS n FOR ORDINALITY, s text PATH 's')",
            "SELECT * FROM JSON_TABLE('[]', '$' COLUMNS(n FOR ORDINALITY, s text PATH '$')) AS r",
            "SELECT JSON_VALUE('{}', '$' RETURNING int)",
        ] {
            assert_eq!(check(sql), Ok(()), "{sql}");
        }
    }

    #[test]
    fn an_operator_or_a_collation_of_another_schema_is_another_schema() {
        for sql in [
            "SELECT 1 OPERATOR(other.+) 2",
            "SELECT 1 OPERATOR(db_x.other.+) 2",
            "SELECT id FROM orders WHERE NOT id OPERATOR(other.=) 1",
            "SELECT id FROM orders ORDER BY id USING OPERATOR(other.<)",
            "SELECT array_agg(id ORDER BY id USING OPERATOR(other.<)) FROM orders",
            "SELECT note COLLATE other.arabic FROM orders",
        ] {
            assert_eq!(check(sql), Err(EngineError::SqlForeignDatabase), "{sql}");
        }
        for sql in [
            "SELECT 1 OPERATOR(pg_catalog.+) 2, a OPERATOR(db_x.<=>) b, a OPERATOR(<=>) b FROM t",
            "SELECT id FROM orders ORDER BY id USING <, note USING OPERATOR(pg_catalog.<)",
            "SELECT note COLLATE \"ar-x-icu\", note COLLATE pg_catalog.\"C\" FROM orders",
        ] {
            assert_eq!(check(sql), Ok(()), "{sql}");
        }
    }
}
