//! What the question returns: its breakdowns, measures, row columns and
//! sort, and the calculations they use.

use bi_store::builder::{
    Breakdown, Bucket, ColumnRef, Computed, ComputedRef, ComputedType, Measure, MeasureFn,
    ResultRef, Sort, SortDir, SortKey,
};

use super::{Draft, Unfit, walk};
use crate::mbql::ast::{AggKind, Expr, FieldRef, Order, OrderTarget, Unit};
use crate::mbql::refusal::Refusal;

use super::super::coltype::ColType;

impl Draft<'_, '_> {
    /// A column or a named calculation, as the builder refers to it.
    pub(super) fn operand_ref(&mut self, expr: &Expr) -> Result<ColumnRef, Unfit> {
        match expr {
            Expr::Field(field) if field.unit.is_none() => self.column(field),
            Expr::Field(_) => Err(Unfit::Shape("a date unit where the builder takes none")),
            Expr::Expression(name) => self.computed_ref(name),
            _ => Err(Unfit::Shape("a calculation that has no name")),
        }
    }

    fn computed_ref(&mut self, name: &str) -> Result<ColumnRef, Unfit> {
        let reference = ColumnRef::Computed(ComputedRef {
            computed: name.to_owned(),
        });
        if self.computed.iter().any(|c| c.name == name) {
            return Ok(reference);
        }
        let expressions = &self.parts.stage.expressions;
        let found = expressions
            .iter()
            .find(|e| e.name == name)
            .ok_or_else(|| Refusal::UnknownColumn(name.to_owned()))?;
        let mut fields = Vec::new();
        walk::fields(&found.expr, expressions, &mut fields)?;
        for field in fields {
            self.plain_in_text(field)?;
        }
        let sql = self.scope.expr(&Expr::Expression(name.to_owned()))?;
        // The translator wraps a sum or product in parentheses; the builder
        // adds its own where the text needs them.
        let text = match &found.expr {
            Expr::Arithmetic { .. } => sql
                .text
                .strip_prefix('(')
                .and_then(|t| t.strip_suffix(')'))
                .map_or(sql.text.clone(), str::to_owned),
            _ => sql.text,
        };
        let kind = match sql.ty {
            ColType::Number => ComputedType::Number,
            ColType::Text => ComputedType::Text,
            ColType::Date | ColType::DateTime => ComputedType::Date,
            ColType::Bool | ColType::Other => {
                return Err(Unfit::Shape(
                    "a calculation whose type the builder cannot name",
                ));
            }
        };
        self.computed.push(Computed {
            name: name.to_owned(),
            expr: text,
            kind,
        });
        Ok(reference)
    }

    /// The text of a calculation names tables, so every column in it must
    /// be written the way the builder's SQL writes it.
    fn plain_in_text(&self, field: &FieldRef) -> Result<(), Unfit> {
        if field.via.is_some() {
            return Err(Unfit::Shape(
                "a calculation on a column through a foreign key",
            ));
        }
        if let Some(alias) = &field.join_alias {
            if self.aliases.get(alias) != Some(alias) {
                return Err(Unfit::Shape(
                    "a calculation on a joined table under another name",
                ));
            }
        }
        super::columns::plain_info(self.scope.catalog, field)?;
        Ok(())
    }

    /// The calculations in the order the question declares them.
    pub(super) fn ordered_computed(&mut self) -> Vec<Computed> {
        let position = |name: &str| {
            self.parts
                .stage
                .expressions
                .iter()
                .position(|e| e.name == name)
        };
        let mut computed = std::mem::take(&mut self.computed);
        computed.sort_by_key(|c| position(&c.name));
        computed
    }

    pub(super) fn breakdowns(&mut self) -> Result<Vec<Breakdown>, Unfit> {
        let stage = self.parts.stage;
        let mut out = Vec::with_capacity(stage.breakouts.len());
        for (index, breakout) in stage.breakouts.iter().enumerate() {
            let (column, bucket) = match breakout {
                Expr::Field(field) => (self.column(field)?, field.unit.map(bucket_of)),
                other => (self.operand_ref(other)?, None),
            };
            out.push(Breakdown {
                column,
                bucket,
                alias: self.name_of(index)?,
            });
        }
        Ok(out)
    }

