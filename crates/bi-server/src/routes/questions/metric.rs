//! Resolve a net-sales formula against one approved source before building any expressions.

mod expression;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Unit {
    Riyal,
    Halala,
}

/// A numeric output approved for summation. Only the server supplies this mapping.
pub(crate) struct ApprovedField<'a> {
    pub(crate) key: &'a str,
    pub(crate) column: &'a str,
    pub(crate) unit: Unit,
}

/// Operands are stable field keys, independent of physical names and display labels.
#[derive(Clone, Copy)]
pub(crate) struct Formula<'a> {
    pub(crate) unit: Unit,
    pub(crate) gross: &'a str,
    pub(crate) returns: &'a str,
    pub(crate) discounts: Option<&'a str>,
}

#[derive(Debug, PartialEq, Eq, thiserror::Error)]
pub(crate) enum MetricError {
    #[error("required field is missing")]
    MissingField,
    #[error("ambiguous or repeated field")]
    DuplicateField,
    #[error("field unit differs from the metric unit")]
    UnitMismatch,
    #[error("invalid source identifier")]
    InvalidIdentifier,
    #[error("invalid metric expression")]
    InvalidBuilder(#[from] bi_store::builder::BuilderIssue),
}

pub(crate) struct Validated<'a> {
    gross: &'a str,
    returns: &'a str,
    discounts: Option<&'a str>,
}

pub(crate) fn validate<'a>(
    formula: Formula<'_>,
    approved: &[ApprovedField<'a>],
) -> Result<Validated<'a>, MetricError> {
    let resolve = |key: &str| {
        if key.trim().is_empty() {
            return Err(MetricError::MissingField);
        }
        let mut matches = approved.iter().filter(|field| field.key == key);
        let field = matches.next().ok_or(MetricError::MissingField)?;
        if matches.next().is_some() {
            return Err(MetricError::DuplicateField);
        }
        if field.unit != formula.unit {
            return Err(MetricError::UnitMismatch);
        }
        identifier(field.column)?;
        Ok(field.column)
    };

    let gross = resolve(formula.gross)?;
    let returns = resolve(formula.returns)?;
    let discounts = formula.discounts.map(resolve).transpose()?;
    let same = |a: &str, b: &str| a.to_lowercase() == b.to_lowercase();
    if same(gross, returns) || discounts.is_some_and(|d| same(gross, d) || same(returns, d)) {
        return Err(MetricError::DuplicateField);
    }
    Ok(Validated {
        gross,
        returns,
        discounts,
    })
}

// The builder quotes table references but computed expressions contain their own identifiers.
fn identifier(name: &str) -> Result<(), MetricError> {
    if (1..=64).contains(&name.chars().count())
        && name.trim() == name
        && name
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '_' | ' '))
    {
        Ok(())
    } else {
        Err(MetricError::InvalidIdentifier)
    }
}

#[cfg(test)]
mod tests;
