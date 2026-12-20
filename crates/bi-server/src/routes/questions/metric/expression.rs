use bi_store::builder::{
    self, BuilderDef, ColumnRef, Computed, ComputedRef, ComputedType, Condition, Measure,
    MeasureFn, Op, TableColumn,
};

use super::{MetricError, Validated, identifier};

impl Validated<'_> {
    /// Attach source filters to the inner stage, before any of the sums.
    pub(crate) fn compile(self, table: &str) -> Result<BuilderDef, MetricError> {
        self.build(table, None)
    }

    /// A review reads both versions from one aggregate over the same rows.
    pub(crate) fn compare(self, table: &str, before: Self) -> Result<BuilderDef, MetricError> {
        self.build(table, Some(before))
    }

    fn build(self, table: &str, before: Option<Self>) -> Result<BuilderDef, MetricError> {
        identifier(table)?;
        let mut totals = stage(table);
        let mut result = stage("totals");
        if let Some(before) = before {
            before.append(&mut totals, &mut result, "before_");
        }
        self.append(&mut totals, &mut result, "");
        totals.measures.push(Measure {
            func: MeasureFn::Count,
            column: None,
            alias: "row_count".into(),
        });
        result.source = Some(Box::new(totals));
        result.conditions.push(has_rows());
        builder::validate(&result)?;
        Ok(result)
    }

    fn append(self, totals: &mut BuilderDef, result: &mut BuilderDef, prefix: &str) {
        let mut missing = Vec::with_capacity(3);
        let mut terms = Vec::with_capacity(3);
        for (alias, column) in [
            ("gross", Some(self.gross)),
            ("returns", Some(self.returns)),
            ("discounts", self.discounts),
        ] {
            let Some(column) = column else { continue };
            let alias = sum(totals, column, prefix, alias);
            missing.push(format!("`{}`.`{column}` IS NULL", totals.table));
            terms.push(format!("`totals`.`{alias}`"));
        }

        // SUM skips nulls. A single incomplete row must invalidate the entire result.
        let check = format!("CASE WHEN {} THEN 1 ELSE 0 END", missing.join(" OR "));
        let incomplete = format!("{prefix}incomplete");
        let flag = computed(totals, &incomplete, check);
        totals.measures.push(Measure {
            func: MeasureFn::Max,
            column: Some(flag),
            alias: incomplete.clone(),
        });

        // A computed column operates on one row, so subtract only after aggregation.
        let net = format!(
            "CASE WHEN `totals`.`{incomplete}` = 0 THEN {} END",
            terms.join(" - ")
        );
        let value = computed(result, &format!("{prefix}net_sales"), net);
        result.columns.push(value);
    }
}

// The same output can change roles between versions. Reuse by column, never by role.
fn sum(totals: &mut BuilderDef, column: &str, prefix: &str, role: &str) -> String {
    let column = Some(reference(&totals.table, column));
    if let Some(existing) = totals
        .measures
        .iter()
        .find(|m| m.func == MeasureFn::Sum && m.column == column)
    {
        return existing.alias.clone();
    }
    let alias = format!("{prefix}{role}");
    totals.measures.push(Measure {
        func: MeasureFn::Sum,
        column,
        alias: alias.clone(),
    });
    alias
}

fn reference(table: &str, name: &str) -> ColumnRef {
    ColumnRef::Table(TableColumn {
        table: table.into(),
        name: name.into(),
    })
}

fn computed(def: &mut BuilderDef, name: &str, expr: String) -> ColumnRef {
    def.computed.push(Computed {
        name: name.into(),
        kind: ComputedType::Number,
        expr,
    });
    ColumnRef::Computed(ComputedRef {
        computed: name.into(),
    })
}

// Without this condition an empty aggregate and an incomplete one both yield a null row.
fn has_rows() -> Condition {
    Condition {
        column: reference("totals", "row_count"),
        op: Op::Gt,
        values: Some(vec!["0".into()]),
        unit: None,
        count: None,
        current: None,
        filter: None,
        from: None,
        to: None,
    }
}

fn stage(table: &str) -> BuilderDef {
    BuilderDef {
        version: 1,
        table: table.into(),
        source: None,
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
    }
}