    pub(super) fn measures(&mut self) -> Result<Vec<Measure>, Unfit> {
        let stage = self.parts.stage;
        let mut out = Vec::with_capacity(stage.aggregations.len());
        for (index, aggregation) in stage.aggregations.iter().enumerate() {
            let func = match aggregation.kind {
                AggKind::Count => MeasureFn::Count,
                AggKind::Distinct => MeasureFn::Distinct,
                AggKind::Sum => MeasureFn::Sum,
                AggKind::Avg => MeasureFn::Avg,
                AggKind::Min => MeasureFn::Min,
                AggKind::Max => MeasureFn::Max,
            };
            let column = match &aggregation.operand {
                None => None,
                Some(operand) => Some(self.operand_ref(operand)?),
            };
            out.push(Measure {
                func,
                column,
                alias: self.name_of(stage.breakouts.len() + index)?,
            });
        }
        Ok(out)
    }

    fn name_of(&self, index: usize) -> Result<String, Unfit> {
        self.parts
            .names
            .get(index)
            .cloned()
            .ok_or(Unfit::Shape("a result column the translator did not name"))
    }

    /// The columns of a question without a summary: the ones it lists.
    pub(super) fn row_columns(&mut self) -> Result<Vec<ColumnRef>, Unfit> {
        let stage = self.parts.stage;
        let listed = match &stage.fields {
            Some(fields) if !fields.is_empty() => fields,
            _ => return Err(Unfit::Shape("rows without a list of columns")),
        };
        let mut out: Vec<ColumnRef> = Vec::with_capacity(listed.len());
        for expr in listed {
            let column = self.operand_ref(expr)?;
            if out.contains(&column) {
                return Err(Unfit::Shape("the same column listed twice"));
            }
            out.push(column);
        }
        Ok(out)
    }

    /// The question's own order. Without one, a summary is ordered by each
    /// breakdown, ascending, as the translator orders it.
    pub(super) fn sort(
        &mut self,
        summarised: bool,
        breakdowns: &[Breakdown],
        measures: &[Measure],
    ) -> Result<Vec<Sort>, Unfit> {
        let stage = self.parts.stage;
        if stage.order_by.is_empty() {
            return Ok(breakdowns
                .iter()
                .map(|b| result_sort(&b.alias, SortDir::Asc))
                .collect());
        }
        let mut out = Vec::with_capacity(stage.order_by.len());
        for order in &stage.order_by {
            let dir = if order.descending {
                SortDir::Desc
            } else {
                SortDir::Asc
            };
            let by = if summarised {
                self.result_key(order, breakdowns, measures)?
            } else {
                match &order.target {
                    OrderTarget::Expr(expr) => SortKey::Column(self.operand_ref(expr)?),
                    OrderTarget::Aggregation(_) => {
                        return Err(Unfit::Shape("an order on a summary the question lacks"));
                    }
                }
            };
            out.push(Sort { by, dir });
        }
        Ok(out)
    }

    /// An order in a summary names a result column: a measure by its
    /// `lib/uuid`, or a column the summary groups by.
    fn result_key(
        &self,
        order: &Order,
        breakdowns: &[Breakdown],
        measures: &[Measure],
    ) -> Result<SortKey, Unfit> {
        let stage = self.parts.stage;
        let alias = match &order.target {
            OrderTarget::Aggregation(uuid) => {
                let index = stage
                    .aggregations
                    .iter()
                    .position(|a| a.uuid.as_deref() == Some(uuid.as_str()));
                index.and_then(|i| measures.get(i)).map(|m| &m.alias)
            }
            OrderTarget::Expr(expr) => {
                let index = stage.breakouts.iter().position(|b| same_breakout(b, expr));
                index.and_then(|i| breakdowns.get(i)).map(|b| &b.alias)
            }
        };
        alias
            .map(|alias| {
                SortKey::Result(ResultRef {
                    result: alias.clone(),
                })
            })
            .ok_or(Unfit::Shape(
                "an order on a column the summary does not return",
            ))
    }
}

fn result_sort(alias: &str, dir: SortDir) -> Sort {
    Sort {
        by: SortKey::Result(ResultRef {
            result: alias.to_owned(),
        }),
        dir,
    }
}

fn bucket_of(unit: Unit) -> Bucket {
    match unit {
        Unit::Day => Bucket::Day,
        Unit::Month => Bucket::Month,
        Unit::Quarter => Bucket::Quarter,
        Unit::Year => Bucket::Year,
    }
}

/// The same column grouped by the same unit.
fn same_breakout(a: &Expr, b: &Expr) -> bool {
    match (a, b) {
        (Expr::Field(x), Expr::Field(y)) => {
            x.target == y.target
                && x.join_alias == y.join_alias
                && x.via == y.via
                && x.unit == y.unit
        }
        (Expr::Expression(x), Expr::Expression(y)) => x == y,
        _ => false,
    }
}
