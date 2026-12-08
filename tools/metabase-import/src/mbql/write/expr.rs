//! Values and calculations as SQL.

use super::coltype::ColType;
use super::ident::text;
use super::scope::{Scope, Sql};
use crate::mbql::ast::{ArithOp, DiffUnit, Expr, Literal};
use crate::mbql::refusal::Refusal;

/// Expressions named inside expressions go no deeper than this.
const MAX_DEPTH: usize = 8;

impl Scope<'_> {
    pub(super) fn expr(&mut self, expr: &Expr) -> Result<Sql, Refusal> {
        match expr {
            Expr::Field(field) => self.field(field),
            Expr::Expression(name) => self.named_expression(name),
            Expr::Value(literal) => literal_sql(literal),
            Expr::Now => Ok(Sql {
                text: "NOW()".to_owned(),
                ty: ColType::DateTime,
            }),
            Expr::Case { branches, default } => self.case(branches, default.as_deref()),
            Expr::DatetimeDiff { from, to, unit } => self.datetime_diff(from, to, *unit),
            Expr::Coalesce(args) => self.coalesce(args),
            Expr::Arithmetic { op, args } => self.arithmetic(*op, args),
        }
    }

    fn named_expression(&mut self, name: &str) -> Result<Sql, Refusal> {
        let expressions = self.expressions;
        let found = expressions
            .iter()
            .find(|e| e.name == name)
            .ok_or_else(|| Refusal::UnknownColumn(name.to_owned()))?;
        if self.depth >= MAX_DEPTH {
            return Err(Refusal::Cannot("expressions nested too deep"));
        }
        self.depth += 1;
        let sql = self.expr(&found.expr);
        self.depth -= 1;
        sql
    }

    fn case(
        &mut self,
        branches: &[(crate::mbql::ast::Filter, Expr)],
        default: Option<&Expr>,
    ) -> Result<Sql, Refusal> {
        let mut out = String::from("CASE");
        let mut ty = None;
        for (condition, value) in branches {
            let value = self.expr(value)?;
            ty.get_or_insert(value.ty);
            out.push_str(&format!(
                " WHEN {} THEN {}",
                self.filter(condition)?,
                value.text
            ));
        }
        if let Some(default) = default {
            out.push_str(&format!(" ELSE {}", self.expr(default)?.text));
        }
        out.push_str(" END");
        Ok(Sql {
            text: out,
            ty: ty.unwrap_or(ColType::Other),
        })
    }

    fn datetime_diff(&mut self, from: &Expr, to: &Expr, unit: DiffUnit) -> Result<Sql, Refusal> {
        let (from, to) = (self.expr(from)?, self.expr(to)?);
        if !from.ty.is_temporal() || !to.ty.is_temporal() {
            return Err(Refusal::type_error(
                "datetime-diff",
                "both ends must be dates",
            ));
        }
        let unit = match unit {
            DiffUnit::Year => "YEAR",
            DiffUnit::Quarter => "QUARTER",
            DiffUnit::Month => "MONTH",
        };
        Ok(Sql {
            text: format!("TIMESTAMPDIFF({unit}, {}, {})", from.text, to.text),
            ty: ColType::Number,
        })
    }

    fn coalesce(&mut self, args: &[Expr]) -> Result<Sql, Refusal> {
        let mut parts = Vec::with_capacity(args.len());
        let mut ty = ColType::Other;
        for arg in args {
            let sql = self.expr(arg)?;
            if ty == ColType::Other {
                ty = sql.ty;
            }
            parts.push(sql.text);
        }
        Ok(Sql {
            text: format!("COALESCE({})", parts.join(", ")),
            ty,
        })
    }

    fn arithmetic(&mut self, op: ArithOp, args: &[Expr]) -> Result<Sql, Refusal> {
        let sign = match op {
            ArithOp::Add => " + ",
            ArithOp::Subtract => " - ",
            ArithOp::Multiply => " * ",
        };
        let mut parts = Vec::with_capacity(args.len());
        for arg in args {
            let sql = self.expr(arg)?;
            if sql.ty != ColType::Number {
                return Err(Refusal::type_error(
                    "arithmetic",
                    "every operand must be a number",
                ));
            }
            parts.push(sql.text);
        }
        Ok(Sql {
            text: format!("({})", parts.join(sign)),
            ty: ColType::Number,
        })
    }
}

pub(super) fn literal_sql(literal: &Literal) -> Result<Sql, Refusal> {
    Ok(match literal {
        Literal::Text(value) => Sql {
            text: text(value)?,
            ty: ColType::Text,
        },
        Literal::Number(number) => Sql {
            text: number.clone(),
            ty: ColType::Number,
        },
        Literal::Bool(flag) => Sql {
            text: if *flag { "TRUE" } else { "FALSE" }.to_owned(),
            ty: ColType::Bool,
        },
    })
}
