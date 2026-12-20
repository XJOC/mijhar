//! Resolve a saved builder against a trusted catalog, without executing it.

use std::collections::HashSet;

use bi_engine::explorer::Catalog;
use bi_store::builder::{BuilderDef, ColumnRef, Condition, MeasureFn, Op, SortKey, validate};
use bi_store::models::{Project, Question};
use serde::Serialize;

use crate::rbac;
use crate::routes::build;

// Explicit projections are bounded by builder::validate. A wildcard is not.
const MAX_FIELDS: usize = 200;

#[derive(Debug, Serialize)]
pub(crate) struct Field {
    pub(crate) name: String,
    #[serde(rename = "type")]
    pub(crate) data_type: String,
}

impl Field {
    fn new(name: &str, data_type: &str) -> Self {
        Self {
            name: name.to_owned(),
            data_type: data_type.to_ascii_lowercase(),
        }
    }
}

/// Checks the stored source only. Its caller must authorize the operation.
pub(crate) fn definition(question: Question, project: &Project) -> Option<BuilderDef> {
    if question.project_id != project.id
        || !project.is_active
        || !rbac::structured_card(question.builder.as_ref(), question.rows_sql.is_some())
        || question.visual_config.pivot_levels.is_some()
        || question.visual_config.period.is_some()
        || question
            .filters
            .iter()
            .any(|f| f.values_query.is_some() || f.depends_on.is_some())
    {
        return None;
    }
    let def = question.builder?;
    source_depth(&def)?;
    // An admin can save handwritten SQL beside a definition. They must agree.
    if build::written(&def, project).ok()? != question.sql_query {
        return None;
    }
    Some(def)
}

fn source_depth(def: &BuilderDef) -> Option<usize> {
    let mut depth = 0;
    for stage in std::iter::successors(Some(def), |stage| stage.source.as_deref()) {
        depth += 1;
        let bound = stage
            .conditions
            .iter()
            .any(|c| matches!(c.op, Op::Filter | Op::FilterRange | Op::FilterMonth));
        if bound || depth >= 5 {
            return None;
        }
    }
    Some(depth)
}

/// The new outer stage must fit both the depth and the serialized size limits.
pub(crate) fn columns(def: &BuilderDef, catalog: &Catalog) -> Option<Vec<Field>> {
    let mut index = source_depth(def)?;
    rbac::structured(def).then_some(())?;
    validate(def).ok()?;
    while catalog.table(&format!("step_{index}")).is_some() {
        index += 1;
    }
    let next = BuilderDef {
        version: 1,
        table: format!("step_{index}"),
        source: Some(Box::new(def.clone())),
        any_of: None,
        bin_width: None,
        running: false,
        joins: vec![],
        computed: vec![],
        conditions: vec![],
        measures: vec![],
        breakdowns: vec![],
        columns: vec![],
        sort: vec![],
        limit: None,
    };
    validate(&next).ok()?;
    stage(def, catalog)
}

// A nested stage shadows the base table, never a joined table. A missing
// result cannot fall back to the same name in the physical catalog.
struct Scope<'a> {
    catalog: &'a Catalog,
    base: &'a str,
    previous: Option<Vec<Field>>,
}

