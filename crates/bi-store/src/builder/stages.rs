use super::validate::issue;
use super::{BuilderDef, BuilderIssue, MeasureFn, Op, Rule, validate};

pub(super) fn check(def: &BuilderDef) -> Result<(), BuilderIssue> {
    if let Some(source) = def.source.as_deref() {
        // Check depth before descending, even for an invalid stored definition.
        if std::iter::successors(Some(source), |stage| stage.source.as_deref())
            .take(5)
            .count()
            > 4
        {
            return Err(issue("source".into(), Rule::TooMany));
        }
        validate(source).map_err(|err| issue(format!("source.{}", err.path), err.rule))?;
    }
    if let Some(count) = def.any_of {
        let fixed = def
            .conditions
            .iter()
            .filter(|c| !matches!(c.op, Op::Filter | Op::FilterMonth | Op::FilterRange))
            .count();
        if !(2..=fixed).contains(&usize::from(count)) {
            return Err(issue("any_of".into(), Rule::BadCount));
        }
    }
    if let Some(width) = def.bin_width {
        if !(1..=1_000_000_000).contains(&width)
            || !matches!(def.breakdowns.as_slice(), [group] if group.bucket.is_none())
        {
            return Err(issue("bin_width".into(), Rule::BadValue));
        }
    }
    if def.running
        && (def.breakdowns.len() != 1
            || !def
                .measures
                .iter()
                .any(|m| matches!(m.func, MeasureFn::Count | MeasureFn::Sum)))
    {
        return Err(issue("running".into(), Rule::NotAllowed));
    }
    Ok(())
}