impl Scope<'_> {
    fn lookup(&self, table: &str, name: &str) -> Option<&str> {
        if table == self.base
            && let Some(fields) = &self.previous
        {
            let field = fields.iter().find(|field| field.name == name)?;
            return Some(&field.data_type);
        }
        let columns = &self.catalog.table(table)?.columns;
        let column = columns.iter().find(|column| column.name == name)?;
        Some(&column.data_type)
    }

    fn data_type(&self, column: &ColumnRef) -> Option<&str> {
        let ColumnRef::Table(c) = column else {
            return None;
        };
        self.lookup(&c.table, &c.name)
    }

    fn check_inputs(&self, def: &BuilderDef) -> Option<()> {
        for join in &def.joins {
            let first = (&join.column, &join.ref_column);
            let rest = join.and.iter().map(|key| (&key.column, &key.ref_column));
            for (left, right) in std::iter::once(first).chain(rest) {
                let from = kind(self.lookup(&join.from, left)?)?;
                let to = kind(self.lookup(&join.table, right)?)?;
                (from == to).then_some(())?;
            }
        }
        for condition in &def.conditions {
            let kind = kind(self.data_type(&condition.column)?)?;
            compatible(condition, kind).then_some(())?;
        }
        for sort in &def.sort {
            if let SortKey::Column(column) = &sort.by {
                self.data_type(column)?;
            }
        }
        Some(())
    }

    fn rows(self, def: &BuilderDef) -> Option<Vec<Field>> {
        if def.columns.is_empty() {
            if let Some(previous) = self.previous {
                return Some(previous);
            }
            let columns = &self.catalog.table(self.base)?.columns;
            if columns.len() > MAX_FIELDS {
                return None;
            }
            let fields = columns.iter().map(|c| Field::new(&c.name, &c.data_type));
            return Some(fields.collect());
        }
        def.columns
            .iter()
            .map(|column| {
                let ColumnRef::Table(c) = column else {
                    return None;
                };
                Some(Field::new(&c.name, self.lookup(&c.table, &c.name)?))
            })
            .collect()
    }

    fn summary(&self, def: &BuilderDef) -> Option<Vec<Field>> {
        let mut fields = Vec::with_capacity(def.breakdowns.len() + def.measures.len());
        for group in &def.breakdowns {
            let input = self.data_type(&group.column)?;
            let data_type = match (group.bucket, def.bin_width) {
                (Some(_), _) if kind(input)? == Kind::Date => "date",
                (_, Some(_)) if kind(input)? == Kind::Number => numeric_result(input),
                (None, None) => input,
                _ => return None,
            };
            fields.push(Field::new(&group.alias, data_type));
        }
        for measure in &def.measures {
            let data_type = if let Some(column) = &measure.column {
                let input = self.data_type(column)?;
                match (measure.func, kind(input)?) {
                    (MeasureFn::Min | MeasureFn::Max, Kind::Number | Kind::Date) => input,
                    (MeasureFn::Distinct, _) => "decimal",
                    (MeasureFn::Stddev, Kind::Number) => "double",
                    (MeasureFn::Sum | MeasureFn::Avg, Kind::Number) => numeric_result(input),
                    _ => return None,
                }
            } else {
                "decimal"
            };
            fields.push(Field::new(&measure.alias, data_type));
        }
        Some(fields)
    }
}

fn stage(def: &BuilderDef, catalog: &Catalog) -> Option<Vec<Field>> {
    let previous = match def.source.as_deref() {
        Some(source) => Some(stage(source, catalog)?),
        None => {
            if catalog.table(&def.table)?.columns.is_empty() {
                return None;
            }
            None
        }
    };
    let scope = Scope {
        catalog,
        base: &def.table,
        previous,
    };
    scope.check_inputs(def)?;
    let fields = if def.breakdowns.is_empty() && def.measures.is_empty() {
        scope.rows(def)?
    } else {
        scope.summary(def)?
    };
    let mut names = HashSet::new();
    for field in &fields {
        kind(&field.data_type)?;
        if field.name.trim().is_empty() || !names.insert(field.name.to_lowercase()) {
            return None;
        }
    }
    (!fields.is_empty()).then_some(fields)
}

#[derive(PartialEq, Eq)]
enum Kind {
    Number,
    Date,
    Text,
}

// Approval for a monetary field requires exact arithmetic.
fn numeric_result(input: &str) -> &'static str {
    match input.to_ascii_lowercase().as_str() {
        "float" | "double" | "real" => "double",
        _ => "decimal",
    }
}

// Match the types the visual builder can use in an additional stage.
fn kind(data_type: &str) -> Option<Kind> {
    match data_type.to_ascii_lowercase().as_str() {
        "tinyint" | "smallint" | "mediumint" | "int" | "integer" | "bigint" | "decimal"
        | "numeric" | "float" | "double" | "real" | "year" => Some(Kind::Number),
        "date" | "datetime" | "timestamp" => Some(Kind::Date),
        "char" | "varchar" | "tinytext" | "text" | "mediumtext" | "longtext" | "enum" | "set" => {
            Some(Kind::Text)
        }
        _ => None,
    }
}

fn compatible(condition: &Condition, kind: Kind) -> bool {
    match condition.op {
        Op::Filter | Op::FilterRange | Op::FilterMonth => false,
        Op::Null | Op::NotNull => true,
        Op::Is | Op::IsNot | Op::StartsWith | Op::Contains | Op::Empty | Op::NotEmpty => {
            kind == Kind::Text
        }
        Op::Eq | Op::Ne | Op::Gt | Op::Gte | Op::Lt | Op::Lte => kind == Kind::Number,
        Op::Before | Op::After | Op::On | Op::Last => kind == Kind::Date,
        Op::Between => {
            // validate has already proved both values are numbers or both are dates.
            let first = condition.values.as_ref().and_then(|v| v.first());
            let date = first.is_some_and(|v| v.as_bytes().get(4) == Some(&b'-'));
            kind == if date { Kind::Date } else { Kind::Number }
        }
    }
}

#[cfg(test)]
mod tests {
    use bi_engine::explorer::{Column, Table};
    use serde_json::{Value, json};

    use super::*;

    fn catalog() -> Catalog {
        let columns = [
            ("id", "bigint"),
            ("city", "varchar"),
            ("parcels", "int"),
            ("day", "date"),
        ];
        Catalog {
            tables: vec![Table {
                name: "shipments".into(),
                view: false,
                approx_rows: None,
                columns: columns
                    .into_iter()
                    .map(|(name, data_type)| Column {
                        name: name.into(),
                        data_type: data_type.into(),
                        nullable: false,
                        primary_key: name == "id",
                    })
                    .collect(),
                relations: vec![],
            }],
        }
    }

    fn rows() -> Value {
        json!({
            "version":1, "table":"shipments", "joins":[], "computed":[], "conditions":[],
            "measures":[], "breakdowns":[], "columns":[], "sort":[], "limit":null
        })
    }

    fn stage(inner: Value) -> Value {
        let mut outer = rows();
        outer["source"] = inner;
        outer["table"] = json!("step");
        outer
    }

    fn output(value: Value) -> Option<Vec<Field>> {
        columns(&serde_json::from_value(value).unwrap(), &catalog())
    }

    #[test]
    fn each_stage_must_leave_usable_unambiguous_columns() {
        let mut def = rows();
        def["measures"] = json!([{"fn":"count","as":"City"}]);
        def["breakdowns"] = json!([{"column":{"table":"shipments","name":"city"},"as":"city"}]);
        assert!(output(def.clone()).is_none());
        assert!(output(stage(def)).is_none());
        let mut repeated = rows();
        let city = json!({"table":"shipments","name":"city"});
        repeated["columns"] = json!([city, city]);
        assert!(output(repeated).is_none());
        let mut schema = catalog();
        let def = serde_json::from_value(rows()).unwrap();
        schema.tables[0].columns[0].data_type = "unrecognized".into();
        assert!(columns(&def, &schema).is_none());
        schema.tables[0].columns.clear();
        assert!(columns(&def, &schema).is_none());
    }

    #[test]
    fn an_oversized_wildcard_never_returns_a_partial_schema() {
        let mut schema = catalog();
        let def = serde_json::from_value(rows()).unwrap();
        let table = &mut schema.tables[0];
        let id = table.columns[0].clone();
        table.columns.extend((4..MAX_FIELDS).map(|i| Column {
            name: format!("c_{i}"),
            ..id.clone()
        }));
        assert_eq!(columns(&def, &schema).unwrap().len(), MAX_FIELDS);
        schema.tables[0].columns[0].name = "shipment".into();
        schema.tables[0].columns.push(id);
        assert!(columns(&def, &schema).is_none());
    }

    #[test]
    fn reserves_one_more_stage_and_checks_the_definition() {
        let mut def = stage(stage(stage(rows())));
        assert_eq!(output(def.clone()).unwrap().len(), 4);
        assert!(output(stage(def.clone())).is_none());
        def["source"]["version"] = json!(99);
        assert!(output(def).is_none());
    }

    #[test]
    fn summaries_use_only_the_immediately_preceding_output() {
        let mut def = rows();
        def["columns"] = json!([{"table":"shipments","name":"parcels"}]);
        let mut outer = stage(def);
        outer["measures"] = json!([
            {"fn":"sum","column":{"table":"step","name":"parcels"},"as":"total"}
        ]);
        let result = output(outer.clone()).unwrap();
        assert_eq!(
            serde_json::to_value(result).unwrap(),
            json!([{"name":"total","type":"decimal"}])
        );
        outer["measures"][0]["column"]["name"] = json!("id");
        assert!(output(outer).is_none());
    }

    #[test]
    fn approximate_aggregates_never_become_exact_money_inputs() {
        let mut schema = catalog();
        let mut def = rows();
        let column = json!({"table":"shipments","name":"parcels"});
        def["measures"] = json!([
            {"fn":"sum","column":column,"as":"total"},
            {"fn":"stddev","column":column,"as":"spread"}
        ]);
        let def = serde_json::from_value(def).unwrap();
        let result = columns(&def, &schema).unwrap();
        assert_eq!(result[0].data_type, "decimal");
        assert_eq!(result[1].data_type, "double");
        schema.tables[0].columns[2].data_type = "float".into();
        assert_eq!(columns(&def, &schema).unwrap()[0].data_type, "double");
    }
}
